import React, { useEffect, useState } from 'react';
import {
  History, Search, DownloadCloud, UserPlus,
  LogIn, Heart, MessageSquare, Users, RefreshCw
} from 'lucide-react';
import { supabase } from '../services/supabase';

const EVENT_TYPES = {
  new_user: { label: 'New User', icon: UserPlus, color: '#22c55e' },
  watchlist: { label: 'Watchlist', icon: Heart, color: '#e50914' },
  friendship: { label: 'Friendship', icon: Users, color: '#3b82f6' },
  message: { label: 'Message', icon: MessageSquare, color: '#a855f7' },
  login: { label: 'Auth Event', icon: LogIn, color: '#f59e0b' },
};

function timeAgo(dateStr) {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ActivityLogs() {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [counts, setCounts] = useState({ newUsers: 0, watchlist: 0, friendships: 0 });

  useEffect(() => { fetchLogs(); fetchCounts(); }, []);

  const fetchLogs = async () => {
    setLoading(true);
    try {
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

      const [profilesRes, watchlistRes, friendsRes, messagesRes] = await Promise.all([
        supabase.from('profiles').select('id, first_name, friend_code, updated_at').gte('updated_at', since).order('updated_at', { ascending: false }).limit(20),
        supabase.from('watchlist').select('id, user_id, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(20),
        supabase.from('friendships').select('id, user_id, friend_id, status, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(20),
        supabase.from('messages').select('id, sender_id, created_at').gte('created_at', since).order('created_at', { ascending: false }).limit(20),
      ]);

      const events = [
        ...(profilesRes.data || []).map(r => ({
          id: `user-${r.id}`, type: 'new_user',
          event: `New user joined: ${r.first_name || r.friend_code || 'Unknown'}`,
          detail: `#${r.friend_code}`, time: r.updated_at,
        })),
        ...(watchlistRes.data || []).map(r => ({
          id: `wl-${r.id}`, type: 'watchlist',
          event: `User added to watchlist`,
          detail: r.user_id?.slice(0, 8), time: r.created_at,
        })),
        ...(friendsRes.data || []).map(r => ({
          id: `fr-${r.id}`, type: 'friendship',
          event: `Friend request ${r.status}`,
          detail: r.user_id?.slice(0, 8), time: r.created_at,
        })),
        ...(messagesRes.data || []).map(r => ({
          id: `msg-${r.id}`, type: 'message',
          event: `New message sent`,
          detail: r.sender_id?.slice(0, 8), time: r.created_at,
        })),
      ].sort((a, b) => new Date(b.time) - new Date(a.time));

      setLogs(events);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const fetchCounts = async () => {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [newUsers, watchlist, friendships] = await Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('watchlist').select('id', { count: 'exact', head: true }).gte('created_at', since),
      supabase.from('friendships').select('id', { count: 'exact', head: true }).gte('created_at', since),
    ]);
    setCounts({
      newUsers: newUsers.count || 0,
      watchlist: watchlist.count || 0,
      friendships: friendships.count || 0,
    });
  };

  const filtered = logs.filter(l =>
    !search || l.event.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-8 pb-10">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-black font-heading tracking-tighter mb-2">Audit Trails</h2>
          <p className="text-text-muted text-sm font-medium">Live platform activity — last 7 days.</p>
        </div>
        <button
          onClick={fetchLogs}
          className="bg-white/5 border border-border px-6 py-3 rounded-2xl text-sm font-bold flex items-center gap-2 hover:bg-white/10 transition-all"
        >
          <RefreshCw size={16} /> Refresh
        </button>
      </header>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <LogSummaryCard title="New Users (24h)" count={counts.newUsers} color="var(--success)" />
        <LogSummaryCard title="Watchlist Actions (24h)" count={counts.watchlist} color="var(--accent)" />
        <LogSummaryCard title="Friend Requests (24h)" count={counts.friendships} color="#3b82f6" />
      </div>

      <div className="glass-panel p-8">
        <div className="flex gap-4 mb-8">
          <div className="flex-1 relative group">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim group-focus-within:text-accent transition-colors" size={18} />
            <input
              type="text"
              placeholder="Filter events..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full bg-white/5 border border-border rounded-2xl py-3 pl-12 pr-4 text-sm font-semibold outline-none focus:border-accent/50 focus:bg-white/10 transition-all"
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          {loading ? (
            <p className="text-center text-text-dim py-12 text-sm">Loading activity...</p>
          ) : filtered.length === 0 ? (
            <p className="text-center text-text-dim py-12 text-sm">No events found</p>
          ) : filtered.map((log) => {
            const meta = EVENT_TYPES[log.type] || EVENT_TYPES.login;
            const Icon = meta.icon;
            return (
              <div key={log.id} className="flex items-center gap-6 p-4 rounded-2xl border border-white/5 hover:border-white/10 transition-all" style={{ background: 'rgba(255,255,255,0.02)' }}>
                <div className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
                  style={{ background: `${meta.color}15`, color: meta.color }}>
                  <Icon size={20} />
                </div>
                <div className="flex-1">
                  <div className="flex justify-between items-start mb-1">
                    <p className="text-sm font-bold tracking-tight">{log.event}</p>
                    <span className="text-[10px] font-bold text-text-dim uppercase tracking-widest shrink-0 ml-4">{timeAgo(log.time)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest" style={{ color: meta.color }}>{meta.label}</span>
                    {log.detail && <span className="text-[10px] font-bold text-text-dim">• {log.detail}</span>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function LogSummaryCard({ title, count, color }) {
  return (
    <div className="glass-panel p-6 flex items-center justify-between">
      <div>
        <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest mb-1">{title}</p>
        <p className="text-2xl font-black font-heading tracking-tight">{count}</p>
      </div>
      <div className="w-10 h-10 rounded-full flex items-center justify-center bg-white/5" style={{ color }}>
        <History size={20} />
      </div>
    </div>
  );
}
