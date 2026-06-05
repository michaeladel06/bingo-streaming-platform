import React from 'react';
import { Home, Search, Heart, User } from 'lucide-react';
import { useLocation, Link } from 'react-router-dom';

export default function BottomNav() {
  const location = useLocation();
  const path = location.pathname;

  return (
    <nav className="bottom-nav">
      <Link to="/" className={`nav-item ${path === '/' ? 'active' : ''}`} draggable="false">
        <Home size={22} strokeWidth={path === '/' ? 2.5 : 2} />
        <span>Home</span>
      </Link>
      <Link to="/search" className={`nav-item ${path === '/search' ? 'active' : ''}`} draggable="false">
        <Search size={22} strokeWidth={path === '/search' ? 2.5 : 2} />
        <span>Search</span>
      </Link>
      <Link to="/library" className={`nav-item ${path === '/library' ? 'active' : ''}`} draggable="false">
        <Heart size={22} strokeWidth={path === '/library' ? 2.5 : 2} />
        <span>Watchlist</span>
      </Link>
      <Link to="/profile" className={`nav-item ${path === '/profile' ? 'active' : ''}`} draggable="false">
        <User size={22} strokeWidth={path === '/profile' ? 2.5 : 2} />
        <span>Profile</span>
      </Link>
    </nav>
  );
}
