import React, { useEffect, useState } from 'react';
import { Users, Play, Heart, Clock, Activity, Smartphone, Download } from 'lucide-react';
import StatCard from '../components/StatCard';
import { supabase } from '../services/supabase';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, BarChart, Bar
} from 'recharts';

export default function Dashboard() {
  const [stats, setStats] = useState({ users: 0, streams: 0, watchlist: 0, avgWatch: 0, totalWatch: 0, installs: 0, totalInstalls: 0 });
  const [chartData, setChartData] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchStats();
    fetchChartData();
  }, []);

  const fetchStats = async () => {
    try {
      const [usersRes, watchlistRes, watchTimeRes, devicesRes, totalDevicesRes] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }),
        supabase.from('watchlist').select('id', { count: 'exact', head: true }),
        supabase.from('profiles').select('watch_time_minutes'),
        supabase.from('active_devices').select('device_id', { count: 'exact', head: true })
          .eq('is_active', true)
          .neq('platform', 'web'),
        supabase.from('active_devices').select('device_id', { count: 'exact', head: true })
          .neq('platform', 'web'),
      ]);

      const totalUsers = usersRes.count || 0;
      const totalWatchlist = watchlistRes.count || 0;
      const activeInstalls = devicesRes.count || 0;
      const totalInstalls = totalDevicesRes.count || 0;
      const watchTimes = watchTimeRes.data || [];
      const totalWatch = watchTimes.reduce((s, r) => s + (r.watch_time_minutes || 0), 0);
      const avgWatch = watchTimes.length
        ? Math.round(totalWatch / watchTimes.length)
        : 0;

      setStats({ 
        users: totalUsers, 
        streams: 0, 
        watchlist: totalWatchlist, 
        avgWatch, 
        totalWatch, 
        installs: activeInstalls,
        totalInstalls: totalInstalls 
      });
    } catch (e) {
      console.error('fetchStats error', e);
    } finally {
      setLoading(false);
    }
  };

  const fetchChartData = async () => {
    try {
      // Get signups per day for last 7 days
      const days = Array.from({ length: 7 }, (_, i) => {
        const d = new Date();
        d.setDate(d.getDate() - (6 - i));
        return d.toISOString().split('T')[0];
      });

      const { data: profiles } = await supabase
        .from('profiles')
        .select('updated_at')
        .gte('updated_at', days[0]);

      const { data: watchlistRows } = await supabase
        .from('watchlist')
        .select('created_at')
        .gte('created_at', days[0]);

      const chart = days.map(day => {
        const label = new Date(day).toLocaleDateString('en', { weekday: 'short' });
        const users = (profiles || []).filter(p => p.updated_at?.startsWith(day)).length;
        const engagement = (watchlistRows || []).filter(w => w.created_at?.startsWith(day)).length;
        return { name: label, users, engagement };
      });

      setChartData(chart);
    } catch (e) {
      console.error('fetchChartData error', e);
    }
  };

  return (
    <div className="flex flex-col gap-8 pb-10">
      <header>
        <h2 className="text-3xl font-black font-heading tracking-tighter mb-2">Command Center</h2>
        <p className="text-text-muted text-sm font-medium">Real-time ecosystem monitoring and analytics.</p>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-6">
        <StatCard label="Total Users" value={loading ? '...' : stats.users.toLocaleString()} icon={Users} trend="up" trendValue="Live" color="#3b82f6" />
        <StatCard label="Current Active" value={loading ? '...' : stats.installs.toLocaleString()} icon={Smartphone} trend="up" trendValue="Live" color="#22c55e" />
        <StatCard label="Total Installs" value={loading ? '...' : stats.totalInstalls.toLocaleString()} icon={Download} trend="up" trendValue="Unique" color="#f59e0b" />
        <StatCard label="Watchlist Items" value={loading ? '...' : stats.watchlist.toLocaleString()} icon={Heart} trend="up" trendValue="Live" color="#e50914" />
        <StatCard 
          label="Total Watch Time" 
          value={loading ? '...' : stats.totalWatch > 60 ? `${Math.round(stats.totalWatch / 60)}h` : `${stats.totalWatch}m`} 
          icon={Play} 
          trend="up" 
          trendValue="All time" 
          color="#3b82f6" 
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 glass-panel p-8">
          <div className="flex justify-between items-center mb-8">
            <div>
              <h3 className="text-lg font-black font-heading tracking-tight">Engagement Analytics</h3>
              <p className="text-xs text-text-dim font-bold uppercase tracking-widest mt-1">New Signups vs Content Interactions (Last 7 Days)</p>
            </div>
            <div className="flex gap-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-blue-500" />
                <span className="text-[10px] font-bold text-text-muted">USERS</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 rounded-full bg-accent" />
                <span className="text-[10px] font-bold text-text-muted">ENGAGEMENT</span>
              </div>
            </div>
          </div>

          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="colorUsers" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="colorActivity" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#e50914" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#e50914" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: '#71717a', fontSize: 10, fontWeight: 700 }} dy={10} />
                <YAxis hide />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0c0c0c', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
                  itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                />
                <Area type="monotone" dataKey="users" stroke="#3b82f6" strokeWidth={3} fillOpacity={1} fill="url(#colorUsers)" />
                <Area type="monotone" dataKey="engagement" stroke="#e50914" strokeWidth={3} fillOpacity={1} fill="url(#colorActivity)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="flex flex-col gap-6">
          <div className="glass-panel p-6 flex-1">
            <h3 className="text-sm font-black font-heading tracking-tight mb-4 flex items-center gap-2">
              <Activity size={18} className="text-accent" />
              SYSTEM HEALTH
            </h3>
            <div className="space-y-4">
              <HealthItem label="Supabase DB" value="Online" status="good" />
              <HealthItem label="Auth Service" value="Active" status="good" />
              <HealthItem label="Storage" value="Active" status="good" />
              <HealthItem label="Edge Functions" value="Deployed" status="good" />
            </div>
          </div>

          <div className="glass-panel p-6">
            <h3 className="text-sm font-black font-heading tracking-tight mb-4 flex items-center gap-2">
              <Smartphone size={18} className="text-accent" />
              WEEKLY SIGNUPS
            </h3>
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <Bar dataKey="users" fill="var(--accent)" radius={[4, 4, 0, 0]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: '#0c0c0c', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px' }}
                    itemStyle={{ fontSize: '12px', fontWeight: 'bold' }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      <style>{`
        .bg-blue-500 { background: #3b82f6; }
        .text-accent { color: var(--accent); }
      `}</style>
    </div>
  );
}

function HealthItem({ label, value, status }) {
  return (
    <div className="flex items-center justify-between p-3 rounded-xl bg-white/5 border border-white/5">
      <div>
        <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest">{label}</p>
        <p className="text-sm font-black">{value}</p>
      </div>
      <div className={`w-2 h-2 rounded-full ${status === 'good' ? 'status-online' : 'bg-danger'}`} />
    </div>
  );
}
