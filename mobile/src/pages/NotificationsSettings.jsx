import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Bell, MessageCircle, Download, Sparkles, UserPlus, Info } from 'lucide-react';
import { Preferences } from '@capacitor/preferences';

const PREFS_KEY = 'bingo_notification_prefs';

const DEFAULTS = {
  pushMessages: true,
  pushFriendRequests: true,
  pushDownloads: true,
  pushRecommendations: false,
  pushUpdates: true,
  inAppSounds: true,
  inAppVibration: true,
  quietHoursEnabled: false,
  quietHoursStart: '22:00',
  quietHoursEnd: '07:00',
};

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

export default function NotificationsSettings() {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY });
        if (value) setPrefs(prev => ({ ...prev, ...JSON.parse(value) }));
      } catch (e) {
        console.warn('Failed to load notification prefs', e);
      }
      setLoaded(true);
    })();
  }, []);

  const update = async (key, value) => {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    try {
      await Preferences.set({ key: PREFS_KEY, value: JSON.stringify(next) });
    } catch (e) {
      console.warn('Failed to persist notification prefs', e);
    }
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
          <Bell size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Notifications</h1>
        </div>
        <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, marginLeft: '56px' }}>Control what you hear from us</p>
      </div>

      <div style={{ padding: '0 24px 80px' }}>
        <Section title="Push Notifications">
          <Row
            icon={<MessageCircle size={18} />}
            title="New Messages"
            description="Alerts when friends send you a chat or share a title"
            right={<Toggle checked={prefs.pushMessages} onChange={(v) => update('pushMessages', v)} />}
          />
          <Row
            icon={<UserPlus size={18} />}
            title="Friend Requests"
            description="When someone adds you on BINGO"
            right={<Toggle checked={prefs.pushFriendRequests} onChange={(v) => update('pushFriendRequests', v)} />}
          />
          <Row
            icon={<Download size={18} />}
            title="Downloads"
            description="Progress and completion alerts for offline downloads"
            right={<Toggle checked={prefs.pushDownloads} onChange={(v) => update('pushDownloads', v)} />}
          />
          <Row
            icon={<Sparkles size={18} />}
            title="Recommendations"
            description="Personalized picks based on what you watch"
            right={<Toggle checked={prefs.pushRecommendations} onChange={(v) => update('pushRecommendations', v)} />}
          />
          <Row
            icon={<Info size={18} />}
            title="App Updates"
            description="Important announcements and new features"
            right={<Toggle checked={prefs.pushUpdates} onChange={(v) => update('pushUpdates', v)} />}
          />
        </Section>

        <Section title="In-App Experience">
          <Row
            icon={<Bell size={18} />}
            title="Notification Sounds"
            description="Play a sound when alerts appear"
            right={<Toggle checked={prefs.inAppSounds} onChange={(v) => update('inAppSounds', v)} />}
          />
          <Row
            icon={<Bell size={18} />}
            title="Vibration"
            description="Haptic feedback on new alerts"
            right={<Toggle checked={prefs.inAppVibration} onChange={(v) => update('inAppVibration', v)} />}
          />
        </Section>

        <Section title="Quiet Hours">
          <Row
            icon={<Bell size={18} />}
            title="Enable Quiet Hours"
            description="Mute push notifications during a daily window"
            right={<Toggle checked={prefs.quietHoursEnabled} onChange={(v) => update('quietHoursEnabled', v)} />}
          />
          {prefs.quietHoursEnabled && (
            <div style={{ padding: '8px 16px 16px', display: 'flex', gap: '12px' }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#71717a', marginBottom: '6px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>From</div>
                <input
                  type="time"
                  value={prefs.quietHoursStart}
                  onChange={(e) => update('quietHoursStart', e.target.value)}
                  style={{
                    width: '100%',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    color: '#fff',
                    padding: '10px 12px',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                    colorScheme: 'dark'
                  }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '11px', color: '#71717a', marginBottom: '6px', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>To</div>
                <input
                  type="time"
                  value={prefs.quietHoursEnd}
                  onChange={(e) => update('quietHoursEnd', e.target.value)}
                  style={{
                    width: '100%',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    color: '#fff',
                    padding: '10px 12px',
                    fontSize: '14px',
                    boxSizing: 'border-box',
                    colorScheme: 'dark'
                  }}
                />
              </div>
            </div>
          )}
        </Section>
      </div>
    </div>
  );
}
