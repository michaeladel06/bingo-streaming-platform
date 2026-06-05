import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Settings as SettingsIcon, Play, Globe, Smartphone, Monitor, Moon, Sun, Volume2, Languages, RotateCcw } from 'lucide-react';
import { Preferences } from '@capacitor/preferences';

const PREFS_KEY = 'bingo_app_settings';

const DEFAULTS = {
  videoQuality: 'auto',
  autoplayNext: true,
  cellularDownloads: false,
  cellularStreaming: true,
  defaultPlayer: 'internal',
  theme: 'dark',
  language: 'en',
  reduceMotion: false,
  dataSaver: false,
};

function Segmented({ value, options, onChange, fullWidth = false }) {
  return (
    <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '10px', padding: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
      {options.map(opt => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              flex: fullWidth ? 1 : undefined,
              padding: '6px 12px',
              background: active ? 'var(--accent)' : 'transparent',
              color: active ? '#fff' : '#a1a1aa',
              border: 'none',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s'
            }}
          >{opt.label}</button>
        );
      })}
    </div>
  );
}

function Toggle({ checked, onChange, disabled }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      style={{
        width: '46px',
        height: '26px',
        borderRadius: '13px',
        background: checked ? 'var(--accent)' : 'rgba(255,255,255,0.1)',
        border: 'none',
        position: 'relative',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.4 : 1,
        transition: 'background 0.2s',
        flexShrink: 0,
        padding: 0
      }}
    >
      <div style={{
        position: 'absolute',
        top: '3px',
        left: checked ? '23px' : '3px',
        width: '20px',
        height: '20px',
        borderRadius: '50%',
        background: '#fff',
        transition: 'left 0.2s'
      }} />
    </button>
  );
}

function Section({ title, children }) {
  return (
    <div className="profile-menu-section">
      <h3 className="menu-section-title">{title}</h3>
      <div className="menu-items-group">{children}</div>
    </div>
  );
}

function Row({ icon, title, description, right }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '14px', padding: '14px 16px' }}>
      <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)', flexShrink: 0 }}>
        {icon}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff', marginBottom: description ? '2px' : 0 }}>{title}</div>
        {description && <div style={{ fontSize: '12px', color: '#71717a', lineHeight: 1.4 }}>{description}</div>}
      </div>
      {right}
    </div>
  );
}

export default function AppSettings() {
  const navigate = useNavigate();
  const [settings, setSettings] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY });
        if (value) setSettings(prev => ({ ...prev, ...JSON.parse(value) }));
      } catch (e) {
        console.warn('Failed to load app settings', e);
      }
      setLoaded(true);
    })();
  }, []);

  const update = async (key, value) => {
    const next = { ...settings, [key]: value };
    setSettings(next);
    try {
      await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(next) });
    } catch (e) {
      console.warn('Failed to persist app settings', e);
    }
  };

  const handleReset = async () => {
    setSettings(DEFAULTS);
    try { await Preferences.remove({ key: PREFS_KEY }); } catch {}
    setConfirmReset(false);
  };

  if (!loaded) {
    return (
      <div className="screen" style={{ background: '#000', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#71717a' }}>
        Loading...
      </div>
    );
  }

  return (
    <div className="screen library-page animate-fade-slide" style={{ background: '#000', minHeight: '100vh' }}>
      <div style={{ padding: '60px 24px 20px', background: 'linear-gradient(to bottom, rgba(229, 9, 20, 0.08) 0%, transparent 100%)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '8px' }}>
          <button onClick={() => navigate(-1)} style={{ background: 'rgba(255,255,255,0.05)', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '12px', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
            <ArrowLeft size={20} />
          </button>
          <SettingsIcon size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>App Settings</h1>
        </div>
        <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, marginLeft: '56px' }}>Tune BINGO to your liking</p>
      </div>

      <div style={{ padding: '0 24px 80px' }}>
        <Section title="Playback">
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={<Play size={18} />}
              title="Default Video Quality"
              description="Used when starting a new stream"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={settings.videoQuality}
                onChange={(v) => update('videoQuality', v)}
                fullWidth
                options={[
                  { value: 'low', label: 'Low' },
                  { value: 'medium', label: 'Medium' },
                  { value: 'high', label: 'High' },
                  { value: 'auto', label: 'Auto' }
                ]}
              />
            </div>
          </div>
          <Row
            icon={<Play size={18} />}
            title="Autoplay Next Episode"
            description="Automatically play the next episode of a series"
            right={<Toggle checked={settings.autoplayNext} onChange={(v) => update('autoplayNext', v)} />}
          />
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={<Monitor size={18} />}
              title="Default Player"
              description="Choose how videos are played"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={settings.defaultPlayer}
                onChange={(v) => update('defaultPlayer', v)}
                fullWidth
                options={[
                  { value: 'internal', label: 'In-App' },
                  { value: 'external', label: 'External App' },
                  { value: 'ask', label: 'Ask Each Time' }
                ]}
              />
            </div>
          </div>
        </Section>

        <Section title="Network & Data">
          <Row
            icon={<Smartphone size={18} />}
            title="Downloads on Cellular"
            description="Allow downloads when not on Wi-Fi (may use data)"
            right={<Toggle checked={settings.cellularDownloads} onChange={(v) => update('cellularDownloads', v)} />}
          />
          <Row
            icon={<Globe size={18} />}
            title="Streaming on Cellular"
            description="Stream videos over mobile data"
            right={<Toggle checked={settings.cellularStreaming} onChange={(v) => update('cellularStreaming', v)} />}
          />
          <Row
            icon={<Volume2 size={18} />}
            title="Data Saver"
            description="Lower quality on cellular to reduce data usage"
            right={<Toggle checked={settings.dataSaver} onChange={(v) => update('dataSaver', v)} />}
          />
        </Section>

        <Section title="Appearance">
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={settings.theme === 'dark' ? <Moon size={18} /> : <Sun size={18} />}
              title="Theme"
              description="Choose how BINGO looks"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={settings.theme}
                onChange={(v) => update('theme', v)}
                fullWidth
                options={[
                  { value: 'dark', label: 'Dark' },
                  { value: 'light', label: 'Light' },
                  { value: 'system', label: 'System' }
                ]}
              />
            </div>
          </div>
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={<Languages size={18} />}
              title="Language"
              description="App interface language"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={settings.language}
                onChange={(v) => update('language', v)}
                fullWidth
                options={[
                  { value: 'en', label: 'English' },
                  { value: 'ar', label: 'العربية' }
                ]}
              />
            </div>
          </div>
          <Row
            icon={<Monitor size={18} />}
            title="Reduce Motion"
            description="Minimize animations throughout the app"
            right={<Toggle checked={settings.reduceMotion} onChange={(v) => update('reduceMotion', v)} />}
          />
        </Section>

        <Section title="Reset">
          <div style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444' }}>
                <RotateCcw size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }}>Reset to Defaults</div>
                <div style={{ fontSize: '12px', color: '#71717a' }}>Restore all app settings to their default values</div>
              </div>
            </div>
            {!confirmReset ? (
              <button
                onClick={() => setConfirmReset(true)}
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: '10px',
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#fca5a5',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer'
                }}
              >
                Reset Settings
              </button>
            ) : (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  onClick={handleReset}
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '10px',
                    background: 'rgba(239,68,68,0.2)',
                    border: '1px solid rgba(239,68,68,0.4)',
                    color: '#fff',
                    fontSize: '14px',
                    fontWeight: 700,
                    cursor: 'pointer'
                  }}
                >
                  Confirm Reset
                </button>
                <button
                  onClick={() => setConfirmReset(false)}
                  style={{
                    flex: 1,
                    padding: '12px',
                    borderRadius: '10px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '14px',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
