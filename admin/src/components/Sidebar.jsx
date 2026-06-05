import React from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, Users, Bell,
  History, Smartphone, LogOut, ChevronRight, PlayCircle
} from 'lucide-react';
import { motion } from 'framer-motion';
import { useAdminStore } from '../store/useAdminStore';

const menuItems = [
  {
    group: 'PLATFORM',
    items: [
      { name: 'Overview',        icon: LayoutDashboard, path: '/' },
      { name: 'Global Directory',icon: Users,           path: '/users' },
    ]
  },
  {
    group: 'MANAGEMENT',
    items: [
      { name: 'Notifications',   icon: Bell,            path: '/notifications' },
      { name: 'Activity Logs',   icon: History,         path: '/logs' },
      { name: 'App Updates',     icon: Smartphone,      path: '/updates' },
    ]
  },
];

export default function Sidebar({ isOpen, onClose }) {
  const location = useLocation();
  const logout = useAdminStore(state => state.logout);
  const user   = useAdminStore(state => state.user);

  return (
    <aside className={`glass-sidebar w-70 h-screen flex flex-col fixed left-0 top-0 z-50 transition-transform duration-300 ${isOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>

      {/* Logo */}
      <div className="p-8 pb-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-accent rounded-xl flex items-center justify-center accent-glow shrink-0">
            <PlayCircle color="white" size={22} />
          </div>
          <div>
            <h1 className="text-xl font-black tracking-tighter font-heading leading-none">BINGO</h1>
            <span className="text-[10px] font-bold text-accent tracking-[2px] block mt-0.5">ADMIN PRO</span>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 px-4 custom-scroll overflow-y-auto pb-4">
        {menuItems.map((group, idx) => (
          <div key={idx} className="mb-6">
            <h3 className="px-4 text-[10px] font-black text-text-dim tracking-[2px] uppercase mb-3">
              {group.group}
            </h3>
            <div className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const isActive = location.pathname === item.path;
                return (
                  <NavLink
                    key={item.path}
                    to={item.path}
                    onClick={onClose}
                    className={`flex items-center justify-between px-4 py-2.5 rounded-xl transition-all duration-200 group ${
                      isActive
                        ? 'nav-active'
                        : 'text-text-muted hover:bg-white/5 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <item.icon
                        size={18}
                        className={isActive ? 'text-white' : 'text-text-dim group-hover:text-white transition-colors'}
                      />
                      <span className="text-sm font-semibold">{item.name}</span>
                    </div>
                    {isActive && (
                      <motion.div layoutId="active-pill" transition={{ type: 'spring', stiffness: 380, damping: 30 }}>
                        <ChevronRight size={14} />
                      </motion.div>
                    )}
                  </NavLink>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Footer */}
      <div className="p-5 border-t border-border">
        <div className="flex items-center gap-3 mb-4 px-2">
          <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-accent to-red-400 flex items-center justify-center font-black text-sm shrink-0">
            {user?.email?.[0]?.toUpperCase() || 'A'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold truncate">{user?.email || 'Administrator'}</p>
            <p className="text-[10px] text-text-dim uppercase font-bold tracking-wide">Super Admin</p>
          </div>
        </div>

        <button
          onClick={logout}
          className="w-full flex items-center gap-3 px-4 py-2.5 text-text-muted hover:text-danger hover:bg-danger/5 rounded-xl transition-all text-sm font-bold"
        >
          <LogOut size={17} />
          Sign Out
        </button>

        <a
          href="/"
          className="w-full flex items-center gap-3 px-4 py-2.5 mt-2 text-accent hover:bg-accent/5 rounded-xl transition-all text-sm font-bold"
        >
          <Smartphone size={17} />
          Back to BINGGOO
        </a>
      </div>
    </aside>
  );
}
