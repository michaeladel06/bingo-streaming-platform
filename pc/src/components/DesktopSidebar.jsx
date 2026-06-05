import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Home, Search, Library, User, Users, MessageSquare, Shield } from 'lucide-react';
import BingoLogo from './BingoLogo';

const DesktopSidebar = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const navItems = [
    { icon: Home, label: 'Home', path: '/' },
    { icon: Search, label: 'Search', path: '/search' },
    { icon: Library, label: 'Library', path: '/library' },
    { icon: Users, label: 'Friends', path: '/friends' },
    { icon: User, label: 'Profile', path: '/profile' },
  ];

  const isActive = (path) => {
    if (path === '/') return location.pathname === '/';
    return location.pathname.startsWith(path);
  };

  return (
    <aside className="desktop-sidebar">
      <div className="sidebar-header">
        <BingoLogo size={32} fontSize={22} />
      </div>

      <nav className="sidebar-nav">
        {navItems.map((item) => (
          <button
            key={item.path}
            className={`sidebar-item ${isActive(item.path) ? 'active' : ''}`}
            onClick={() => navigate(item.path)}
          >
            <item.icon size={24} strokeWidth={isActive(item.path) ? 2.5 : 2} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button 
          className={`sidebar-item ${isActive('/admin') ? 'active' : ''}`}
          onClick={() => navigate('/admin')}
        >
          <Shield size={24} />
          <span>Admin</span>
        </button>
      </div>
    </aside>
  );
};

export default DesktopSidebar;
