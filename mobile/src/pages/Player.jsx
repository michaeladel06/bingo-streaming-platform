import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Wifi, Users, HardDrive, Zap } from 'lucide-react';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { App as CapacitorApp } from '@capacitor/app';
import { Preferences } from '@capacitor/preferences';
import { supabase } from '../supabaseClient';
import { persistentCache } from '../utils/performance';
import { watchHistory } from '../utils/watchHistory';
import { showInterstitialAd, VIDEO_AD_URL } from '../utils/admob';


// The streaming server runs on port 3001
const isNative = window.location.protocol === 'capacitor:';
const SERVER = isNative ? 'http://localhost:3001' : 'http://192.168.1.6:3001';

export default function Player() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const statsInterval = useRef(null);

  const [status, setStatus] = useState('connecting'); // connecting | buffering | playing | error
  const [stats, setStats] = useState({ progress: 0, downloadSpeed: 0, numPeers: 0, downloaded: 0 });
  const [errorMsg, setErrorMsg] = useState('');

  const torrent = state?.torrent; // { hash, quality, title }

  const [isPremium, setIsPremium] = useState(true); // default to true to avoid flashing
  const [checkingPremium, setCheckingPremium] = useState(true);
  const [showAdPopup, setShowAdPopup] = useState(false);
  const [adPlayingSimulated, setAdPlayingSimulated] = useState(false);
  const [adCountdown, setAdCountdown] = useState(5);
  const [adCompleted, setAdCompleted] = useState(false);

  useEffect(() => {
    const checkPremium = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (data?.user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('is_premium')
            .eq('id', data.user.id)
            .single();
          const premium = profile?.is_premium || false;
          setIsPremium(premium);
          if (!premium) {
            setShowAdPopup(true);
          }
        }
      } catch (err) {
        console.error('Error checking premium status', err);
      } finally {
        setCheckingPremium(false);
      }
    };
    checkPremium();
  }, []);

  const handleAdModalWatch = () => {
    showInterstitialAd((success) => {
      setShowAdPopup(false);
      setAdCompleted(true);
    });
  };


  const handleBack = async () => {
    try {
      await ScreenOrientation.lock({ orientation: 'portrait' });
    } catch (e) {
      console.error(e);
    }
    // Give it a tiny delay to finish physically rotating before the new view mounts
    setTimeout(() => {
      navigate(-1);
    }, 300);
  };

  const formatBytes = (bytes) => {
    if (!bytes) return '0 MB';
    const mb = bytes / (1024 * 1024);
    return mb < 1024 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(2)} GB`;
  };

  const formatSpeed = (bps) => {
    if (!bps) return '0 KB/s';
    const kbs = bps / 1024;
    return kbs < 1024 ? `${kbs.toFixed(0)} KB/s` : `${(kbs / 1024).toFixed(1)} MB/s`;
  };

  useEffect(() => {
    if (checkingPremium) return;
    if (!isPremium && !adCompleted) return; // Wait until ad is finished

    if (!torrent?.hash) {
      setErrorMsg('No torrent hash provided.');
      setStatus('error');
      return;
    }

    const streamUrl = `${SERVER}/stream?hash=${torrent.hash}&title=${encodeURIComponent(torrent.title || '')}`;

    // First check the server is alive
    fetch(`${SERVER}/`)
      .then(r => r.json())
      .then(() => {
        // Server is up — set the video src to the stream URL
        setStatus('buffering');
        if (videoRef.current) {
          videoRef.current.src = streamUrl;
          videoRef.current.play().catch(() => {});
        }

        // Poll stats every second
        statsInterval.current = setInterval(() => {
          fetch(`${SERVER}/stats?hash=${torrent.hash}`)
            .then(r => r.json())
            .then(data => {
              if (data.status === 'active') {
                setStats({
                  progress: data.progress,
                  downloadSpeed: data.downloadSpeed,
                  numPeers: data.numPeers,
                  downloaded: data.downloaded,
                });
              }
            })
            .catch(() => {});
        }, 1000);
      })
      .catch(() => {
        setErrorMsg(
          'Cannot connect to the Bingo Stream Server.\n\nMake sure you started it:\n  cd server\n  npm install\n  node server.js'
        );
        setStatus('error');
      });

    // Intercept hardware back button to ensure we rotate before popping history
    const backListener = CapacitorApp.addListener('backButton', () => {
      handleBack();
    });

    // LOCK TO LANDSCAPE ON MOUNT
    const lockLandscape = async () => {
      try {
        await ScreenOrientation.lock({ orientation: 'landscape' });
      } catch (e) {
        console.warn('Orientation lock failed:', e);
      }
    };
    lockLandscape();

    return () => {
      clearInterval(statsInterval.current);
      backListener.then(listener => listener.remove());
      // Tell server to clean up this torrent
      if (torrent?.hash) {
        fetch(`${SERVER}/torrent/${torrent.hash}`, { method: 'DELETE' }).catch(() => {});
      }
      if (videoRef.current) {
        videoRef.current.src = '';
      }
    };
  }, [checkingPremium, isPremium, adCompleted]);

  // AUTOMATIC WATCH TIME TRACKER
  const secondsWatchedRef = useRef(0);

  useEffect(() => {
    if (status !== 'playing') return;
    
    const interval = setInterval(async () => {
      secondsWatchedRef.current += 1;
      
      if (secondsWatchedRef.current >= 60) {
        secondsWatchedRef.current -= 60;
        
        const { data, error } = await supabase.auth.getUser();
        const user = data?.user;
        if (!user) return;
        
        const { data: profile } = await supabase
          .from('profiles')
          .select('watch_time_minutes')
          .eq('id', user.id)
          .single();
          
        if (profile) {
          const newTime = (profile.watch_time_minutes || 0) + 1;
          await supabase
            .from('profiles')
            .update({ watch_time_minutes: newTime })
            .eq('id', user.id);
            
          // Update local cache so profile page is instantly updated
          const cacheKey = `profile_data_${user.id}`;
          const cached = persistentCache.get(cacheKey);
          if (cached && cached.profile) {
            cached.profile.watch_time_minutes = newTime;
            persistentCache.set(cacheKey, cached);
          }
        }
      }
    }, 1000); // 1 second

    return () => clearInterval(interval);
  }, [status]);

  // Save to watch history
  useEffect(() => {
    if (status !== 'playing' || !torrent) return;

    const addToHistory = async () => {
      try {
        const { value: privacyPrefs } = await Preferences.get({ key: 'bingo_privacy_prefs' });
        const prefs = privacyPrefs ? JSON.parse(privacyPrefs) : { saveWatchHistory: true };
        if (prefs.saveWatchHistory !== false) {
          await watchHistory.add({
            id: torrent.hash || torrent.title,
            type: 'movie', // default to movie for torrents
            tmdb_id: null,
            title: torrent.title || 'Torrent Stream',
            image: null
          });
        }
      } catch (e) {
        console.warn('Failed to save torrent to watch history', e);
      }
    };
    addToHistory();
  }, [status, torrent]);

  // Periodic progress updates during playback
  useEffect(() => {
    if (status !== 'playing' || !torrent) return;

    const interval = setInterval(async () => {
      const v = videoRef.current;
      if (!v) return;
      try {
        const { value: privacyPrefs } = await Preferences.get({ key: 'bingo_privacy_prefs' });
        const prefs = privacyPrefs ? JSON.parse(privacyPrefs) : { saveWatchHistory: true };
        if (prefs.saveWatchHistory !== false) {
          await watchHistory.updateProgress(torrent.hash || torrent.title, v.currentTime, v.duration || 0);
        }
      } catch (e) {
        console.warn('Failed to update progress for torrent', e);
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [status, torrent]);

  return (
    <div className="screen animate-player-in" style={{
      background: '#000',
      minHeight: '100vh',
      display: 'flex',
      flexDirection: 'column',
      fontFamily: 'Inter, sans-serif'
    }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        padding: '16px',
        background: 'rgba(0,0,0,0.9)',
        position: 'sticky',
        top: 0,
        zIndex: 50
      }}>
        <button
          onClick={handleBack}
          style={{ background: 'transparent', border: 'none', color: 'white', cursor: 'pointer', display: 'flex' }}
        >
          <ArrowLeft size={24} />
        </button>
        <div>
          <p style={{ color: 'white', fontWeight: 700, fontSize: '15px', margin: 0, maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            {torrent?.title || 'Streaming'}
          </p>
          <p style={{ color: '#666', fontSize: '12px', margin: 0 }}>
            {torrent?.quality || '1080p'} • Torrent Stream
          </p>
        </div>
      </div>

      {/* Video */}
      <div style={{ position: 'relative', background: '#000', aspectRatio: '16/9', width: '100%' }}>
        <video
          ref={videoRef}
          controls
          playsInline
          onCanPlay={() => setStatus('playing')}
          onWaiting={() => setStatus('buffering')}
          onPlaying={() => setStatus('playing')}
          onError={() => {
            setErrorMsg('Video failed to play. The torrent may still be fetching metadata — wait 10 seconds and try again.');
            setStatus('error');
          }}
          style={{ width: '100%', height: '100%', display: 'block' }}
        />

        {/* Buffering overlay */}
        {(status === 'connecting' || status === 'buffering') && (
          <div style={{
            position: 'absolute', inset: 0,
            background: 'rgba(0,0,0,0.85)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: '16px', pointerEvents: 'none'
          }}>
            <div style={{
              width: '56px', height: '56px',
              border: '3px solid rgba(229,9,20,0.3)',
              borderTop: '3px solid #e50914',
              borderRadius: '50%',
              animation: 'spin 0.8s linear infinite'
            }} />
            <p style={{ color: 'white', fontWeight: 700, fontSize: '15px', margin: 0 }}>
              {status === 'connecting' ? 'Connecting to server...' : 'Buffering stream...'}
            </p>
            <p style={{ color: '#555', fontSize: '12px', margin: 0 }}>
              {stats.numPeers > 0 ? `${stats.numPeers} peers connected` : 'Searching for peers...'}
            </p>
            {stats.downloaded > 0 && (
              <p style={{ color: '#e50914', fontWeight: 700, fontSize: '13px', margin: 0 }}>
                {formatBytes(stats.downloaded)} buffered
              </p>
            )}
          </div>
        )}

        {/* Error overlay */}
        {status === 'error' && (
          <div style={{
            position: 'absolute', inset: 0,
            background: 'rgba(0,0,0,0.93)',
            display: 'flex', flexDirection: 'column',
            alignItems: 'center', justifyContent: 'center',
            gap: '16px', padding: '32px', textAlign: 'center'
          }}>
            <div style={{ fontSize: '44px' }}>⚠️</div>
            <p style={{ color: 'white', fontWeight: 700, fontSize: '16px', margin: 0 }}>Playback Failed</p>
            <p style={{ color: '#888', fontSize: '13px', margin: 0, whiteSpace: 'pre-line' }}>{errorMsg}</p>
            <button
              onClick={handleBack}
              style={{
                background: '#e50914', color: 'white',
                border: 'none', borderRadius: '24px',
                padding: '12px 28px', fontWeight: 700,
                fontSize: '14px', cursor: 'pointer', marginTop: '8px'
              }}
            >
              Go Back
            </button>
          </div>
        )}
      </div>

      {/* Live Stats Panel */}
      <div style={{ padding: '20px 16px', background: '#0a0a0a', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
        <p style={{ color: '#444', fontSize: '11px', textTransform: 'uppercase', letterSpacing: '1.5px', margin: '0 0 12px', fontWeight: 700 }}>
          Stream Statistics
        </p>

        {/* Progress bar */}
        <div style={{ background: '#1a1a1a', borderRadius: '8px', height: '6px', marginBottom: '16px', overflow: 'hidden' }}>
          <div style={{
            width: `${stats.progress}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #e50914, #ff6b6b)',
            borderRadius: '8px',
            transition: 'width 0.8s ease'
          }} />
        </div>

        {/* Stats grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '12px', textAlign: 'center' }}>
          <div style={{ background: '#111', borderRadius: '12px', padding: '12px 8px' }}>
            <Wifi size={16} color="#e50914" style={{ margin: '0 auto 4px', display: 'block' }} />
            <p style={{ color: 'white', fontWeight: 800, fontSize: '13px', margin: 0 }}>{formatSpeed(stats.downloadSpeed)}</p>
            <p style={{ color: '#444', fontSize: '10px', margin: 0 }}>Speed</p>
          </div>
          <div style={{ background: '#111', borderRadius: '12px', padding: '12px 8px' }}>
            <Users size={16} color="#e50914" style={{ margin: '0 auto 4px', display: 'block' }} />
            <p style={{ color: 'white', fontWeight: 800, fontSize: '13px', margin: 0 }}>{stats.numPeers}</p>
            <p style={{ color: '#444', fontSize: '10px', margin: 0 }}>Peers</p>
          </div>
          <div style={{ background: '#111', borderRadius: '12px', padding: '12px 8px' }}>
            <HardDrive size={16} color="#e50914" style={{ margin: '0 auto 4px', display: 'block' }} />
            <p style={{ color: 'white', fontWeight: 800, fontSize: '13px', margin: 0 }}>{formatBytes(stats.downloaded)}</p>
            <p style={{ color: '#444', fontSize: '10px', margin: 0 }}>Buffered</p>
          </div>
        </div>

        <p style={{ color: '#2a2a2a', fontSize: '11px', textAlign: 'center', marginTop: '16px' }}>
          {stats.progress}% complete
        </p>
      </div>

      <style>{`
        @keyframes spin { to { transform: rotate(360deg); } }
      `}</style>

      {showAdPopup && createPortal(
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(0,0,0,0.85)',
          zIndex: 1000000,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '400px',
            background: 'linear-gradient(135deg, #1f1f2e, #0f0f15)',
            borderRadius: '24px',
            padding: '28px',
            border: '1px solid rgba(255,215,0,0.15)',
            textAlign: 'center',
            boxShadow: '0 20px 40px rgba(0,0,0,0.5), 0 0 30px rgba(229,9,20,0.1)',
            fontFamily: 'Inter, sans-serif'
          }}>
            <>
              <div style={{
                width: '64px',
                height: '64px',
                borderRadius: '20px',
                background: 'linear-gradient(135deg, #e50914, #ff5555)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 20px',
                boxShadow: '0 8px 16px rgba(229, 9, 20, 0.2)'
              }}>
                <Zap size={28} color="white" fill="white" />
              </div>
              <h3 style={{ fontSize: '22px', marginBottom: '8px', color: '#fff', fontWeight: 800, margin: '0 0 8px' }}>Support Bingo Free!</h3>
              <p style={{ color: '#aaa', fontSize: '14px', marginBottom: '24px', lineHeight: '1.5', margin: '0 0 24px' }}>
                Watch a quick sponsor video to instantly unlock torrent streaming, or go premium to enjoy ad-free viewing.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <button
                  onClick={handleAdModalWatch}
                  style={{
                    padding: '16px',
                    borderRadius: '16px',
                    background: '#e50914',
                    color: 'white',
                    border: 'none',
                    fontWeight: 800,
                    fontSize: '15px',
                    cursor: 'pointer',
                    boxShadow: '0 8px 16px rgba(229, 9, 20, 0.3)',
                    transition: 'all 0.2s'
                  }}
                >
                  Watch Sponsor Ad
                </button>
                <button
                  onClick={() => {
                    setShowAdPopup(false);
                    navigate('/profile');
                  }}
                  style={{
                    padding: '16px',
                    borderRadius: '16px',
                    background: 'rgba(255, 215, 0, 0.1)',
                    color: '#ffd700',
                    border: '1px solid rgba(255, 215, 0, 0.3)',
                    fontWeight: 800,
                    fontSize: '15px',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                >
                  ⭐ Go Premium (Ad-Free)
                </button>
                <button
                  onClick={() => { setShowAdPopup(false); navigate(-1); }}
                  style={{
                    background: 'transparent',
                    color: '#71717a',
                    border: 'none',
                    fontSize: '13px',
                    fontWeight: 600,
                    marginTop: '8px',
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
