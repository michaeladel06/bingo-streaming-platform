import React, { useState, useEffect, useCallback } from 'react';
import { DownloadCloud, Trash2, Play, ArrowLeft, Film, Languages, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { downloadDatabase } from '../utils/downloadDatabase';
import PlaybackOptionsModal from '../components/PlaybackOptionsModal';
import { fetchVariants } from '../utils/streamDownload';
import { useDownloadStore } from '../store/downloadStore';

export default function DownloadsPage() {
  const navigate = useNavigate();
  const [downloads, setDownloads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showPlaybackOptions, setShowPlaybackOptions] = useState(false);
  const [videoUrl, setVideoUrl] = useState(null);
  const [videoTitle, setVideoTitle] = useState('');
  const [videoItemData, setVideoItemData] = useState(null);
  const [subtitlePickerData, setSubtitlePickerData] = useState(null); // { item }
  const [imgErrors, setImgErrors] = useState(() => new Set());

  const activeDownloads = useDownloadStore(state => state.activeDownloads);
  const cancelDownload = useDownloadStore(state => state.cancelDownload);

  const mergedDownloads = React.useMemo(() => {
    const list = [...downloads];
    Object.values(activeDownloads).forEach(active => {
      const idx = list.findIndex(d => d.id === active.id);
      if (idx >= 0) {
        list[idx] = {
          ...list[idx],
          progress: active.progress,
          status: active.status,
          speed: active.speed
        };
      } else {
        list.push({
          id: active.id,
          title: active.title,
          image: active.image,
          progress: active.progress,
          status: active.status,
          speed: active.speed,
          type: active.id.includes('_S') ? 'tv' : 'movie',
          season: active.id.match(/_S(\d+)E/)?.[1] ? parseInt(active.id.match(/_S(\d+)E/)[1]) : null,
          episode: active.id.match(/E(\d+)/)?.[1] ? parseInt(active.id.match(/E(\d+)/)[1]) : null,
        });
      }
    });
    return list;
  }, [downloads, activeDownloads]);

  const fetchDownloads = useCallback(async () => {
    setLoading(true);
    try {
      const list = await downloadDatabase.syncWithFilesystem();
      setDownloads(list);
    } catch (e) {
      console.error('Failed to sync downloads from database/filesystem:', e);
      const list = await downloadDatabase.getAll();
      setDownloads(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchDownloads(); }, [fetchDownloads]);

  const handleDelete = async (id, localPath) => {
    if (activeDownloads[id]) {
      cancelDownload(id);
    }
    setDownloads(prev => prev.filter(d => d.id !== id));
    await downloadDatabase.remove(id);
    if (Capacitor.isNativePlatform() && localPath) {
      try {
        const { Filesystem, Directory } = await import('@capacitor/filesystem');
        const basePath = localPath.replace('/playlist.m3u8', '');
        
        await Filesystem.rmdir({ path: basePath, directory: Directory.Data, recursive: true }).catch(async (e) => {
          console.error('rmdir failed, attempting file-by-file cleanup:', e);
          try {
            const readdirResult = await Filesystem.readdir({ path: basePath, directory: Directory.Data }).catch(() => ({ files: [] }));
            for (const file of readdirResult.files) {
              const fileName = file.name || file || '';
              await Filesystem.deleteFile({
                path: `${basePath}/${fileName}`,
                directory: Directory.Data
              }).catch(() => {});
            }
            await Filesystem.rmdir({ path: basePath, directory: Directory.Data, recursive: false }).catch(() => {});
          } catch (err) {
            console.error('File-by-file deletion fallback failed', err);
          }
        });
      } catch (e) {
        console.error('Failed to delete local directory', e);
      }
    }
  };

  const handlePlay = async (item) => {
    if (item.local_file_path) {
      const subtitleOptions = item.local_subtitle_paths || [];
      const subtitlePath = item.local_subtitle_path || null;

      if (Capacitor.isNativePlatform()) {
        if (subtitleOptions.length > 0) {
          setSubtitlePickerData({ item });
          return;
        }
        navigate('/offline-player', {
          state: { item: { ...item }, subtitleOptions, subtitlePath }
        });
      } else {
        alert('Offline playback is only supported on mobile devices.');
      }
      return;
    }
    
    if (item.tmdb_id) {
      const type = item.type === 'tv' || item.type === 'Series' ? 'tv' : 'movie';
      navigate(`/detail/${item.tmdb_id}?type=${type}`);
    } else {
      console.error('Cannot play: no tmdb_id in download metadata');
      alert('Cannot play online: missing ID.');
    }
  };

  const launchNativePlayer = async (selectedSubPath) => {
    if (!subtitlePickerData) return;
    const { item } = subtitlePickerData;
    setSubtitlePickerData(null);
    navigate('/offline-player', {
      state: {
        item: { ...item },
        subtitleOptions: item.local_subtitle_paths || [],
        subtitlePath: selectedSubPath,
      }
    });
  };

  return (
    <div className="screen library-page animate-fade-slide" style={{ background: '#000', minHeight: '100vh' }}>
      <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
          <button onClick={() => navigate(-1)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ArrowLeft size={20} />
          </button>
          <DownloadCloud size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Downloads</h1>
        </div>
        <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, marginLeft: '56px' }}>Watch offline anywhere</p>
      </div>

      {loading ? (
        <div style={{ padding: '80px 24px', textAlign: 'center', color: '#71717a' }}>Loading...</div>
      ) : mergedDownloads.length === 0 ? (
        <div style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
          <div style={{ width: '100px', height: '100px', borderRadius: '40px', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '32px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <DownloadCloud size={48} color="#3f3f46" strokeWidth={1.5} />
          </div>
          <h2 style={{ fontFamily: 'Outfit', fontSize: '22px', fontWeight: 700, color: '#fff', marginBottom: '12px' }}>No Downloads Yet</h2>
          <p style={{ textAlign: 'center', fontSize: '14px', color: '#71717a', maxWidth: '240px', lineHeight: 1.6, marginBottom: '40px' }}>
            Movies and series you download will appear here so you can watch them without internet!
          </p>
          <button onClick={() => navigate('/')} style={{ padding: '16px 32px', borderRadius: '16px', background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
            <Play size={20} /> Find something to download
          </button>
        </div>
      ) : (
        <div style={{ padding: '0 24px 80px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {mergedDownloads.map(item => (
            <div key={item.id} style={{ display: 'flex', gap: '14px', background: 'rgba(255,255,255,0.03)', borderRadius: '16px', padding: '12px', alignItems: 'center', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div style={{ width: '64px', height: '96px', borderRadius: '10px', overflow: 'hidden', flexShrink: 0, background: '#1a1a1a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                {item.image && !imgErrors.has(item.id) ? (
                  <img
                    src={item.image}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={() => setImgErrors(prev => {
                      const next = new Set(prev)
                      next.add(item.id)
                      return next
                    })}
                  />
                ) : (
                  <Film size={24} color="#3f3f46" />
                )}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '14px', color: '#fff', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</div>
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '11px', color: '#a1a1aa', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '6px' }}>{item.type === 'tv' ? 'TV' : 'Movie'}</span>
                  {item.season && <span style={{ fontSize: '11px', color: '#71717a' }}>S{item.season}E{item.episode}</span>}
                  {item.status === 'completed' && <span style={{ fontSize: '11px', color: '#22c55e', background: 'rgba(34,197,94,0.1)', padding: '2px 8px', borderRadius: '6px' }}>Completed</span>}
                  {item.status === 'downloading' && <span style={{ fontSize: '11px', color: '#eab308', background: 'rgba(234,179,8,0.1)', padding: '2px 8px', borderRadius: '6px' }}>Downloading ({item.progress || 0}%)</span>}
                  {item.status === 'failed' && <span style={{ fontSize: '11px', color: '#ef4444', background: 'rgba(239,68,68,0.1)', padding: '2px 8px', borderRadius: '6px' }}>Failed</span>}
                  {item.status === 'incomplete' && <span style={{ fontSize: '11px', color: '#a1a1aa', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '6px' }}>Incomplete ({item.progress || 0}%)</span>}
                  {item.file_size > 0 && <span style={{ fontSize: '11px', color: '#71717a' }}>{(item.file_size / (1024 * 1024)).toFixed(1)} MB</span>}
                </div>
              </div>
              <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                {item.local_file_path && (item.status === 'completed' || !item.status) && (
                  <button onClick={() => handlePlay(item)} style={{ background: 'rgba(34,197,94,0.15)', border: 'none', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <Play size={16} color="#22c55e" />
                  </button>
                )}
                <button onClick={() => handleDelete(item.id, item.local_file_path)} style={{ background: 'rgba(239,68,68,0.15)', border: 'none', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                  <Trash2 size={16} color="#ef4444" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showPlaybackOptions && (
        <PlaybackOptionsModal
          url={videoUrl}
          title={videoTitle}
          onPlayInternal={() => {
            setShowPlaybackOptions(false);
            if (videoItemData) {
              const prefix = videoItemData.type === 'tv' || videoItemData.type === 'Series' ? 'ts' : 'tm';
              navigate(`/detail/${prefix}${videoItemData.id}`);
            }
          }}
          onDownload={() => {
            setShowPlaybackOptions(false);
          }}
          onClose={() => setShowPlaybackOptions(false)}
        />
      )}

      {subtitlePickerData && (
        <div className="modal-overlay" style={{ alignItems: 'flex-end', padding: 0 }} onClick={(e) => { if (e.target === e.currentTarget) setSubtitlePickerData(null); }} onTouchMove={(e) => e.stopPropagation()}>
          <div className="modal-content animate-fade-up" style={{
            width: '100%',
            maxWidth: 'none',
            borderRadius: '32px 32px 0 0',
            background: 'linear-gradient(to bottom, #1c1b1b, #000)',
            padding: '24px 0 40px',
            border: '1px solid rgba(255,255,255,0.05)',
            display: 'flex',
            flexDirection: 'column'
          }}>
            <div style={{ width: '40px', height: '4px', background: 'rgba(255,255,255,0.1)', borderRadius: '2px', margin: '0 auto 20px' }}></div>

            <div style={{ padding: '0 24px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
              <div>
                <h3 className="modal-title" style={{ textAlign: 'left', fontSize: '22px', marginBottom: '4px' }}>Select Subtitles</h3>
                <p style={{ color: '#71717a', fontSize: '13px', margin: 0 }}>Choose a subtitle track for offline playback</p>
              </div>
              <button
                onClick={() => setSubtitlePickerData(null)}
                style={{ background: 'rgba(255,255,255,0.05)', border: 'none', borderRadius: '50%', width: '36px', height: '36px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}
              >
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: '0 24px', display: 'flex', flexDirection: 'column', gap: '12px', overflowY: 'auto', maxHeight: '50vh' }}>
              <button
                onClick={() => launchNativePlayer(null)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '16px',
                  padding: '18px 24px',
                  borderRadius: '20px',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.05)',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '15px',
                  fontWeight: 700,
                  textAlign: 'left',
                  transition: 'all 0.2s'
                }}
              >
                <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: 'rgba(255, 255, 255, 0.05)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#a1a1aa' }}>
                  <X size={20} />
                </div>
                <div>
                  <div style={{ fontSize: '16px', fontWeight: 800 }}>None</div>
                  <div style={{ fontSize: '12px', color: '#71717a', fontWeight: 500, marginTop: '2px' }}>Play without subtitles</div>
                </div>
              </button>

              {subtitlePickerData.item.local_subtitle_paths && subtitlePickerData.item.local_subtitle_paths.map((sub, idx) => (
                <button
                  key={idx}
                  onClick={() => launchNativePlayer(sub.path)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '16px',
                    padding: '18px 24px',
                    borderRadius: '20px',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.05)',
                    color: '#fff',
                    cursor: 'pointer',
                    fontSize: '15px',
                    fontWeight: 700,
                    textAlign: 'left',
                    transition: 'all 0.2s'
                  }}
                >
                  <div style={{ width: '48px', height: '48px', borderRadius: '16px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#e50914' }}>
                    <Languages size={20} />
                  </div>
                  <div>
                    <div style={{ fontSize: '16px', fontWeight: 800 }}>{sub.label || `Arabic Source ${idx + 1}`}</div>
                    <div style={{ fontSize: '12px', color: '#71717a', fontWeight: 500, marginTop: '2px' }}>Local Subtitle File</div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
