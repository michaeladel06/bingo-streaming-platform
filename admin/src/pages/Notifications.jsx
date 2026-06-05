import React, { useEffect, useState } from 'react';
import {
  Bell, Send, Smartphone, History,
  Trash2, Info, Zap, Users, CheckCircle2, AlertTriangle
} from 'lucide-react';
import { supabase } from '../services/supabase';

// Use the URL and Key from the client service or env
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://ljmqbsmpfmzzhrilctgv.supabase.co';
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_T6YP3iD2z1ZmYjVrWvvWLA_Kmfkj8EH';

export default function Notifications() {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [target, setTarget] = useState('all');
  const [sending, setSending] = useState(false);
  const [result, setResult] = useState(null); // { ok, message }
  const [history, setHistory] = useState([]);
  const [tokenCount, setTokenCount] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchHistory(); fetchTokenCount(); }, []);

  const fetchTokenCount = async () => {
    const { count } = await supabase
      .from('profiles')
      .select('fcm_token', { count: 'exact', head: true })
      .not('fcm_token', 'is', null);
    setTokenCount(count || 0);
  };

  const fetchHistory = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('notifications_log')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    setHistory(data || []);
    setLoading(false);
  };

  const handleSend = async () => {
    if (!title.trim() || !body.trim()) {
      setResult({ ok: false, message: 'Title and body are required.' });
      return;
    }
    setSending(true);
    setResult(null);

    try {
      // Fetch FCM tokens based on target audience
      let query = supabase.from('profiles').select('fcm_token, id').not('fcm_token', 'is', null);
      if (target === 'premium') query = query.eq('is_premium', true);
      if (target === 'free') query = query.eq('is_premium', false);

      const { data: users } = await query;
      const tokens = (users || []).map(u => u.fcm_token).filter(Boolean);

      if (tokens.length === 0) {
        setResult({ ok: false, message: 'No registered push tokens for this audience.' });
        setSending(false);
        return;
      }

      // Call send-push edge function for each token (batched)
      let sent = 0;
      for (const token of tokens) {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/send-push`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({ token, title, body }),
        });
        if (res.ok) sent++;
      }

      // Log the broadcast
      await supabase.from('notifications_log').insert({
        title, body, target, sent_count: sent, total_tokens: tokens.length,
      });

      setResult({ ok: true, message: `✅ Sent to ${sent} / ${tokens.length} devices.` });
      setTitle('');
      setBody('');
      fetchHistory();
    } catch (e) {
      setResult({ ok: false, message: `Error: ${e.message}` });
    } finally {
      setSending(false);
    }
  };

  const deleteLog = async (id) => {
    await supabase.from('notifications_log').delete().eq('id', id);
    setHistory(prev => prev.filter(h => h.id !== id));
  };

  return (
    <div className="flex flex-col gap-8 pb-10">
      <header>
        <h2 className="text-3xl font-black font-heading tracking-tighter mb-2">Notification Center</h2>
        <p className="text-text-muted text-sm font-medium">
          Broadcast push notifications to your users. <span className="text-accent font-bold">{tokenCount} devices</span> registered.
        </p>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Compose */}
        <div className="lg:col-span-2 flex flex-col gap-8">
          <div className="glass-panel p-8">
            <h3 className="text-lg font-black font-heading tracking-tight mb-6 flex items-center gap-2">
              <Send size={20} className="text-accent" />
              CREATE BROADCAST
            </h3>

            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-text-dim uppercase tracking-widest ml-1">Target Audience</label>
                  <select
                    value={target}
                    onChange={e => setTarget(e.target.value)}
                    className="w-full bg-white/5 border border-border rounded-2xl p-4 text-sm font-bold outline-none focus:border-accent/50 appearance-none cursor-pointer"
                  >
                    <option value="all">All Registered Users</option>
                    <option value="premium">Premium Members Only</option>
                    <option value="free">Free Tier Only</option>
                  </select>
                </div>
                <div className="space-y-2">
                  <label className="text-[10px] font-bold text-text-dim uppercase tracking-widest ml-1">Delivery Mode</label>
                  <div className="w-full bg-white/5 border border-border rounded-2xl p-4 text-sm font-bold text-text-muted">
                    FCM High Priority Push
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-text-dim uppercase tracking-widest ml-1">Notification Title</label>
                <input
                  type="text"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                  placeholder="e.g. New movie just dropped! 🎬"
                  className="w-full bg-white/5 border border-border rounded-2xl p-4 text-sm font-bold outline-none focus:border-accent/50 transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-[10px] font-bold text-text-dim uppercase tracking-widest ml-1">Message Body</label>
                <textarea
                  value={body}
                  onChange={e => setBody(e.target.value)}
                  placeholder="Enter your notification message..."
                  className="w-full h-32 bg-white/5 border border-border rounded-2xl p-4 text-sm font-medium outline-none focus:border-accent/50 transition-all custom-scroll resize-none"
                />
              </div>

              {result && (
                <div className={`flex items-center gap-3 p-4 rounded-2xl ${result.ok ? 'bg-green-500/10 border border-green-500/20' : 'bg-red-500/10 border border-red-500/20'}`}>
                  {result.ok
                    ? <CheckCircle2 size={18} style={{ color: '#22c55e' }} />
                    : <AlertTriangle size={18} style={{ color: '#ef4444' }} />}
                  <span className="text-sm font-bold">{result.message}</span>
                </div>
              )}

              <div className="flex justify-end pt-4 border-t border-white/5">
                <button
                  onClick={handleSend}
                  disabled={sending || !title || !body}
                  className="bg-accent px-10 py-3 rounded-2xl text-sm font-bold accent-glow flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.02] transition-all"
                >
                  <Zap size={18} />
                  {sending ? 'Sending...' : 'Send Instant Push'}
                </button>
              </div>
            </div>
          </div>

          {/* History */}
          <div className="glass-panel p-8">
            <h3 className="text-lg font-black font-heading tracking-tight mb-6 flex items-center gap-2">
              <History size={20} className="text-accent" />
              BROADCAST HISTORY
            </h3>
            <div className="space-y-4">
              {loading ? (
                <p className="text-text-dim text-sm text-center py-8">Loading history...</p>
              ) : history.length === 0 ? (
                <p className="text-text-dim text-sm text-center py-8">No broadcasts yet</p>
              ) : history.map(item => (
                <div key={item.id} className="p-5 rounded-2xl border border-white/5 hover:border-white/10 transition-all group" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h4 className="text-sm font-black tracking-tight">{item.title}</h4>
                      <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest">
                        {new Date(item.created_at).toLocaleString()} • {item.target === 'all' ? 'All Users' : item.target === 'premium' ? 'Premium' : 'Free Tier'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 bg-accent/10 px-3 py-1 rounded-lg">
                      <Smartphone size={14} className="text-accent" />
                      <span className="text-[10px] font-black text-accent">{item.sent_count || 0}/{item.total_tokens || 0} SENT</span>
                    </div>
                  </div>
                  <p className="text-xs text-text-muted font-medium mb-4 line-clamp-2">{item.body}</p>
                  <div className="flex justify-end border-t border-white/5 pt-4 opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      onClick={() => deleteLog(item.id)}
                      className="text-[10px] font-bold text-text-dim hover:text-danger uppercase tracking-widest flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <div className="flex flex-col gap-6">
          <div className="glass-panel p-8">
            <h3 className="text-sm font-black font-heading tracking-tight mb-6 flex items-center gap-2">
              <Info size={18} className="text-accent" />
              AUDIENCE STATS
            </h3>
            <div className="space-y-6">
              <InsightItem label="Devices with Push Enabled" value={tokenCount.toLocaleString()} sub="Active FCM tokens" />
              <InsightItem label="Total Broadcasts" value={history.length.toString()} sub="All time" />
            </div>
          </div>

          <div className="glass-panel p-8" style={{ background: 'rgba(229,9,20,0.05)', borderColor: 'rgba(229,9,20,0.2)' }}>
            <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center text-accent mb-6">
              <Bell size={28} />
            </div>
            <h3 className="text-lg font-black font-heading tracking-tight mb-2">PUSH TIPS</h3>
            <ul className="text-xs text-text-muted font-medium space-y-2 list-disc list-inside">
              <li>Keep titles under 60 characters</li>
              <li>Be specific and action-oriented</li>
              <li>Personalization increases open rates</li>
              <li>Avoid sending more than 2/day</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function InsightItem({ label, value, sub }) {
  return (
    <div>
      <p className="text-[10px] font-bold text-text-dim uppercase tracking-widest mb-1">{label}</p>
      <p className="text-2xl font-black font-heading tracking-tight">{value}</p>
      <p className="text-[10px] font-bold text-text-muted uppercase tracking-tighter">{sub}</p>
    </div>
  );
}
