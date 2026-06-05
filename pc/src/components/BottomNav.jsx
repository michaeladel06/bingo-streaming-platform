import React from 'react';
import { Home, Search, Heart, User } from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';
import BingoLogo from './BingoLogo';

export default function BottomNav() {
  const location = useLocation();
  const path = location.pathname;

  return (
    <nav className="bottom-nav">
      <div className="nav-group nav-left">
        <Link to="/" className={`nav-item ${path === '/' ? 'active' : ''}`} draggable="false" style={{ WebkitAppRegion: 'no-drag' }}>
          <Home size={22} strokeWidth={path === '/' ? 2.5 : 2} />
          <span>Home</span>
        </Link>
        <Link to="/search" className={`nav-item ${path === '/search' ? 'active' : ''}`} draggable="false" style={{ WebkitAppRegion: 'no-drag' }}>
          <Search size={22} strokeWidth={path === '/search' ? 2.5 : 2} />
          <span>Search</span>
        </Link>
      </div>

      <div className="nav-group nav-center">
        <Link to="/" className="nav-logo-link" draggable="false" style={{ WebkitAppRegion: 'no-drag' }}>
          <BingoLogo size={32} showText={true} fontSize={22} />
        </Link>
      </div>

      <div className="nav-group nav-right">
        <Link to="/library" className={`nav-item ${path === '/library' ? 'active' : ''}`} draggable="false" style={{ WebkitAppRegion: 'no-drag' }}>
          <Heart size={22} strokeWidth={path === '/library' ? 2.5 : 2} />
          <span>Watchlist</span>
        </Link>
        <Link to="/profile" className={`nav-item ${path === '/profile' ? 'active' : ''}`} draggable="false" style={{ WebkitAppRegion: 'no-drag' }}>
          <User size={22} strokeWidth={path === '/profile' ? 2.5 : 2} />
          <span>Profile</span>
        </Link>
      </div>
    </nav>
  );
}
