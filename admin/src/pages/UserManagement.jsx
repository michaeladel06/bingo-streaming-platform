import React, { useEffect, useState, useCallback } from 'react';
import {
  Users, Search, MoreVertical,
  ShieldCheck, Ban, Star, RefreshCw, X,
  ChevronLeft, ChevronRight, Loader2, AlertCircle, Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { supabase } from '../services/supabase';

const PAGE_SIZE = 25;

export default function UserManagement() {
  const [users, setUsers]           = useState([]);
  const [total, setTotal]           = useState(0);
  const [page, setPage]             = useState(0);           // 0-indexed
  const [loading, setLoading]       = useState(true);
  const [search, setSearch]         = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [filter, setFilter]         = useState('all');
  const [actionUser, setActionUser] = useState(null);
  const [saving, setSaving]         = useState(false);

  // debounce search
  const [errorMsg, setErrorMsg]     = useState(null);

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => { setSearch(searchInput); setPage(0); }, 400);
    return () => clearTimeout(t);
  }, [searchInput]);

  useEffect(() => { fetchUsers(); }, [search, filter, page]);

  const fetchUsers = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      let query = supabase
        .from('profiles')
        .select('*', { count: 'exact' })
        .order('updated_at', { ascending: false })
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (search) {
        query = query.or(
          `first_name.ilike.%${search}%,last_name.ilike.%${search}%,friend_code.ilike.%${search}%`
        );
      }
      if (filter === 'premium')  query = query.eq('is_premium', true);
      if (filter === 'verified') query = query.eq('is_verified', true);
      if (filter === 'banned')   query = query.eq('is_banned', true);

      const { data, count, error } = await query;
      if (error) {
        setErrorMsg(error.message);
      } else {
        setUsers(data || []);
        setTotal(count || 0);
      }
    } catch (e) {
      setErrorMsg(e.message);
    } finally {
      setLoading(false);
    }
  };

  const updateUser = async (userId, updates) => {
    setSaving(true);
    const { error } = await supabase.from('profiles').update(updates).eq('id', userId);
    if (error) {
      alert(`Update failed: ${error.message}`);
    } else {
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, ...updates } : u));
      setActionUser(u => u && u.id === userId ? { ...u, ...updates } : u);
    }
    setSaving(false);
  };

  const deleteUser = async (userId) => {
    if (!window.confirm('ARE YOU SURE? This will permanently delete this user data from the profiles table. Note: Their login account will remain until deleted from Supabase Auth.')) return;
    
    setSaving(true);
    const { error } = await supabase.from('profiles').delete().eq('id', userId);
    
    if (error) {
      alert(`Delete failed: ${error.message}`);
    } else {
      setUsers(prev => prev.filter(u => u.id !== userId));
      setActionUser(null);
    }
    setSaving(false);
  };

  const totalPages = Math.ceil(total / PAGE_SIZE);
  const displayName = u => `${u.first_name || ''} ${u.last_name || ''}`.trim() || u.friend_code || 'Unknown';

  return (
    <div className="flex flex-col gap-8 pb-10">
      {/* Header */}
      <header className="flex justify-between items-end flex-wrap gap-4">
        <div>
          <h2 className="text-3xl font-black font-heading tracking-tighter mb-1">Global Directory</h2>
          <p className="text-text-muted text-sm font-medium">
            {loading ? 'Loading...' : `${total.toLocaleString()} members total`}
          </p>
        </div>
        <button
          onClick={() => fetchUsers()}
          className="bg-white/5 border border-border px-5 py-2.5 rounded-2xl text-sm font-bold flex items-center gap-2 hover:bg-white/10 transition-all"
        >
          <RefreshCw size={15} /> Refresh
        </button>
      </header>

      <div className="glass-panel p-6">
        {errorMsg && (
          <div className="mb-6 p-4 rounded-2xl bg-danger/10 border border-danger/20 flex items-center gap-3 text-danger text-sm font-bold animate-fade-in">
            <AlertCircle size={18} />
            {errorMsg}
          </div>
        )}

        {/* Search + Filters */}
        <div className="flex flex-col md:flex-row gap-3 mb-6">
          <div className="flex-1 relative group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={16} />
            <input
              type="text"
              placeholder="Search by name or friend code..."
              value={searchInput}
              onChange={e => setSearchInput(e.target.value)}
              className="w-full bg-white/5 border border-border rounded-2xl py-2.5 pl-11 pr-4 text-sm font-semibold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
            />
          </div>
          <div className="flex gap-2 flex-wrap">
            {[
              { key: 'all',      label: 'All' },
              { key: 'premium',  label: '⭐ Premium' },
              { key: 'verified', label: '✓ Verified' },
              { key: 'banned',   label: '🚫 Banned' },
            ].map(f => (
              <button
                key={f.key}
                onClick={() => { setFilter(f.key); setPage(0); }}
                className={`px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-widest transition-all ${
                  filter === f.key
                    ? 'bg-accent text-white accent-glow'
                    : 'bg-white/5 border border-border text-text-muted hover:bg-white/10'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto custom-scroll">
          <table className="w-full border-collapse">
            <thead>
              <tr className="text-left border-b border-border">
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px]">Member</th>
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px] hidden sm:table-cell">Friend Code</th>
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px] hidden md:table-cell">Watch Time</th>
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px]">Badges</th>
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px] hidden lg:table-cell">Joined</th>
                <th className="pb-3 px-3 text-[10px] font-black text-text-dim uppercase tracking-[2px] text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center">
                    <Loader2 className="animate-spin mx-auto text-accent" size={28} />
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-16 text-center text-text-dim text-sm font-semibold">
                    No users found
                  </td>
                </tr>
              ) : users.map(user => (
                <motion.tr
                  key={user.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="group border-b border-white/5 last:border-0 hover:bg-white/5 transition-colors"
                >
                  {/* Avatar + Name */}
                  <td className="py-3 px-3">
                    <div className="flex items-center gap-3">
                      {user.avatar_url ? (
                        <img src={user.avatar_url} className="w-9 h-9 rounded-xl object-cover flex-shrink-0" alt="" />
                      ) : (
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-white/10 to-white/5 border border-white/10 flex items-center justify-center font-bold text-sm flex-shrink-0">
                          {displayName(user)[0]?.toUpperCase() || '?'}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-bold truncate max-w-[140px]">{displayName(user)}</p>
                        <p className="text-[10px] text-text-dim font-medium truncate max-w-[140px]">{user.id.slice(0, 12)}…</p>
                      </div>
                    </div>
                  </td>

                  {/* Friend Code */}
                  <td className="py-3 px-3 hidden sm:table-cell">
                    <span className="text-[11px] font-black text-accent tracking-widest bg-accent/10 px-2 py-1 rounded-lg">
                      #{user.friend_code || '—'}
                    </span>
                  </td>

                  {/* Watch Time */}
                  <td className="py-3 px-3 hidden md:table-cell">
                    <span className="text-xs font-bold text-text-muted">{user.watch_time_minutes || 0}m</span>
                  </td>

                  {/* Badges */}
                  <td className="py-3 px-3">
                    <div className="flex gap-2 items-center">
                      {user.is_premium  && <Star      size={13} className="text-warning"  fill="currentColor" />}
                      {user.is_verified && <ShieldCheck size={13} className="text-info"   fill="currentColor" />}
                      {user.is_banned   && <Ban        size={13} className="text-danger" />}
                    </div>
                  </td>

                  {/* Joined */}
                  <td className="py-3 px-3 hidden lg:table-cell">
                    <span className="text-[11px] font-bold text-text-dim">
                      {user.updated_at ? new Date(user.updated_at).toLocaleDateString('en', { year:'numeric', month:'short', day:'numeric' }) : '—'}
                    </span>
                  </td>

                  {/* Actions */}
                  <td className="py-3 px-3 text-right">
                    <button
                      onClick={() => setActionUser(actionUser?.id === user.id ? null : user)}
                      className={`w-8 h-8 rounded-lg flex items-center justify-center transition-all ml-auto ${
                        actionUser?.id === user.id
                          ? 'bg-accent text-white'
                          : 'hover:bg-white/10 text-text-dim hover:text-white'
                      }`}
                    >
                      <MoreVertical size={15} />
                    </button>
                  </td>
                </motion.tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="mt-6 pt-5 border-t border-border flex items-center justify-between">
            <span className="text-xs font-bold text-text-dim">
              Page {page + 1} of {totalPages} &nbsp;·&nbsp; {total.toLocaleString()} users
            </span>
            <div className="flex items-center gap-2">
              <button
                disabled={page === 0 || loading}
                onClick={() => setPage(p => p - 1)}
                className="w-9 h-9 rounded-xl bg-white/5 border border-border flex items-center justify-center text-text-muted hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <ChevronLeft size={16} />
              </button>

              {/* Page number pills */}
              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                const p = totalPages <= 7 ? i : (page < 4 ? i : page - 3 + i);
                if (p >= totalPages) return null;
                return (
                  <button
                    key={p}
                    onClick={() => setPage(p)}
                    className={`w-9 h-9 rounded-xl text-xs font-bold transition-all ${
                      p === page
                        ? 'bg-accent text-white accent-glow'
                        : 'bg-white/5 border border-border text-text-muted hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {p + 1}
                  </button>
                );
              })}

              <button
                disabled={page >= totalPages - 1 || loading}
                onClick={() => setPage(p => p + 1)}
                className="w-9 h-9 rounded-xl bg-white/5 border border-border flex items-center justify-center text-text-muted hover:bg-white/10 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition-all"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Action Toolbar */}
      <AnimatePresence>
        {actionUser && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="fixed bottom-0 left-0 right-0 lg:bottom-8 lg:left-1/2 lg:-translate-x-1/2 z-50 glass-panel px-6 py-4 flex flex-col md:flex-row items-center gap-4 lg:gap-5 shadow-2xl rounded-t-3xl lg:rounded-3xl border-t lg:border border-white/10"
            style={{ minWidth: 'auto', width: '100%', maxWidth: '800px' }}
          >
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold truncate">{displayName(actionUser)}</p>
              <p className="text-[10px] text-text-dim">#{actionUser.friend_code}</p>
            </div>

            <div className="flex flex-wrap justify-center gap-2">
              <ActionBtn
                active={actionUser.is_premium}
                activeClass="bg-yellow-500/20 text-yellow-400 border-yellow-500/30"
                onClick={() => updateUser(actionUser.id, { is_premium: !actionUser.is_premium })}
                disabled={saving}
                icon={<Star size={13} fill={actionUser.is_premium ? 'currentColor' : 'none'} />}
                label={actionUser.is_premium ? 'Premium' : 'Premium'}
              />
              <ActionBtn
                active={actionUser.is_verified}
                activeClass="bg-blue-500/20 text-blue-400 border-blue-500/30"
                onClick={() => updateUser(actionUser.id, { is_verified: !actionUser.is_verified })}
                disabled={saving}
                icon={<ShieldCheck size={13} />}
                label={actionUser.is_verified ? 'Verified' : 'Verify'}
              />
              <ActionBtn
                active={actionUser.is_banned}
                activeClass="bg-red-500/20 text-red-400 border-red-500/30"
                onClick={() => updateUser(actionUser.id, { is_banned: !actionUser.is_banned })}
                disabled={saving}
                icon={<Ban size={13} />}
                label={actionUser.is_banned ? 'Banned' : 'Ban'}
              />
              <div className="hidden sm:block w-px h-6 bg-white/10 mx-1" />
              <button
                disabled={saving}
                onClick={() => deleteUser(actionUser.id)}
                className="px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border border-red-500/20 bg-red-500/5 text-red-500 hover:bg-red-500 hover:text-white transition-all disabled:opacity-50"
              >
                <Trash2 size={13} />
                Delete
              </button>
            </div>

            <button
              onClick={() => setActionUser(null)}
              className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center text-text-dim hover:text-white hover:bg-white/10 transition-all flex-shrink-0"
            >
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function ActionBtn({ active, activeClass, onClick, disabled, icon, label }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`px-3 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
        active ? activeClass : 'bg-white/5 border-white/10 text-text-muted hover:bg-white/10 hover:text-white'
      }`}
    >
      {icon} {label}
    </button>
  );
}
