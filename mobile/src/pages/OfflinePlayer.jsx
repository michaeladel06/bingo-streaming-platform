import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar } from '@capacitor/status-bar';
import { Preferences } from '@capacitor/preferences';
import Hls from 'hls.js';
import { watchHistory } from '../utils/watchHistory';
import {
  ArrowLeft, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX,
  Settings, Subtitles, Check, RotateCcw, Lock, Unlock, Sun,
  Type, Palette, AlignJustify, Sliders, Sparkles
} from 'lucide-react';

/* ═══════════════════════════════════════════════════════
   UTILITIES
   ═══════════════════════════════════════════════════════ */

function parseVtt(text) {
  if (!text) return [];
  const cues = [];
  const blocks = text.replace(/\r\n/g, '\n').split(/\n\n+/);
  for (const block of blocks) {
    const lines = block.trim().split('\n');
    const arrowLine = lines.findIndex(l => l.includes('-->'));
    if (arrowLine < 0) continue;
    const [startStr, endStr] = lines[arrowLine].split('-->').map(s => s.trim().split(' ')[0]);
    const toSec = ts => {
      const parts = ts.split(':').map(parseFloat);
      if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
      if (parts.length === 2) return parts[0] * 60 + parts[1];
      return 0;
    };
    const t = lines.slice(arrowLine + 1).join('\n').replace(/<[^>]+>/g, '').trim();
    if (t) cues.push({ start: toSec(startStr), end: toSec(endStr), text: t });
  }
  return cues;
}

function fmtTime(s) {
  if (!isFinite(s) || s < 0) return '0:00';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

function rewritePlaylist(text, baseUrl) {
  if (!text) return '';
  return text.split('\n').map(line => {
    const t = line.trim();
    if (!t) return line;
    if (!t.startsWith('#')) return `${baseUrl}/${t}`;
    if (t.startsWith('#EXT-X-MAP:') || t.startsWith('#EXT-X-KEY:') ||
        (t.startsWith('#EXT-X-MEDIA:') && t.includes('TYPE=SUBTITLES'))) {
      return line.replace(/URI=["']?([^"'\s,]+)["']?/, (_, uri) => `URI="${baseUrl}/${uri}"`);
    }
    return line;
  }).join('\n');
}

function hexToRgba(hex, alpha) {
  const c = hex.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16);
  const g = parseInt(c.slice(2, 4), 16);
  const b = parseInt(c.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${alpha})`;
}

/* ═══════════════════════════════════════════════════════
   SUBTITLE SETTINGS DEFAULTS
   ═══════════════════════════════════════════════════════ */

const DEFAULT_SUB = {
  fontSize: 22, textColor: '#ffffff', bgColor: '#000000', bgOpacity: 50,
  position: 'bottom', bold: false, shadow: true, fontFamily: 'Inter, sans-serif',
  outline: false, outlineColor: '#000000', syncOffset: 0,
};

const FONT_SIZES = [14, 16, 18, 20, 22, 24, 28, 32, 36];
const TEXT_COLORS = ['#ffffff', '#ffff00', '#00ff00', '#00ffff', '#ff6b6b', '#ffa500', '#ff69b4'];
const BG_COLORS = ['#000000', '#1a1a1a', '#000080', '#800000', '#004d00', '#333333'];
const FONTS = ['Inter, sans-serif', 'Arial, sans-serif', 'Georgia, serif', 'Courier New, monospace', 'Verdana, sans-serif'];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3];

const SUB_PRESETS = [
  { name: 'Classic', sub: { fontSize: 22, textColor: '#ffffff', bgColor: '#000000', bgOpacity: 50, bold: false, shadow: true, outline: false, fontFamily: 'Inter, sans-serif' } },
  { name: 'Cinematic', sub: { fontSize: 20, textColor: '#f0e6d2', bgColor: '#000000', bgOpacity: 30, bold: false, shadow: true, outline: false, fontFamily: 'Georgia, serif' } },
  { name: 'High Contrast', sub: { fontSize: 24, textColor: '#ffff00', bgColor: '#000000', bgOpacity: 70, bold: true, shadow: true, outline: true, outlineColor: '#000000', fontFamily: 'Inter, sans-serif' } },
  { name: 'Minimalist', sub: { fontSize: 18, textColor: '#ffffff', bgColor: '#000000', bgOpacity: 0, bold: false, shadow: true, outline: false, fontFamily: 'Inter, sans-serif' } },
  { name: 'Vibrant', sub: { fontSize: 22, textColor: '#00ffcc', bgColor: '#1a1a2e', bgOpacity: 60, bold: true, shadow: false, outline: false, fontFamily: 'Inter, sans-serif' } },
];

/* ═══════════════════════════════════════════════════════
   COMPONENT
   ═══════════════════════════════════════════════════════ */

export default function OfflinePlayer() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const containerRef = useRef(null);
  const seekRef = useRef(null);
  const hlsRef = useRef(null);
  const blobUrlRef = useRef(null);
  const hideTimer = useRef(null);
  const lastTap = useRef({ time: 0, x: 0 });
  const rafId = useRef(null);

  const item = state?.item;
  const subtitleOptions = state?.subtitleOptions || [];
  const initialSubPath = state?.subtitlePath || null;

  // ── Core State ──────────────────────────────────────
  const [src, setSrc] = useState('');
  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [buf, setBuf] = useState(0);
  const [vol, setVol] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [err, setErr] = useState('');
  const [isHls, setIsHls] = useState(false);

  // ── UI State ────────────────────────────────────────
  const [controls, setControls] = useState(true);
  const [locked, setLocked] = useState(false);
  const [panel, setPanel] = useState(null); // null | 'speed' | 'subs' | 'subSettings'
  const [subTab, setSubTab] = useState('text'); // 'text' | 'bg' | 'sync'
  const [seeking, setSeeking] = useState(false);

  // ── Gesture State ───────────────────────────────────
  const [brightness, setBrightness] = useState(() => {
    try { return parseFloat(localStorage.getItem('bingo_brightness') || '1'); }
    catch { return 1; }
  });
  const [gestureHUD, setGestureHUD] = useState(null);
  const [skipAnim, setSkipAnim] = useState(null);
  const gestureRef = useRef({ type: null, startY: 0, startVal: 0 });

  // ── Subtitle State ──────────────────────────────────
  const [cues, setCues] = useState([]);
  const [activeSub, setActiveSub] = useState(initialSubPath);
  const [cue, setCue] = useState('');
  const [sub, setSub] = useState(() => {
    try {
      const s = localStorage.getItem('bingo_sub_settings');
      return s ? { ...DEFAULT_SUB, ...JSON.parse(s) } : DEFAULT_SUB;
    } catch { return DEFAULT_SUB; }
  });

  const saveSub = (next) => {
    setSub(next);
    try { localStorage.setItem('bingo_sub_settings', JSON.stringify(next)); } catch {}
  };

  /* ═════════════════════════════════════════════════════
     LOAD VIDEO
     ═════════════════════════════════════════════════════ */

  useEffect(() => {
    if (!item?.local_file_path) { setErr('No offline file found.'); return; }

    const load = async () => {
      try {
        if (!Capacitor.isNativePlatform()) { setErr('Offline playback requires a mobile device.'); return; }

        const fp = item.local_file_path;
        const hlsFile = fp.endsWith('.m3u8');
        setIsHls(hlsFile);

        if (hlsFile) {
          const baseDir = fp.replace('/playlist.m3u8', '');
          const { data: playlist } = await Filesystem.readFile({ path: fp, directory: Directory.Data, encoding: 'utf8' });
          const { uri: folderUri } = await Filesystem.getUri({ path: baseDir, directory: Directory.Data });
          const webBase = Capacitor.convertFileSrc(folderUri);
          const rewritten = rewritePlaylist(playlist, webBase);
          const blob = new Blob([rewritten], { type: 'application/x-mpegURL' });
          const url = URL.createObjectURL(blob);
          blobUrlRef.current = url;

          if (!Hls.isSupported()) { setErr('HLS not supported on this device.'); return; }
          if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }

          const hls = new Hls({ enableWorker: false, lowLatencyMode: false, backbufferLength: 60, maxBufferLength: 30 });
          hlsRef.current = hls;
          hls.attachMedia(videoRef.current);
          hls.loadSource(url);
          hls.on(Hls.Events.MANIFEST_PARSED, () => { setReady(true); setDur(videoRef.current?.duration || 0); });
          hls.on(Hls.Events.LEVEL_LOADED, (_, d) => setDur(d.details.totalduration));
          hls.on(Hls.Events.ERROR, (_, d) => {
            if (d.fatal) {
              if (d.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad();
              else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) hls.recoverMediaError();
              else setErr('Playback error — file may be corrupted.');
            }
          });
        } else {
          const { uri } = await Filesystem.getUri({ path: fp, directory: Directory.Data });
          setSrc(Capacitor.convertFileSrc(uri));
        }
      } catch (e) { setErr('Could not load video: ' + e.message); }
    };
    load();

    return () => {
      if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
      if (blobUrlRef.current) { URL.revokeObjectURL(blobUrlRef.current); blobUrlRef.current = null; }
    };
  }, [item]);

  /* ═════════════════════════════════════════════════════
     LOAD SUBTITLE
     ═════════════════════════════════════════════════════ */

  useEffect(() => {
    if (!activeSub) { setCues([]); setCue(''); return; }
    Filesystem.readFile({ path: activeSub, directory: Directory.Data, encoding: 'utf8' })
      .then(r => setCues(parseVtt(r.data)))
      .catch(() => setCues([]));
  }, [activeSub]);

  /* ═════════════════════════════════════════════════════
     WATCH HISTORY TRACKING
     ═════════════════════════════════════════════════════ */

  // Save to watch history when media is ready
  useEffect(() => {
    if (!ready || !item) return;

    const addToHistory = async () => {
      try {
        const { value } = await Preferences.get({ key: 'bingo_privacy_prefs' });
        const prefs = value ? JSON.parse(value) : { saveWatchHistory: true };
        if (prefs.saveWatchHistory !== false) {
          const isSeries = item.type === 'tv' || item.type === 'Series';
          await watchHistory.add({
            id: item.id,
            type: isSeries ? 'tv' : 'movie',
            tmdb_id: item.tmdb_id,
            title: item.title,
            image: item.image,
            season: isSeries ? item.season : null,
            episode: isSeries ? item.episode : null,
            progress: videoRef.current ? videoRef.current.currentTime : 0,
            duration: videoRef.current ? videoRef.current.duration : 0
          });
        }
      } catch (e) {
        console.warn('[OfflinePlayer] addHistory failed', e);
      }
    };
    addToHistory();
  }, [ready, item]);

  // Periodic progress updates during playback
  useEffect(() => {
    if (!ready || !playing || !item) return;

    const interval = setInterval(async () => {
      const v = videoRef.current;
      if (!v) return;
      try {
        const { value } = await Preferences.get({ key: 'bingo_privacy_prefs' });
        const prefs = value ? JSON.parse(value) : { saveWatchHistory: true };
        if (prefs.saveWatchHistory !== false) {
          await watchHistory.updateProgress(item.id, v.currentTime, v.duration || dur);
        }
      } catch (e) {
        console.warn('Failed to update watch history progress', e);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [ready, playing, item, dur]);

  // Save progress on pause or exit
  const saveCurrentProgress = useCallback(async () => {
    const v = videoRef.current;
    if (!v || !item) return;
    try {
      const { value } = await Preferences.get({ key: 'bingo_privacy_prefs' });
      const prefs = value ? JSON.parse(value) : { saveWatchHistory: true };
      if (prefs.saveWatchHistory !== false) {
        await watchHistory.updateProgress(item.id, v.currentTime, v.duration || dur);
      }
    } catch (e) {
      console.warn('Failed to save final watch history progress', e);
    }
  }, [item, dur]);

  useEffect(() => {
    if (!playing) {
      saveCurrentProgress();
    }
  }, [playing, saveCurrentProgress]);

  useEffect(() => {
    return () => {
      saveCurrentProgress();
    };
  }, [saveCurrentProgress]);

  /* ═════════════════════════════════════════════════════
     ORIENTATION + BACK BUTTON
     ═════════════════════════════════════════════════════ */

  const handleBack = useCallback(async () => {
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
    await ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => {});
    setTimeout(() => navigate(-1), 200);
  }, [navigate]);

  useEffect(() => {
    ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {});
    if (Capacitor.isNativePlatform()) {
      StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {});
      StatusBar.hide().catch(() => {});
    }
    const bl = CapacitorApp.addListener('backButton', handleBack);
    return () => {
      ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => {});
      bl.then(l => l.remove());
    };
  }, [handleBack]);

  /* ═════════════════════════════════════════════════════
     RAF SUBTITLE SYNC
     ═════════════════════════════════════════════════════ */

  const syncCue = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime - sub.syncOffset;
    const c = cues.find(c => t >= c.start && t <= c.end);
    setCue(c ? c.text : '');
  }, [cues, sub.syncOffset]);

  useEffect(() => {
    if (!playing || cues.length === 0) return;
    const loop = () => {
      const v = videoRef.current;
      if (v && !v.paused) { setTime(v.currentTime); syncCue(); }
      rafId.current = requestAnimationFrame(loop);
    };
    rafId.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId.current);
  }, [playing, syncCue, cues]);

  /* ═════════════════════════════════════════════════════
     VIDEO EVENTS
     ═════════════════════════════════════════════════════ */

  const onTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || seeking) return;
    setTime(v.currentTime);
    if (v.buffered.length > 0) setBuf(v.buffered.end(v.buffered.length - 1));
    syncCue();
  };
  const onCanPlay = () => { if (!isHls) { setReady(true); setDur(videoRef.current?.duration || 0); } };
  const onLoadedMeta = () => { if (!isHls) setDur(videoRef.current?.duration || 0); };

  /* ═════════════════════════════════════════════════════
     CONTROLS AUTO-HIDE (4 SECONDS)
     ═════════════════════════════════════════════════════ */

  const resetHideTimer = useCallback(() => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setControls(true);
    if (playing && !panel) {
      hideTimer.current = setTimeout(() => setControls(false), 4000);
    }
  }, [playing, panel]);

  // restart timer when playing / panel changes
  useEffect(() => {
    if (playing && !panel) {
      hideTimer.current = setTimeout(() => setControls(false), 4000);
    } else {
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setControls(true);
    }
    return () => { if (hideTimer.current) clearTimeout(hideTimer.current); };
  }, [playing, panel]);

  /* ═════════════════════════════════════════════════════
     ACTIONS
     ═════════════════════════════════════════════════════ */

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) { v.play(); setPlaying(true); } else { v.pause(); setPlaying(false); }
    resetHideTimer();
  };

  const skip = (sec) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(v.duration || dur, v.currentTime + sec));
    setTime(v.currentTime);
    syncCue();
    resetHideTimer();
  };

  const doSeek = (e) => {
    const v = videoRef.current;
    if (!v || !dur) return;
    const rect = seekRef.current.getBoundingClientRect();
    const cx = e.touches ? (e.touches[0] || e.changedTouches[0]).clientX : e.clientX;
    const x = Math.max(0, Math.min(rect.width, cx - rect.left));
    const t = (x / rect.width) * dur;
    v.currentTime = t;
    setTime(t);
    syncCue();
  };

  const showSkipAnim = (side) => {
    setSkipAnim(side);
    setTimeout(() => setSkipAnim(null), 500);
  };

  /* ═════════════════════════════════════════════════════
     TOUCH HANDLING — tap, double-tap, swipe
     ═════════════════════════════════════════════════════ */

  const onTouchStart = (e) => {
    if (locked || e.touches.length > 1) return;
    const t = e.touches[0];
    const rect = containerRef.current.getBoundingClientRect();
    const xPct = (t.clientX - rect.left) / rect.width;

    gestureRef.current = {
      type: null,
      startX: t.clientX,
      startY: t.clientY,
      xPct: xPct,
      startTime: Date.now(),
      moved: false,
      startVal: 0,
      startTimeVal: 0
    };
  };

  const onTouchMove = (e) => {
    if (locked) return;
    const t = e.touches[0];
    const g = gestureRef.current;
    if (!g.startX) return;

    const dx = t.clientX - g.startX;
    const dy = g.startY - t.clientY;

    if (!g.type) {
      if (Math.abs(dx) > 15 || Math.abs(dy) > 15) {
        g.moved = true;
        if (Math.abs(dx) > Math.abs(dy)) {
          g.type = 'seek';
          g.startTimeVal = videoRef.current ? videoRef.current.currentTime : 0;
        } else {
          if (g.xPct < 0.3) {
            g.type = 'brightness';
            g.startVal = brightness;
          } else if (g.xPct > 0.7) {
            g.type = 'volume';
            g.startVal = vol;
          } else {
            g.type = 'ignored';
          }
        }
      }
      return;
    }

    if (g.type === 'ignored') return;

    g.moved = true;
    setControls(false);

    if (g.type === 'brightness') {
      const delta = dy / 180;
      const val = Math.max(0.05, Math.min(1, g.startVal + delta));
      setBrightness(val);
      try { localStorage.setItem('bingo_brightness', val.toString()); } catch {}
      setGestureHUD({ type: 'brightness', value: val });
    } else if (g.type === 'volume') {
      const delta = dy / 180;
      const val = Math.max(0, Math.min(1, g.startVal + delta));
      if (videoRef.current) { videoRef.current.volume = val; videoRef.current.muted = val === 0; }
      setVol(val);
      setMuted(val === 0);
      setGestureHUD({ type: 'volume', value: val });
    } else if (g.type === 'seek') {
      const rect = containerRef.current.getBoundingClientRect();
      const sensitivity = 150; // drag full screen seeks 150 seconds
      const delta = (dx / rect.width) * sensitivity;
      const targetTime = Math.max(0, Math.min(dur, g.startTimeVal + delta));
      
      if (videoRef.current) {
        videoRef.current.currentTime = targetTime;
      }
      setTime(targetTime);
      syncCue();
      
      setGestureHUD({
        type: 'seek',
        value: targetTime,
        delta: delta,
        formatted: `${fmtTime(targetTime)} (${delta >= 0 ? '+' : ''}${Math.round(delta)}s)`
      });
    }
  };

  const onTouchEnd = (e) => {
    if (locked) return;
    const g = gestureRef.current;

    if (g.moved) {
      gestureRef.current = { type: null };
      setTimeout(() => setGestureHUD(null), 400);
      return;
    }

    gestureRef.current = { type: null };
    if (panel) {
      setPanel(null);
    } else if (controls) {
      // Controls are visible → hide immediately on tap
      if (hideTimer.current) clearTimeout(hideTimer.current);
      setControls(false);
    } else {
      // Controls are hidden → show them and start auto-hide timer
      setControls(true);
      if (playing && !panel) {
        if (hideTimer.current) clearTimeout(hideTimer.current);
        hideTimer.current = setTimeout(() => setControls(false), 4000);
      }
    }
  };

  /* ═════════════════════════════════════════════════════
     COMPUTED STYLES
     ═════════════════════════════════════════════════════ */

  const progress = dur > 0 ? (time / dur) * 100 : 0;
  const bufPct = dur > 0 ? (buf / dur) * 100 : 0;

  const subStyle = {
    fontSize: sub.fontSize + 'px',
    color: sub.textColor,
    background: hexToRgba(sub.bgColor, sub.bgOpacity / 100),
    fontWeight: sub.bold ? '700' : '400',
    fontFamily: sub.fontFamily,
    textShadow: sub.shadow ? '0 1px 4px rgba(0,0,0,0.9), 0 0 2px rgba(0,0,0,0.7)' : 'none',
    WebkitTextStroke: sub.outline ? `1px ${sub.outlineColor}` : 'none',
    padding: '4px 14px',
    borderRadius: '6px',
    lineHeight: 1.5,
    maxWidth: '88%',
    textAlign: 'center',
    whiteSpace: 'pre-line',
    letterSpacing: '0.2px',
  };

  /* ═════════════════════════════════════════════════════
     RENDER: Loading / Error states
     ═════════════════════════════════════════════════════ */

  if (!item) return (
    <div style={S.fullCenter}>
      <div style={S.spinner} />
      <p style={{ color: '#888', fontSize: 14, marginTop: 12 }}>Loading player…</p>
      <button onClick={() => navigate(-1)} style={S.pillBtn}>Go Back</button>
    </div>
  );

  return (
    <div
      ref={containerRef}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      style={{ position: 'fixed', inset: 0, background: '#000', zIndex: 9999, fontFamily: 'Inter, sans-serif', userSelect: 'none', overflow: 'hidden', touchAction: 'none' }}
    >
      {/* ── VIDEO ─────────────────────────────────────── */}
      <video
        ref={videoRef}
        src={src}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }}
        playsInline
        onCanPlay={onCanPlay}
        onLoadedMetadata={onLoadedMeta}
        onTimeUpdate={onTimeUpdate}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => { setPlaying(false); setControls(true); }}
        onError={() => { if (!isHls) setErr('Playback error.'); }}
      />

      {/* ── BRIGHTNESS DIM LAYER ──────────────────────── */}
      <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: 1 - brightness, pointerEvents: 'none', zIndex: 2 }} />

      {/* ── ERROR ─────────────────────────────────────── */}
      {err && (
        <div style={S.fullCenter}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>⚠️</div>
          <p style={{ color: '#fff', fontWeight: 700, fontSize: 16 }}>Playback Failed</p>
          <p style={{ color: '#888', fontSize: 13, maxWidth: 280, textAlign: 'center' }}>{err}</p>
          <button onClick={handleBack} style={{ ...S.pillBtn, background: '#e50914', marginTop: 12 }}>Go Back</button>
        </div>
      )}

      {/* ── BUFFERING SPINNER ─────────────────────────── */}
      {!ready && !err && (
        <div style={S.fullCenter}>
          <div style={S.spinner} />
          <p style={{ color: '#888', fontSize: 12, letterSpacing: 2, textTransform: 'uppercase', marginTop: 14 }}>{isHls ? 'Loading Stream' : 'Buffering'}</p>
        </div>
      )}

      {/* ── SUBTITLE CUE ──────────────────────────────── */}
      {cue && !panel && (
        <div style={{
          position: 'absolute', left: 0, right: 0, zIndex: 20, pointerEvents: 'none',
          [sub.position === 'top' ? 'top' : 'bottom']: controls ? 100 : 40,
          display: 'flex', justifyContent: 'center', padding: '0 16px',
          transition: 'bottom 0.3s ease, top 0.3s ease',
        }}>
          <span style={subStyle}>{cue}</span>
        </div>
      )}

      {/* ── DOUBLE-TAP SKIP ANIMATION ─────────────────── */}
      {skipAnim && (
        <div style={{
          position: 'absolute', top: 0, bottom: 0, zIndex: 25, pointerEvents: 'none',
          left: skipAnim === 'left' ? 0 : '50%', width: '50%',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          animation: 'skipFade 0.5s ease-out forwards',
        }}>
          <div style={{ background: 'rgba(0,0,0,0.7)', borderRadius: '50%', width: 64, height: 64, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            {skipAnim === 'left' ? <SkipBack size={22} color="#fff" /> : <SkipForward size={22} color="#fff" />}
            <span style={{ color: '#fff', fontSize: 11, fontWeight: 800, marginTop: 2 }}>10s</span>
          </div>
        </div>
      )}

      {/* ── GESTURE HUD (Volume / Brightness / Seek) ─────────── */}
      {gestureHUD && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 50,
          background: 'rgba(0,0,0,0.85)', borderRadius: 16, padding: '16px 24px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, minWidth: 120, pointerEvents: 'none',
          border: '1px solid rgba(255,255,255,0.1)'
        }}>
          {gestureHUD.type === 'volume' && (
            <>
              {gestureHUD.value === 0 ? <VolumeX size={28} color="#fff" /> : <Volume2 size={28} color="#fff" />}
              <div style={{ width: 60, height: 3, background: 'rgba(255,255,255,0.2)', borderRadius: 2 }}>
                <div style={{ height: '100%', width: `${gestureHUD.value * 100}%`, background: '#e50914', borderRadius: 2 }} />
              </div>
              <span style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{Math.round(gestureHUD.value * 100)}%</span>
            </>
          )}
          {gestureHUD.type === 'brightness' && (
            <>
              <Sun size={28} color="#fff" />
              <div style={{ width: 60, height: 3, background: 'rgba(255,255,255,0.2)', borderRadius: 2 }}>
                <div style={{ height: '100%', width: `${gestureHUD.value * 100}%`, background: '#e50914', borderRadius: 2 }} />
              </div>
              <span style={{ color: '#fff', fontSize: 13, fontWeight: 700 }}>{Math.round(gestureHUD.value * 100)}%</span>
            </>
          )}
          {gestureHUD.type === 'seek' && (
            <>
              {gestureHUD.delta >= 0 ? <SkipForward size={28} color="#fff" /> : <SkipBack size={28} color="#fff" />}
              <span style={{ color: '#fff', fontSize: 15, fontWeight: 800, marginTop: 4, letterSpacing: '0.5px' }}>{gestureHUD.formatted}</span>
            </>
          )}
        </div>
      )}

      {/* ── LOCK BADGE ────────────────────────────────── */}
      {locked && (
        <div style={{ position: 'absolute', top: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 40, background: 'rgba(0,0,0,0.7)', borderRadius: 20, padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Lock size={14} color="#e50914" />
          <span style={{ color: '#fff', fontSize: 11, fontWeight: 700 }}>Tap to unlock</span>
        </div>
      )}

      {/* ── LOCKED OVERLAY (tap anywhere to unlock) ───── */}
      {locked && (
        <div onClick={() => { setLocked(false); resetHideTimer(); }} style={{ position: 'absolute', inset: 0, zIndex: 35 }} />
      )}

      {/* ═══════════════════════════════════════════════
          CONTROLS OVERLAY
         ═══════════════════════════════════════════════ */}
      <div style={{
        position: 'absolute', inset: 0, zIndex: 30,
        display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        opacity: controls && !locked ? 1 : 0,
        pointerEvents: controls && !locked ? 'auto' : 'none',
        transition: 'opacity 0.35s ease',
      }}>

        {/* ── TOP BAR ─────────────────────────────────── */}
        <div onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()} style={{
          display: 'flex', alignItems: 'center', gap: 8,
          padding: '12px 16px', paddingTop: 'max(12px, env(safe-area-inset-top, 12px))',
          background: 'linear-gradient(to bottom, rgba(0,0,0,0.7), transparent)',
        }}>
          <button onClick={(e) => { e.stopPropagation(); handleBack(); }} style={S.iconBtn}>
            <ArrowLeft size={22} color="#fff" />
          </button>
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ color: '#fff', fontWeight: 700, fontSize: 15, margin: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</p>
            {item.season && <p style={{ color: '#aaa', fontSize: 11, margin: '2px 0 0' }}>S{item.season} E{item.episode}</p>}
          </div>
          <div style={{ display: 'flex', gap: 4 }}>
            <button onClick={(e) => { e.stopPropagation(); setPanel(panel === 'speed' ? null : 'speed'); }} style={{ ...S.iconBtn, background: panel === 'speed' ? 'rgba(229,9,20,0.2)' : 'rgba(255,255,255,0.08)', borderRadius: 8, padding: '5px 10px' }}>
              <span style={{ color: '#fff', fontSize: 12, fontWeight: 800 }}>{speed}x</span>
            </button>
            <button onClick={(e) => { e.stopPropagation(); setPanel(panel === 'subs' ? null : 'subs'); }} style={{ ...S.iconBtn, background: activeSub ? 'rgba(229,9,20,0.2)' : 'rgba(255,255,255,0.08)', borderRadius: 8, padding: 7 }}>
              <Subtitles size={18} color={activeSub ? '#ff6b6b' : '#fff'} />
            </button>
            <button onClick={(e) => { e.stopPropagation(); setPanel(panel === 'subSettings' ? null : 'subSettings'); }} style={{ ...S.iconBtn, background: 'rgba(255,255,255,0.08)', borderRadius: 8, padding: 7 }}>
              <Settings size={18} color="#fff" />
            </button>
          </div>
        </div>

        {/* ── CENTER PLAY / SKIP ──────────────────────── */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 48 }} onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
          <button onClick={() => { skip(-10); showSkipAnim('left'); }} style={S.circleBtn}>
            <SkipBack size={22} color="#fff" />
          </button>
          <button onClick={togglePlay} style={{ ...S.circleBtn, width: 64, height: 64, background: 'rgba(255,255,255,0.15)', border: '2px solid rgba(255,255,255,0.15)' }}>
            {playing ? <Pause size={30} color="#fff" /> : <Play size={30} color="#fff" style={{ marginLeft: 3 }} />}
          </button>
          <button onClick={() => { skip(10); showSkipAnim('right'); }} style={S.circleBtn}>
            <SkipForward size={22} color="#fff" />
          </button>
        </div>

        {/* ── BOTTOM BAR ──────────────────────────────── */}
        <div onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()} style={{
          padding: '10px 16px', paddingBottom: 'max(14px, env(safe-area-inset-bottom, 14px))',
          background: 'linear-gradient(to top, rgba(0,0,0,0.7), transparent)',
        }}>
          {/* Seekbar */}
          <div
            ref={seekRef}
            style={{ height: 28, display: 'flex', alignItems: 'center', cursor: 'pointer', touchAction: 'none' }}
            onClick={(e) => { e.stopPropagation(); doSeek(e); resetHideTimer(); }}
            onTouchStart={(e) => { e.stopPropagation(); setSeeking(true); doSeek(e); }}
            onTouchMove={(e) => { e.stopPropagation(); if (seeking) doSeek(e); }}
            onTouchEnd={(e) => { e.stopPropagation(); setSeeking(false); resetHideTimer(); }}
          >
            <div style={{ width: '100%', height: 4, background: 'rgba(255,255,255,0.15)', borderRadius: 2, position: 'relative' }}>
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: bufPct + '%', background: 'rgba(255,255,255,0.2)', borderRadius: 2 }} />
              <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: progress + '%', background: '#e50914', borderRadius: 2 }} />
              <div style={{
                position: 'absolute', top: '50%', left: progress + '%',
                transform: 'translate(-50%, -50%)', width: 14, height: 14,
                borderRadius: '50%', background: '#fff', boxShadow: '0 0 6px rgba(0,0,0,0.5)',
              }} />
            </div>
          </div>

          {/* Time + controls */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
            <span style={{ color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
              {fmtTime(time)} / {fmtTime(dur)}
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (v) { v.muted = !v.muted; setMuted(v.muted); } }} style={S.iconBtn}>
                {muted || vol === 0 ? <VolumeX size={18} color="#fff" /> : <Volume2 size={18} color="#fff" />}
              </button>
              <button onClick={(e) => { e.stopPropagation(); setLocked(true); setControls(false); setPanel(null); }} style={S.iconBtn}>
                <Lock size={16} color="rgba(255,255,255,0.6)" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════
          FLOATING PANELS
         ═══════════════════════════════════════════════ */}

      {/* SPEED PANEL */}
      {panel === 'speed' && (
        <div style={S.floatPanel} onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
          <p style={S.panelTitle}>Playback Speed</p>
          {SPEEDS.map(s => (
            <button key={s} onClick={() => { if (videoRef.current) videoRef.current.playbackRate = s; setSpeed(s); setPanel(null); resetHideTimer(); }}
              style={{ ...S.panelItem, background: s === speed ? 'rgba(229,9,20,0.15)' : 'transparent' }}>
              <span style={{ color: s === speed ? '#ff6b6b' : '#fff', fontWeight: s === speed ? 700 : 400 }}>{s}x</span>
              {s === speed && <Check size={14} color="#e50914" />}
            </button>
          ))}
        </div>
      )}

      {/* SUBTITLE TRACK PICKER */}
      {panel === 'subs' && (
        <div style={{ ...S.floatPanel, minWidth: 200 }} onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
          <p style={S.panelTitle}>Subtitles</p>
          <button onClick={() => { setActiveSub(null); setCues([]); setPanel(null); resetHideTimer(); }}
            style={{ ...S.panelItem, background: !activeSub ? 'rgba(229,9,20,0.15)' : 'transparent' }}>
            <span style={{ color: !activeSub ? '#ff6b6b' : '#aaa', fontWeight: !activeSub ? 700 : 400 }}>Off</span>
            {!activeSub && <Check size={14} color="#e50914" />}
          </button>
          {subtitleOptions.map((s, i) => (
            <button key={i} onClick={() => { setActiveSub(s.path); setPanel(null); resetHideTimer(); }}
              style={{ ...S.panelItem, background: activeSub === s.path ? 'rgba(229,9,20,0.15)' : 'transparent' }}>
              <span style={{ color: activeSub === s.path ? '#ff6b6b' : '#fff', fontWeight: activeSub === s.path ? 700 : 400 }}>{s.label || `Track ${i + 1}`}</span>
              {activeSub === s.path && <Check size={14} color="#e50914" />}
            </button>
          ))}
        </div>
      )}

      {/* SUBTITLE SETTINGS DRAWER — Glassmorphic Tabbed UI */}
      {panel === 'subSettings' && (
        <div style={S.settingsDrawer} onClick={e => e.stopPropagation()} onTouchEnd={e => e.stopPropagation()}>
          <div style={{ width: 32, height: 4, background: 'rgba(255,255,255,0.15)', borderRadius: 2, margin: '8px auto 12px' }} />

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <Sparkles size={16} color="#e50914" />
              <h3 style={{ color: '#fff', fontWeight: 800, fontSize: 16, margin: 0 }}>Subtitle Style</h3>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button onClick={() => saveSub(DEFAULT_SUB)} style={S.smallBtn}><RotateCcw size={11} /> Reset</button>
              <button onClick={() => setPanel(null)} style={{ ...S.smallBtn, background: 'rgba(229,9,20,0.2)', color: '#ff6b6b' }}>Done</button>
            </div>
          </div>

          {/* ── PREVIEW CARD ──────────────────────────────── */}
          <div style={{
            background: 'linear-gradient(145deg, rgba(26,26,36,0.9), rgba(10,10,16,0.95))',
            borderRadius: 14, padding: '24px 16px', display: 'flex', justifyContent: 'center',
            marginBottom: 14, border: '1px solid rgba(255,255,255,0.06)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.04)',
          }}>
            <span style={subStyle}>The quick brown fox jumps</span>
          </div>

          {/* ── PRESETS ROW ───────────────────────────────── */}
          <div style={{ marginBottom: 14 }}>
            <span style={{ color: '#555', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1.5px', display: 'block', marginBottom: 8 }}>Presets</span>
            <div style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 2 }}>
              {SUB_PRESETS.map((preset) => {
                const isActive = JSON.stringify({ fontSize: sub.fontSize, textColor: sub.textColor, bgColor: sub.bgColor, bgOpacity: sub.bgOpacity, bold: sub.bold, shadow: sub.shadow, outline: sub.outline, fontFamily: sub.fontFamily }) ===
                  JSON.stringify({ fontSize: preset.sub.fontSize, textColor: preset.sub.textColor, bgColor: preset.sub.bgColor, bgOpacity: preset.sub.bgOpacity, bold: preset.sub.bold, shadow: preset.sub.shadow, outline: preset.sub.outline, fontFamily: preset.sub.fontFamily });
                return (
                  <button key={preset.name} onClick={() => saveSub({ ...sub, ...preset.sub })}
                    style={{
                      padding: '6px 14px', borderRadius: 20, border: 'none', cursor: 'pointer',
                      fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap', flexShrink: 0,
                      background: isActive ? 'linear-gradient(135deg, #e50914, #b20710)' : 'rgba(255,255,255,0.06)',
                      color: isActive ? '#fff' : '#aaa',
                      boxShadow: isActive ? '0 2px 12px rgba(229,9,20,0.3)' : 'none',
                    }}>
                    {preset.name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* ── TABS ──────────────────────────────────────── */}
          <div style={{
            display: 'flex', gap: 0, marginBottom: 16,
            background: 'rgba(255,255,255,0.04)', borderRadius: 10, padding: 3,
          }}>
            {[
              { key: 'text', label: 'Text & Size', icon: <Type size={13} /> },
              { key: 'bg', label: 'Background', icon: <Palette size={13} /> },
              { key: 'sync', label: 'Sync & Position', icon: <Sliders size={13} /> },
            ].map(tab => (
              <button key={tab.key} onClick={() => setSubTab(tab.key)}
                style={{
                  flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
                  padding: '8px 0', border: 'none', borderRadius: 8, cursor: 'pointer',
                  fontSize: 11, fontWeight: 700, transition: 'all 0.2s ease',
                  background: subTab === tab.key ? 'rgba(229,9,20,0.2)' : 'transparent',
                  color: subTab === tab.key ? '#ff6b6b' : '#666',
                }}>
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </div>

          {/* ── TAB: TEXT & SIZE ──────────────────────────── */}
          {subTab === 'text' && (
            <div>
              <Section label="Size" value={`${sub.fontSize}px`}>
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {FONT_SIZES.map(s => (
                    <button key={s} onClick={() => saveSub({ ...sub, fontSize: s })}
                      style={{ ...S.chip, background: sub.fontSize === s ? '#e50914' : 'rgba(255,255,255,0.06)' }}>{s}</button>
                  ))}
                </div>
              </Section>

              <Section label="Font">
                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                  {FONTS.map(f => (
                    <button key={f} onClick={() => saveSub({ ...sub, fontFamily: f })}
                      style={{ ...S.chip, fontFamily: f, background: sub.fontFamily === f ? '#e50914' : 'rgba(255,255,255,0.06)' }}>{f.split(',')[0]}</button>
                  ))}
                </div>
              </Section>

              <Section label="Text Color">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {TEXT_COLORS.map(c => (
                    <button key={c} onClick={() => saveSub({ ...sub, textColor: c })}
                      style={{ width: 28, height: 28, borderRadius: '50%', background: c, border: sub.textColor === c ? '3px solid #e50914' : '2px solid rgba(255,255,255,0.1)', cursor: 'pointer' }} />
                  ))}
                </div>
              </Section>

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                {['Bold', 'Shadow', 'Outline'].map(label => {
                  const key = label.toLowerCase();
                  return (
                    <button key={key} onClick={() => saveSub({ ...sub, [key]: !sub[key] })}
                      style={{ ...S.chip, flex: 1, background: sub[key] ? 'rgba(229,9,20,0.2)' : 'rgba(255,255,255,0.06)', color: sub[key] ? '#ff6b6b' : '#fff' }}>{label}</button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── TAB: BACKGROUND & BORDER ──────────────────── */}
          {subTab === 'bg' && (
            <div>
              <Section label="BG Color">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {BG_COLORS.map(c => (
                    <button key={c} onClick={() => saveSub({ ...sub, bgColor: c })}
                      style={{ width: 28, height: 28, borderRadius: '50%', background: c, border: sub.bgColor === c ? '3px solid #e50914' : '2px solid rgba(255,255,255,0.1)', cursor: 'pointer' }} />
                  ))}
                </div>
              </Section>

              <Section label="BG Opacity" value={`${sub.bgOpacity}%`}>
                <input type="range" min={0} max={100} value={sub.bgOpacity} onChange={e => saveSub({ ...sub, bgOpacity: parseInt(e.target.value) })} style={{ width: '100%' }} />
              </Section>

              <Section label="Outline Color">
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {['#000000', '#ffffff', '#ffff00', '#0000ff', '#ff0000'].map(c => (
                    <button key={c} onClick={() => saveSub({ ...sub, outlineColor: c })}
                      style={{ width: 28, height: 28, borderRadius: '50%', background: c, border: sub.outlineColor === c ? '3px solid #e50914' : '2px solid rgba(255,255,255,0.1)', cursor: 'pointer' }} />
                  ))}
                </div>
              </Section>

              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                {['Bold', 'Shadow', 'Outline'].map(label => {
                  const key = label.toLowerCase();
                  return (
                    <button key={key} onClick={() => saveSub({ ...sub, [key]: !sub[key] })}
                      style={{ ...S.chip, flex: 1, background: sub[key] ? 'rgba(229,9,20,0.2)' : 'rgba(255,255,255,0.06)', color: sub[key] ? '#ff6b6b' : '#fff' }}>{label}</button>
                  );
                })}
              </div>
            </div>
          )}

          {/* ── TAB: SYNC & POSITION ─────────────────────── */}
          {subTab === 'sync' && (
            <div>
              <Section label="Position">
                <div style={{ display: 'flex', gap: 8 }}>
                  {['bottom', 'top'].map(p => (
                    <button key={p} onClick={() => saveSub({ ...sub, position: p })}
                      style={{ ...S.chip, flex: 1, background: sub.position === p ? '#e50914' : 'rgba(255,255,255,0.06)' }}>{p === 'top' ? '▲ Top' : '▼ Bottom'}</button>
                  ))}
                </div>
              </Section>

              <Section label="Sync Offset" value={`${sub.syncOffset > 0 ? '+' : ''}${sub.syncOffset}s`}>
                <input type="range" min={-10} max={10} step={0.5} value={sub.syncOffset} onChange={e => saveSub({ ...sub, syncOffset: parseFloat(e.target.value) })} style={{ width: '100%' }} />
              </Section>

              <Section label="Quick Sync">
                <div style={{ display: 'flex', gap: 6 }}>
                  {[-2, -1, -0.5, 0, 0.5, 1, 2].map(v => (
                    <button key={v} onClick={() => saveSub({ ...sub, syncOffset: v })}
                      style={{ ...S.chip, flex: 1, fontSize: 10, background: sub.syncOffset === v ? '#e50914' : 'rgba(255,255,255,0.06)' }}>
                      {v > 0 ? '+' : ''}{v}s
                    </button>
                  ))}
                </div>
              </Section>
            </div>
          )}
        </div>
      )}

      {/* ── GLOBAL CSS ────────────────────────────────── */}
      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
        @keyframes skipFade {
          0% { opacity: 0; transform: scale(0.8); }
          30% { opacity: 1; transform: scale(1); }
          100% { opacity: 0; transform: scale(1); }
        }
        @keyframes slideUp {
          from { transform: translateY(100%); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        input[type=range] {
          -webkit-appearance: none; appearance: none;
          height: 4px; border-radius: 2px; background: rgba(255,255,255,0.12); outline: none;
        }
        input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%;
          background: #e50914; cursor: pointer;
          box-shadow: 0 0 8px rgba(229,9,20,0.5), 0 2px 6px rgba(0,0,0,0.4);
          border: 2px solid rgba(255,255,255,0.15);
        }
        input[type=range]::-webkit-slider-runnable-track {
          height: 4px; border-radius: 2px;
        }
      `}</style>
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   SECTION HELPER
   ═══════════════════════════════════════════════════════ */

function Section({ label, value, children }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
        <span style={{ color: '#888', fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.8px' }}>{label}</span>
        {value && <span style={{ color: '#e50914', fontSize: 11, fontWeight: 700 }}>{value}</span>}
      </div>
      {children}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════
   STYLES
   ═══════════════════════════════════════════════════════ */

const S = {
  fullCenter: {
    position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.85)',
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 10,
  },
  spinner: {
    width: 40, height: 40,
    border: '3px solid rgba(229,9,20,0.2)', borderTop: '3px solid #e50914',
    borderRadius: '50%', animation: 'spin 0.8s linear infinite',
  },
  pillBtn: {
    background: 'rgba(255,255,255,0.1)', color: '#fff', border: 'none',
    borderRadius: 20, padding: '10px 24px', fontWeight: 700, fontSize: 13, cursor: 'pointer', marginTop: 12,
  },
  iconBtn: {
    background: 'transparent', border: 'none', cursor: 'pointer', padding: 6,
    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  circleBtn: {
    background: 'rgba(255,255,255,0.08)', border: 'none', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    width: 48, height: 48, borderRadius: '50%',
  },
  floatPanel: {
    position: 'absolute', top: 60, right: 16, zIndex: 60,
    background: 'rgba(12,12,12,0.95)', borderRadius: 14, padding: '6px 0',
    border: '1px solid rgba(255,255,255,0.06)', minWidth: 150,
    boxShadow: '0 8px 32px rgba(0,0,0,0.7)', maxHeight: '60vh', overflowY: 'auto',
  },
  panelTitle: {
    color: '#555', fontSize: 10, fontWeight: 800, textTransform: 'uppercase',
    letterSpacing: '1.5px', padding: '6px 14px 8px', margin: 0,
  },
  panelItem: {
    width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
    padding: '10px 14px', border: 'none', cursor: 'pointer', fontSize: 13,
  },
  settingsDrawer: {
    position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 55,
    background: 'rgba(18, 18, 24, 0.78)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    borderRadius: '22px 22px 0 0',
    padding: '0 18px 24px', maxHeight: '78vh', overflowY: 'auto',
    borderTop: '1px solid rgba(255,255,255,0.08)',
    boxShadow: '0 -12px 40px rgba(0,0,0,0.7), inset 0 1px 0 rgba(255,255,255,0.04)',
  },
  smallBtn: {
    background: 'rgba(255,255,255,0.06)', border: 'none', borderRadius: 8,
    padding: '6px 12px', color: '#ccc', fontSize: 11, fontWeight: 700,
    cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
  },
  chip: {
    padding: '7px 12px', borderRadius: 8, border: 'none', cursor: 'pointer',
    fontWeight: 700, fontSize: 12, color: '#fff',
  },
};
