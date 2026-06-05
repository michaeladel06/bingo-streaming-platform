import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from '../components/Sidebar';
import { Bell, Search, User, Menu, X } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

export default function DashboardLayout() {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const location = useLocation();

  return (
    <div className="flex min-h-screen bg-bg-dark gradient-bg overflow-x-hidden">
      {/* Mobile Backdrop */}
      <AnimatePresence>
        {isSidebarOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[45] lg:hidden"
          />
        )}
      </AnimatePresence>

      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      
      <main className={`flex-1 flex flex-col min-w-0 transition-all duration-300 ${isSidebarOpen ? 'lg:ml-70' : 'lg:ml-70'}`}>
        <header className="glass-header h-20 flex items-center justify-between px-6 lg:px-10 sticky top-0 z-40">
          <div className="flex items-center gap-4 flex-1">
            {/* Mobile Toggle */}
            <button 
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="lg:hidden w-11 h-11 rounded-2xl bg-white/5 border border-border flex items-center justify-center text-white"
            >
              {isSidebarOpen ? <X size={20} /> : <Menu size={20} />}
            </button>

            <div className="relative w-full max-w-md group hidden md:block">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={18} />
              <input 
                type="text" 
                placeholder="Search analytics, users, or content..."
                className="w-full bg-white/5 border border-border rounded-2xl py-2.5 pl-12 pr-4 text-sm font-semibold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-4">
            <button className="w-11 h-11 rounded-2xl bg-white/5 border border-border flex items-center justify-center text-text-muted hover:text-white hover:border-white/20 transition-all">
              <Bell size={20} />
            </button>
            <div className="w-[1px] h-8 bg-border mx-2 hidden sm:block" />
            <div className="flex items-center gap-3 pl-2">
              <div className="text-right hidden sm:block">
                <p className="text-sm font-bold leading-tight">Admin System</p>
                <p className="text-[10px] font-bold text-success uppercase tracking-widest">Active Now</p>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-accent/20 border border-accent/30 flex items-center justify-center text-accent">
                <User size={22} />
              </div>
            </div>
          </div>
        </header>

        <section className="p-4 lg:p-10 flex-1 relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="h-full"
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </section>
      </main>
    </div>
  );
}

