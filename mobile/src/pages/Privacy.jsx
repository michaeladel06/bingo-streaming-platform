import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, Lock, Eye, UserX, KeyRound, AlertTriangle, Trash2 } from 'lucide-react';
import { Preferences } from '@capacitor/preferences';
import { supabase } from '../supabaseClient';

const PREFS_KEY = 'bingo_privacy_prefs';

const DEFAULTS = {
  showOnlineStatus: true,
  showWatchActivity: true,
  allowFriendRequests: 'everyone',
  allowDirectMessages: 'everyone',
  showProfileInSearch: true,
  saveWatchHistory: true,
};

const TOGGLE = ['everyone', 'friends', 'nobody'];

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

function Segmented({ value, options, onChange }) {
  return (
    <div style={{ display: 'flex', background: 'rgba(255,255,255,0.05)', borderRadius: '10px', padding: '3px', border: '1px solid rgba(255,255,255,0.05)' }}>
      {options.map(opt => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            onClick={() => onChange(opt.value)}
            style={{
              flex: 1,
              padding: '6px 10px',
              background: active ? 'var(--accent)' : 'transparent',
              color: active ? '#fff' : '#a1a1aa',
              border: 'none',
              borderRadius: '8px',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s',
              textTransform: 'capitalize'
            }}
          >{opt.label}</button>
        );
      })}
    </div>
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

export default function Privacy() {
  const navigate = useNavigate();
  const [prefs, setPrefs] = useState(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState({ type: '', text: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { value } = await Preferences.get({ key: PREFS_KEY });
        if (value) setPrefs(prev => ({ ...prev, ...JSON.parse(value) }));
      } catch (e) {
        console.warn('Failed to load privacy prefs', e);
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
      console.warn('Failed to persist privacy prefs', e);
    }
  };

  const handleChangePassword = async () => {
    setPwdMsg({ type: '', text: '' });
    if (newPwd.length < 6) {
      setPwdMsg({ type: 'error', text: 'New password must be at least 6 characters' });
      return;
    }
    if (newPwd !== confirmPwd) {
      setPwdMsg({ type: 'error', text: 'Passwords do not match' });
      return;
    }
    setChangingPassword(true);
    try {
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: (await supabase.auth.getUser()).data.user?.email,
        password: currentPwd,
      });
      if (signInErr) {
        setPwdMsg({ type: 'error', text: 'Current password is incorrect' });
        setChangingPassword(false);
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: newPwd });
      if (error) {
        setPwdMsg({ type: 'error', text: error.message });
      } else {
        setPwdMsg({ type: 'success', text: 'Password updated successfully' });
        setCurrentPwd('');
        setNewPwd('');
        setConfirmPwd('');
      }
    } catch (e) {
      setPwdMsg({ type: 'error', text: e.message || 'Failed to update password' });
    }
    setChangingPassword(false);
  };

  const inputStyle = {
    width: '100%',
    background: 'rgba(255,255,255,0.05)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '10px',
    color: '#fff',
    padding: '12px 14px',
    fontSize: '14px',
    boxSizing: 'border-box'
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
          <Shield size={24} color="var(--accent)" />
          <h1 style={{ fontFamily: 'Outfit', fontSize: '32px', fontWeight: 800, color: '#fff' }}>Privacy & Security</h1>
        </div>
        <p style={{ color: '#71717a', fontSize: '14px', fontWeight: 500, marginLeft: '56px' }}>Control who can see you and your data</p>
      </div>

      <div style={{ padding: '0 24px 80px' }}>
        <Section title="Profile Visibility">
          <Row
            icon={<Eye size={18} />}
            title="Show Online Status"
            description="Let friends see when you're active"
            right={<Toggle checked={prefs.showOnlineStatus} onChange={(v) => update('showOnlineStatus', v)} />}
          />
          <Row
            icon={<Eye size={18} />}
            title="Show Watch Activity"
            description="Display what you're watching to friends"
            right={<Toggle checked={prefs.showWatchActivity} onChange={(v) => update('showWatchActivity', v)} />}
          />
          <Row
            icon={<Eye size={18} />}
            title="Discoverable in Search"
            description="Allow others to find your profile by friend code"
            right={<Toggle checked={prefs.showProfileInSearch} onChange={(v) => update('showProfileInSearch', v)} />}
          />
        </Section>

        <Section title="Who Can Reach You">
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={<UserX size={18} />}
              title="Friend Requests"
              description="Choose who can send you a request"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={prefs.allowFriendRequests}
                options={TOGGLE.map(v => ({ value: v, label: v }))}
                onChange={(v) => update('allowFriendRequests', v)}
              />
            </div>
          </div>
          <div style={{ padding: '14px 16px' }}>
            <Row
              icon={<UserX size={18} />}
              title="Direct Messages"
              description="Choose who can DM you"
              right={null}
            />
            <div style={{ marginTop: '12px' }}>
              <Segmented
                value={prefs.allowDirectMessages}
                options={TOGGLE.map(v => ({ value: v, label: v }))}
                onChange={(v) => update('allowDirectMessages', v)}
              />
            </div>
          </div>
        </Section>

        <Section title="Data">
          <Row
            icon={<Lock size={18} />}
            title="Save Watch History"
            description="Allow BINGO to track what you watch for resume and recommendations"
            right={<Toggle checked={prefs.saveWatchHistory} onChange={(v) => update('saveWatchHistory', v)} />}
          />
        </Section>

        <Section title="Security">
          <div style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '14px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
                <KeyRound size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }}>Change Password</div>
                <div style={{ fontSize: '12px', color: '#71717a' }}>Update the password for your account</div>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <input type="password" placeholder="Current password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)} style={inputStyle} />
              <input type="password" placeholder="New password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} style={inputStyle} />
              <input type="password" placeholder="Confirm new password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} style={inputStyle} />
              {pwdMsg.text && (
                <div style={{ fontSize: '12px', color: pwdMsg.type === 'error' ? '#fca5a5' : '#86efac', padding: '6px 0' }}>
                  {pwdMsg.text}
                </div>
              )}
              <button
                onClick={handleChangePassword}
                disabled={changingPassword || !currentPwd || !newPwd || !confirmPwd}
                style={{
                  padding: '12px',
                  borderRadius: '10px',
                  background: 'var(--accent)',
                  color: '#fff',
                  border: 'none',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  opacity: (changingPassword || !currentPwd || !newPwd || !confirmPwd) ? 0.5 : 1
                }}
              >
                {changingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </div>
        </Section>

        <Section title="Danger Zone">
          <div style={{ padding: '14px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '12px' }}>
              <div style={{ width: '36px', height: '36px', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ef4444' }}>
                <AlertTriangle size={18} />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '14px', fontWeight: 600, color: '#fff' }}>Delete Account</div>
                <div style={{ fontSize: '12px', color: '#71717a' }}>Permanently delete your account and all data</div>
              </div>
            </div>
            {!confirmDelete ? (
              <button
                onClick={() => setConfirmDelete(true)}
                style={{
                  width: '100%',
                  padding: '12px',
                  borderRadius: '10px',
                  background: 'rgba(239,68,68,0.1)',
                  border: '1px solid rgba(239,68,68,0.3)',
                  color: '#fca5a5',
                  fontSize: '14px',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}
              >
                <Trash2 size={16} /> Delete my account
              </button>
            ) : (
              <div style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', borderRadius: '12px', padding: '12px' }}>
                <p style={{ fontSize: '12px', color: '#fca5a5', margin: '0 0 10px', lineHeight: 1.5 }}>
                  This will permanently delete your account. To continue, please contact support at <strong>support@bingo.app</strong>.
                </p>
                <button
                  onClick={() => setConfirmDelete(false)}
                  style={{
                    width: '100%',
                    padding: '10px',
                    borderRadius: '8px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#fff',
                    fontSize: '13px',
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
