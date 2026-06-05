import React, { useEffect, useState } from 'react';
import {
  Smartphone, AlertCircle,
  CheckCircle2, Trash2,
  ExternalLink, Loader2
} from 'lucide-react';
import { supabase } from '../services/supabase';

export default function AppUpdates() {
  const [versions, setVersions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [savingMaintenance, setSavingMaintenance] = useState(false);

  useEffect(() => {
    fetchVersions();
    fetchSystemConfig();
  }, []);

  const fetchVersions = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('app_updates')
      .select('*')
      .order('release_date', { ascending: false });
    setVersions(data || []);
    setLoading(false);
  };

  const fetchSystemConfig = async () => {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', 'maintenance_mode')
      .single();
    if (data) setMaintenanceMode(data.value === true);
  };

  const toggleMaintenance = async () => {
    setSavingMaintenance(true);
    const newValue = !maintenanceMode;
    const { error } = await supabase
      .from('system_config')
      .upsert({ key: 'maintenance_mode', value: newValue, updated_at: new Date() });

    if (!error) setMaintenanceMode(newValue);
    else alert(`Failed to update maintenance mode: ${error.message}`);
    setSavingMaintenance(false);
  };

  const deleteVersion = async (id) => {
    if (!window.confirm('Delete this version record from history?')) return;
    const { error } = await supabase.from('app_updates').delete().eq('id', id);
    if (!error) fetchVersions();
  };

  return (
    <div className="flex flex-col gap-8 pb-10">
      <header className="flex justify-between items-end">
        <div>
          <h2 className="text-3xl font-black font-heading tracking-tighter mb-2">Release Management</h2>
          <p className="text-text-muted text-sm font-medium">Monitor platform versions and control global network access.</p>
        </div>
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Version History List */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          <div className="glass-panel p-8">
            <h3 className="text-lg font-black font-heading tracking-tight mb-6 flex items-center gap-2">
              <Smartphone size={20} className="text-accent" />
              ACTIVE VERSIONS
            </h3>
            <div className="space-y-4">
              {loading ? (
                <div className="py-12 flex justify-center"><Loader2 className="animate-spin text-accent" /></div>
              ) : versions.length === 0 ? (
                <div className="py-12 text-center">
                  <p className="text-text-dim font-bold">No versions found in database.</p>
                  <p className="text-[10px] text-text-muted uppercase tracking-widest mt-2">Add rows to "app_updates" in Supabase to see them here.</p>
                </div>
              ) : versions.map((v) => (
                <div key={v.id} className="flex items-center justify-between p-4 rounded-2xl border border-white/5 hover:border-white/10 transition-all" style={{ background: 'rgba(255,255,255,0.02)' }}>
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center font-black text-xs text-accent">
                      {v.version.charAt(0).toUpperCase() || 'V'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold">{v.version}</span>
                        {v.is_forced && <span className="bg-danger/10 text-danger text-[9px] font-black uppercase px-2 py-0.5 rounded">FORCE UPDATE</span>}
                        <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded ${v.type === 'Stable' ? 'bg-success/10 text-success' : 'bg-warning/10 text-warning'}`}>
                          {v.type}
                        </span>
                      </div>
                      <p className="text-[10px] text-text-dim font-bold uppercase tracking-widest mt-0.5">
                        Released {new Date(v.release_date).toLocaleDateString()} • {v.file_size || 'APK'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    {v.download_url && (
                      <a href={v.download_url} target="_blank" rel="noreferrer" className="p-2 rounded-xl bg-white/5 text-text-muted hover:text-accent transition-all">
                        <ExternalLink size={18} />
                      </a>
                    )}
                    <button onClick={() => deleteVersion(v.id)} className="p-2 rounded-xl bg-white/5 text-text-muted hover:text-danger transition-all">
                      <Trash2 size={18} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Sidebar Controls */}
        <div className="flex flex-col gap-6">
          <div className={`glass-panel p-8 border-transition ${maintenanceMode ? 'bg-danger/10 border-danger shadow-[0_0_40px_rgba(229,9,20,0.1)]' : 'bg-gradient-to-br from-danger/5 to-transparent border-danger/20'}`}>
            <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-6 transition-colors ${maintenanceMode ? 'bg-danger text-white shadow-lg shadow-danger/20' : 'bg-danger/10 text-danger'}`}>
              <AlertCircle size={28} />
            </div>
            <h3 className="text-lg font-black font-heading tracking-tight mb-2 uppercase">MAINTENANCE MODE</h3>
            <p className="text-sm text-text-muted font-medium mb-6">
              {maintenanceMode
                ? "The network is currently LOCKED. All mobile users are blocked."
                : "Instantly lock the app for all users during server maintenance."}
            </p>
            <button
              onClick={toggleMaintenance}
              disabled={savingMaintenance}
              className={`w-full py-4 rounded-2xl font-black text-xs tracking-widest transition-all uppercase flex items-center justify-center gap-2 ${maintenanceMode
                  ? 'bg-white text-danger border-none hover:bg-white/90'
                  : 'bg-danger/10 text-danger border border-danger/20 hover:bg-danger hover:text-white'
                }`}
            >
              {savingMaintenance && <Loader2 className="animate-spin" size={14} />}
              {maintenanceMode ? "Disable Maintenance" : "Enable Maintenance"}
            </button>
          </div>

          <div className="glass-panel p-8">
            <h3 className="text-xs font-black text-text-dim uppercase tracking-widest mb-6">Environment Status</h3>
            <div className="space-y-4">
              <div className="flex justify-between items-center text-xs font-bold">
                <span className="text-text-muted">Live Sync</span>
                <span className="text-success flex items-center gap-1">
                  <CheckCircle2 size={12} /> Active
                </span>
              </div>
              <div className="flex justify-between items-center text-xs font-bold">
                <span className="text-text-muted">Update Channel</span>
                <span className="text-accent uppercase tracking-tighter">Production</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
