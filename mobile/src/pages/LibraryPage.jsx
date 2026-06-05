import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Play, ChevronLeft, X, Sparkles } from 'lucide-react';
import BingoLogo from '../components/BingoLogo';
import PullToRefresh from '../components/PullToRefresh';

function WatchlistCard({ item, onRemove }) {
    const displayData = item;

    return (
        <div style={{
            position: 'relative',
            background: 'rgba(20, 20, 20, 0.6)',
            backdropFilter: 'blur(16px)',
            borderRadius: '24px',
            border: '1px solid rgba(255,255,255,0.05)',
            marginBottom: '16px',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
        }}>
            {/* Background Blur derived from image */}
            <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '100%', backgroundImage: `url(${displayData.image})`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.05, filter: 'blur(30px)' }} />

            {/* Remove Button */}
            <div 
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(item); }}
                style={{ position: 'absolute', top: '16px', right: '16px', width: '32px', height: '32px', background: 'rgba(0,0,0,0.5)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', backdropFilter: 'blur(10px)', zIndex: 10, border: '1px solid rgba(255,255,255,0.1)' }}
            >
                <X size={16} color="#fff" />
            </div>

            <Link 
                to={`/detail/${item.content_id}?type=${item.type}`} 
                style={{ textDecoration: 'none', display: 'flex', padding: '16px', gap: '16px', position: 'relative', zIndex: 2 }}
            >
                {/* Poster */}
                <div style={{ width: '90px', flexShrink: 0, position: 'relative' }}>
                    <div style={{ aspectRatio: '2/3', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 8px 24px rgba(0,0,0,0.5)' }}>
                        <img 
                            src={displayData.image || 'https://via.placeholder.com/300x450/111/fff?text=No+Image'} 
                            alt={displayData.title} 
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            onError={(e) => { e.target.src = 'https://via.placeholder.com/300x450/111/fff?text=No+Image' }}
                        />
                    </div>
                </div>

                {/* Info */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', paddingRight: '30px' }}>
                    <h4 style={{ fontSize: '18px', fontWeight: 800, color: '#fff', margin: '0 0 6px', fontFamily: 'Outfit', lineHeight: 1.2 }}>{displayData.title}</h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '16px' }}>
                        <span style={{ fontSize: '12px', color: '#a1a1aa', fontWeight: 600 }}>{displayData.year}</span>
                        <span style={{ width: '4px', height: '4px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)' }} />
                        <span style={{ fontSize: '10px', color: '#e50914', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', background: 'rgba(229, 9, 20, 0.1)', padding: '3px 8px', borderRadius: '8px' }}>{item.type}</span>
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#fff', fontSize: '12px', fontWeight: 700, background: 'rgba(255,255,255,0.08)', padding: '8px 16px', borderRadius: '14px', width: 'fit-content' }}>
                        <Play size={14} fill="currentColor" /> WATCH NOW
                    </div>
                </div>
            </Link>
            
            {/* Note Section */}
            {item.note && (
                <div style={{ 
                    padding: '16px',
                    borderTop: '1px dashed rgba(255,255,255,0.08)',
                    background: 'linear-gradient(to right, rgba(229, 9, 20, 0.05) 0%, transparent 100%)',
                    position: 'relative',
                    zIndex: 2
                }} dir="auto">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', color: '#e50914' }}>
                        <Sparkles size={14} fill="currentColor" />
                        <span style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '1px', fontFamily: 'Outfit' }}>My Review</span>
                    </div>
                    <p style={{ fontSize: '14px', color: '#e4e4e7', lineHeight: '1.6', fontWeight: 500, margin: 0, fontStyle: 'italic' }}>
                        "{item.note}"
                    </p>
                </div>
            )}
        </div>
    );
}

export default function LibraryPage() {
  const [watchlist, setWatchlist] = useState([]);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const fetchWatchlist = async () => {
      const { data, error } = await supabase.auth.getUser();
      const user = data?.user;
      if (!user) {
          navigate('/auth');
          return;
      }

      const { data: watchlistData } = await supabase
          .from('watchlist')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false });
      
      setWatchlist(watchlistData || []);
      setLoading(false);
  };

  useEffect(() => {
    fetchWatchlist();
  }, [navigate]);

  const handleRemove = async (itemToRemove) => {
      setWatchlist(prev => prev.filter(i => i.id !== itemToRemove.id));
      await supabase.from('watchlist').delete().eq('id', itemToRemove.id);
  };

  if (loading) return (
     <div className="screen library-page" style={{display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000'}}>
          <BingoLogo size={36} fontSize={24} style={{ justifyContent: 'center' }} />
     </div>
  );

  return (
    <PullToRefresh className="screen library-page animate-fade-slide" style={{ background: '#000' }} onRefresh={fetchWatchlist}>
      <div style={{ padding: '60px 24px 20px', position: 'relative' }}>
          <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '150px', background: 'linear-gradient(180deg, rgba(229,9,20,0.15) 0%, transparent 100%)', pointerEvents: 'none' }}></div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px', position: 'relative' }}>
              <Heart size={28} color="#e50914" fill="#e50914" />
              <h1 style={{ fontFamily: 'Outfit', fontSize: '34px', fontWeight: 800, color: '#fff', letterSpacing: '-0.5px' }}>Watchlist</h1>
          </div>
          <p style={{color: '#a1a1aa', fontSize: '15px', fontWeight: 500, position: 'relative'}}>{watchlist.length} titles on your watchlist</p>
      </div>

      <div style={{ padding: '0 24px 120px' }}>
        {watchlist.length === 0 ? (
            <div style={{ 
                display: 'flex', flexDirection: 'column', alignItems: 'center', 
                justifyContent: 'center', height: '50vh', color: '#71717a' 
            }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '30px', background: 'rgba(255,255,255,0.03)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '24px', border: '1px solid rgba(255,255,255,0.05)' }}>
                    <Heart size={40} color="#52525b" strokeWidth={1.5} />
                </div>
                <h3 style={{ color: '#fff', marginBottom: '8px', fontFamily: 'Outfit', fontSize: '22px' }}>Your watchlist is empty</h3>
                <p style={{ textAlign: 'center', fontSize: '15px', maxWidth: '240px', lineHeight: 1.5, marginBottom: '32px', color: '#a1a1aa' }}>Save movies and shows you want to watch or have already seen!</p>
                <button 
                  onClick={() => navigate('/')}
                  style={{ 
                      padding: '16px 36px', borderRadius: '20px',
                      background: '#e50914', color: '#fff', border: 'none', fontWeight: 800, fontSize: '15px',
                      boxShadow: '0 8px 24px rgba(229, 9, 20, 0.3)', transition: 'all 0.2s'
                  }}
                >
                    Explore Content
                </button>
            </div>
        ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {watchlist.map(item => (
                    <WatchlistCard key={item.id} item={item} onRemove={handleRemove} />
                ))}
            </div>
        )}
      </div>
    </PullToRefresh>
  );
}
