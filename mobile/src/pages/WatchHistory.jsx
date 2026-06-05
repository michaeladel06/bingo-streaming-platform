import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Clock, Trash2, Play, Film } from 'lucide-react';
import { watchHistory } from '../utils/watchHistory';

function formatTimeAgo(ts) {
  if (!ts) return '';
  const diff = Date.now() - ts;
  const min = Math.floor(diff / 60000);
  if (min < 1) return 'Just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  const d = new Date(ts);
  return d.toLocaleDateString();
}

export default function WatchHistory() {
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [confirmClear, setConfirmClear] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const list = await watchHistory.getAll();
    setHistory(list);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleRemove = async (id) => {
    await watchHistory.remove(id);
    setHistory(prev => prev.filter(item => item.id !== id));
  };

  const handleClearAll = async () => {
    await watchHistory.clear();
    setHistory([]);
    setConfirmClear(false);
  };

  const handleResume = (item) => {
    if (!item.tmdb_id) return;
    const type = item.type === 'tv' || item.type === 'Series' ? 'tv' : 'movie';
    navigate(`/detail/${item.tmdb_id}?type=${type}&t=${Date.now()}`);
  };

  return (
    <div className="screen library-page animate-fade-slide" style={{ background: '#000', minHeight: '100vh' }}>
      <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
          <button onClick={() => navigate(-1)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ArrowLeft size={20} />
          </button>
          <Clock size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Watch History</h1>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginLeft: '56px' }}>
          <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, margin: 0 }}>Pick up where you left off</p>
          {history.length > 0 && !confirmClear && (
            <button onClick={() => setConfirmClear(true)} style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
              Clear All
            </button>
          )}
          {confirmClear && (
            <div style={{ display: 'flex', gap: '6px' }}>
              <button onClick={handleClearAll} style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}>
                Confirm
              </button>
              <button onClick={() => setConfirmClear(false)} style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#a1a1aa', borderRadius: '8px', padding: '4px 10px', fontSize: '11px', fontWeight: 600, cursor: 'pointer' }}>
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div style={{ padding: '80px 24px', textAlign: 'center', color: '#71717a' }}>Loading...</div>
      ) : history.length === 0 ? (
        <div style={{ padding: '40px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '50vh' }}>
          <div style={{ width: '100px', height: '100px', borderRadius: '40px', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '32px', border: '1px solid rgba(255,255,255,0.05)' }}>
            <Clock size={48} color="#3f3f46" strokeWidth={1.5} />
          </div>
          <h2 style={{ fontFamily: 'Outfit', fontSize: '22px', fontWeight: 700, color: '#fff', marginBottom: '12px' }}>No History Yet</h2>
          <p style={{ textAlign: 'center', fontSize: '14px', color: '#71717a', maxWidth: '260px', lineHeight: 1.6, marginBottom: '40px' }}>
            Movies and series you start watching will appear here so you can resume them anytime.
          </p>
          <button onClick={() => navigate('/')} style={{ padding: '16px 32px', borderRadius: '16px', background: 'rgba(255,255,255,0.05)', color: '#fff', border: '1px solid rgba(255,255,255,0.1)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '12px', cursor: 'pointer' }}>
            <Play size={20} /> Find something to watch
          </button>
        </div>
      ) : (
        <div style={{ padding: '0 24px 80px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {history.map(item => {
            const pct = item.duration > 0 ? Math.min(100, Math.round((item.progress / item.duration) * 100)) : 0;
            return (
              <div key={item.id} style={{ display: 'flex', gap: '14px', background: 'rgba(255,255,255,0.03)', borderRadius: '16px', padding: '12px', alignItems: 'center', border: '1px solid rgba(255,255,255,0.05)' }}>
                <div style={{ width: '64px', height: '96px', borderRadius: '10px', overflow: 'hidden', flexShrink: 0, background: '#1a1a1a', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {item.image ? (
                    <img src={item.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <Film size={24} color="#3f3f46" />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => handleResume(item)}>
                  <div style={{ fontWeight: 700, fontSize: '14px', color: '#fff', marginBottom: '4px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.title}</div>
                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '11px', color: '#a1a1aa', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '6px' }}>{item.type === 'tv' ? 'TV' : 'Movie'}</span>
                    {item.season && <span style={{ fontSize: '11px', color: '#71717a' }}>S{item.season}E{item.episode}</span>}
                    <span style={{ fontSize: '11px', color: '#71717a' }}>{formatTimeAgo(item.watchedAt)}</span>
                  </div>
                  {item.duration > 0 && (
                    <div style={{ marginTop: '8px', height: '4px', background: 'rgba(255,255,255,0.06)', borderRadius: '2px', overflow: 'hidden' }}>
                      <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)' }} />
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: '6px', flexShrink: 0 }}>
                  {item.tmdb_id && (
                    <button onClick={() => handleResume(item)} style={{ background: 'rgba(229,9,20,0.15)', border: 'none', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                      <Play size={16} color="#e50914" />
                    </button>
                  )}
                  <button onClick={() => handleRemove(item.id)} style={{ background: 'rgba(239,68,68,0.15)', border: 'none', width: '36px', height: '36px', borderRadius: '10px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                    <Trash2 size={16} color="#ef4444" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
