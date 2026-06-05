import React, { useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Play, ChevronLeft, X, Sparkles } from 'lucide-react';
import BingoLogo from '../components/BingoLogo';
import PullToRefresh from '../components/PullToRefresh';

function WatchlistCard({ item, onRemove }) {
    const displayData = item;

    return (
        <div className="watchlist-card">
            {/* Background Blur derived from image */}
            <div className="watchlist-card-bg" style={{ backgroundImage: `url(${displayData.image})` }} />

            {/* Remove Button */}
            <div 
                className="watchlist-card-remove"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemove(item); }}
            >
                <X size={16} color="#fff" />
            </div>

            <Link 
                to={`/detail/${item.content_id}?type=${item.type}`} 
                className="watchlist-card-link"
            >
                <div className="watchlist-card-poster-wrapper">
                    <div className="watchlist-card-poster">
                        <img 
                            src={displayData.image || 'https://via.placeholder.com/300x450/111/fff?text=No+Image'} 
                            alt={displayData.title} 
                            onError={(e) => { e.target.src = 'https://via.placeholder.com/300x450/111/fff?text=No+Image' }}
                        />
                    </div>
                </div>

                <div className="watchlist-card-content-area">
                    <div className="watchlist-card-info">
                        <h4 className="watchlist-card-title">{displayData.title}</h4>
                        <div className="watchlist-card-meta">
                            <span className="watchlist-card-year">{displayData.year}</span>
                            <span className="watchlist-card-dot" />
                            <span className="watchlist-card-type">{item.type}</span>
                        </div>
                        
                        {item.note && (
                            <div className="watchlist-card-note-inline" dir="auto">
                                <Sparkles size={12} />
                                <p className="watchlist-card-note-text-inline">
                                    {item.note}
                                </p>
                            </div>
                        )}

                        <div className="watchlist-card-action">
                            <Play size={14} fill="currentColor" /> WATCH
                        </div>
                    </div>
                </div>
            </Link>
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
     <div className="screen library-page loading">
          <BingoLogo size={36} fontSize={24} style={{ justifyContent: 'center' }} />
     </div>
  );

  return (
    <PullToRefresh className="screen library-page animate-fade-slide" onRefresh={fetchWatchlist}>
      <div className="library-header">
          <div className="library-header-gradient"></div>
          <div className="library-title-row">
              <Heart size={28} color="#e50914" fill="#e50914" />
              <h1>Watchlist</h1>
          </div>
          <p className="library-count">{watchlist.length} titles on your watchlist</p>
      </div>

      <div className="library-content">
        {watchlist.length === 0 ? (
            <div className="library-empty">
                <div className="library-empty-icon">
                    <Heart size={40} color="#52525b" strokeWidth={1.5} />
                </div>
                <h3>Your watchlist is empty</h3>
                <p>Save movies and shows you want to watch or have already seen!</p>
                <button onClick={() => navigate('/')} className="explore-btn">
                    Explore Content
                </button>
            </div>
        ) : (
            <div className="watchlist-grid">
                {watchlist.map(item => (
                    <WatchlistCard key={item.id} item={item} onRemove={handleRemove} />
                ))}
            </div>
        )}
      </div>
    </PullToRefresh>
  );
}
