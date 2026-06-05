import React, { useState } from 'react';
import { PlayCircle, ShieldCheck, Mail, Lock, ArrowRight, Loader2 } from 'lucide-react';
import { motion } from 'framer-motion';
import { useAdminStore } from '../store/useAdminStore';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../services/supabase';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const setAuth = useAdminStore(state => state.setAuth);
  const navigate = useNavigate();

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);

    // Only allow specific admin email
    if (email !== 'elking.ma33@gmail.com') {
      alert('Unauthorized: Only authorized admin accounts can access this console.');
      setLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        alert(`Login failed: ${error.message}`);
      } else if (data.session) {
        setAuth({ email: data.user.email, role: 'Super Admin' }, ['manage_all']);
        navigate('/dashboard');
      }
    } catch (err) {
      alert('An unexpected error occurred during authentication.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-dark flex items-center justify-center p-6 gradient-bg">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-1/4 -left-20 w-96 h-96 bg-accent/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-1/4 -right-20 w-96 h-96 bg-blue-500/10 blur-[120px] rounded-full" />
      </div>

      <motion.div 
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="w-full max-w-md relative z-10"
      >
        <div className="text-center mb-10">
          <div className="w-16 h-16 bg-accent rounded-2xl flex items-center justify-center mx-auto mb-6 accent-glow rotate-12">
            <PlayCircle color="white" size={36} />
          </div>
          <h1 className="text-4xl font-black font-heading tracking-tighter mb-2">BINGO PRO</h1>
          <p className="text-text-muted text-sm font-semibold tracking-wide uppercase">Command Center Authorization</p>
        </div>

        <form onSubmit={handleLogin} className="glass-panel p-10 space-y-6">
          <div className="space-y-2">
            <label className="text-[10px] font-black text-text-dim uppercase tracking-[2px] ml-1">Admin Email</label>
            <div className="relative group">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={18} />
              <input 
                type="email" 
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@BINGO.app"
                className="w-full bg-white/5 border border-border rounded-2xl py-4 pl-12 pr-4 text-sm font-bold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between items-center px-1">
              <label className="text-[10px] font-black text-text-dim uppercase tracking-[2px]">Password</label>
              <button type="button" className="text-[9px] font-black text-text-dim hover:text-white uppercase tracking-widest transition-colors">Forgot?</button>
            </div>
            <div className="relative group">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={18} />
              <input 
                type="password" 
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-white/5 border border-border rounded-2xl py-4 pl-12 pr-4 text-sm font-bold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 px-1 py-2">
            <input type="checkbox" id="remember" className="w-4 h-4 rounded-md bg-white/5 border-border accent-accent" />
            <label htmlFor="remember" className="text-xs font-bold text-text-muted cursor-pointer">Trust this device for 30 days</label>
          </div>

          <button 
            disabled={loading}
            className="w-full bg-accent py-4 rounded-2xl font-black text-xs tracking-[2px] accent-glow uppercase flex items-center justify-center gap-3 hover:scale-[1.02] transition-all disabled:opacity-50 disabled:hover:scale-100"
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : (
              <>
                Initialize Session
                <ArrowRight size={18} />
              </>
            )}
          </button>
        </form>

        <div className="mt-8 flex items-center justify-center gap-3 text-text-dim">
           <ShieldCheck size={16} />
           <p className="text-[10px] font-bold uppercase tracking-widest">End-to-End Encrypted Session Control</p>
        </div>
      </motion.div>

      <style>{`
        .bg-blue-500/10 { background: rgba(59, 130, 246, 0.1); }
      `}</style>
    </div>
  );
}
