import React, { useEffect, useState, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate, Link } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { Capacitor } from '@capacitor/core';
import Lottie from 'lottie-react';
import { App as CapacitorApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';
import { AlertCircle, Download } from 'lucide-react';
import { StatusBar, Style } from '@capacitor/status-bar';

const isElectron = navigator.userAgent.toLowerCase().includes('electron');

// Pages
import Home from './pages/Home';
import SearchPage from './pages/SearchPage';
import Detail from './pages/Detail';
import Player from './pages/Player';
import Profile from './pages/Profile';
import Auth from './pages/Auth';
import FriendsPage from './pages/FriendsPage';
import ChatPage from './pages/ChatPage';
import LibraryPage from './pages/LibraryPage';
import Onboarding from './pages/Onboarding';
import { useAppStore } from './store/appStore';
import AdminDashboard from './pages/AdminDashboard';
import { decryptMessage } from './utils/encryption';

// Components
import BottomNav from './components/BottomNav';
import TitleBar from './components/TitleBar';

import './desktop.css';

const MovieLoader = ({ size = 60 }) => {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
      <div className="premium-loader"></div>
      <div className="premium-loader-text">BINGO</div>
    </div>
  );
};

function App() {
  const navigate = useNavigate();
  const location = useLocation();

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [bannedPopup, setBannedPopup] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [latestVersion, setLatestVersion] = useState(null);
  const { showOnboarding, setShowOnboarding, appUpdateRequired, setAppUpdateRequired } = useAppStore();
  const channelRef = useRef(null);
  const profileChannelRef = useRef(null);
  const currentUserIdRef = useRef(null);
  const maintenanceChannelRef = useRef(null);
  const scrollContainerRef = useRef(null);

  // ── PC Status Bar Management ──────────────────────────────────────────────────
  // Removed Capacitor StatusBar logic for PC version
  // ──────────────────────────────────────────────────────────────────────────
  // ──────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    // 1. App initialization & logic
    const initApp = async () => {
      try {
        try {
          const { value } = await Preferences.get({ key: 'hasSeenOnboarding' });
          const seen = value === 'true';

          if (!seen) {
            setShowOnboarding(true);
            if (location.pathname !== '/onboarding') {
              navigate('/onboarding', { replace: true });
              setLoading(false);
              return;
            }
          }
        } catch (prefError) {
          console.warn("Preferences not available", prefError);
        }

        // 2. Maintenance & Update Check
        const currentVersion = "1.0.0"; // Current App Version

        const [configRes, updatesRes] = await Promise.all([
          supabase.from('system_config').select('value').eq('key', 'maintenance_mode').single(),
          supabase.from('app_updates').select('*').eq('status', 'Live').order('release_date', { ascending: false }).limit(1).single(),
          logDevice(currentVersion) // Log device for analytics
        ]);

        // Maintenance Check
        if (configRes.data?.value === true) {
          setMaintenanceMode(true);
          setLoading(false);
          return;
        }

        // Update Check
        const latest = updatesRes.data;
        if (latest && latest.version !== currentVersion && latest.is_forced) {
          setLatestVersion(latest);
          setAppUpdateRequired(true);
          setLoading(false);
          return;
        }

        // 3. Initial Session Check
        const { data: { session } } = await supabase.auth.getSession();
        setSession(session);
        if (session?.user) setupApp(session.user);
      } catch (error) {
        console.error("Critical app init error:", error);
      } finally {
        setLoading(false);
      }
    };

    const logDevice = async (version, isActive = true) => {
      try {
        let { value: deviceId } = await Preferences.get({ key: 'BINGO_device_id' });
        if (!deviceId) {
          deviceId = crypto.randomUUID();
          await Preferences.set({ key: 'BINGO_device_id', value: deviceId });
        }

        // Use a beacon for synchronous updates on exit if supported, otherwise standard fetch
        if (!isActive && navigator.sendBeacon) {
          const url = `${supabase.supabaseUrl}/rest/v1/active_devices?on_conflict=device_id`;
          const headers = new Headers({
            'apikey': supabase.supabaseKey,
            'Authorization': `Bearer ${supabase.supabaseKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'resolution=merge-duplicates'
          });
          // Beacon payload is tricky with headers, fallback to fetch with keepalive
          fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              device_id: deviceId,
              last_seen: new Date(),
              platform: Capacitor.getPlatform(),
              app_version: version,
              is_active: false
            }),
            keepalive: true
          }).catch(() => { });
        } else {
          await supabase.from('active_devices').upsert({
            device_id: deviceId,
            last_seen: new Date(),
            platform: Capacitor.getPlatform(),
            app_version: version,
            is_active: isActive
          });
        }
      } catch (e) {
        console.warn('Device logging failed', e);
      }
    };

    // Track App State (Online/Offline)
    const stateListener = CapacitorApp.addListener('appStateChange', async ({ isActive }) => {
      const { value: version } = await Preferences.get({ key: 'app_version_cache' });
      logDevice(version || '1.0.0', isActive);
    });

    // Heartbeat: Ping every 1 minute while active to handle force quits
    const heartbeatInterval = setInterval(async () => {
      const { value: version } = await Preferences.get({ key: 'app_version_cache' });
      logDevice(version || '1.0.0', true);
    }, 60000);

    // Attempt to catch web/browser closes
    const handleUnload = async () => {
      const { value: version } = await Preferences.get({ key: 'app_version_cache' });
      logDevice(version || '1.0.0', false);
    };
    window.addEventListener('beforeunload', handleUnload);
    window.addEventListener('pagehide', handleUnload);

    initApp();

    // Maintenance Mode Realtime Listener (Global)
    const setupMaintenanceListener = () => {
      if (maintenanceChannelRef.current) return;

      maintenanceChannelRef.current = supabase.channel('system-maintenance-global')
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'system_config',
          filter: 'key=eq.maintenance_mode'
        }, (payload) => {
          if (payload.new && payload.new.value === true) {
            setMaintenanceMode(true);
          } else {
            setMaintenanceMode(false);
          }
        })
        .subscribe();
    };

    setupMaintenanceListener();
    setupDeepLinks();

    // Listen for Auth Changes
    const { data: { subscription: authSubscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session?.user) {
        setupApp(session.user);
      } else {
        cleanupApp();
      }
      setLoading(false);
    });

    return () => {
      clearInterval(heartbeatInterval);
      window.removeEventListener('beforeunload', handleUnload);
      window.removeEventListener('pagehide', handleUnload);
      stateListener.then(h => h.remove());
      authSubscription.unsubscribe();
      if (maintenanceChannelRef.current) {
        supabase.removeChannel(maintenanceChannelRef.current);
        maintenanceChannelRef.current = null;
      }
      cleanupApp();
    };
  }, []);

  useEffect(() => {
    const handleScroll = (e) => {
      const el = e.target;
      // Only care about vertical scrolling on elements that are actually scrollable
      if (el.scrollHeight > el.clientHeight) {
        if (el.scrollTop > 50) {
          document.body.classList.add('scrolled');
        } else {
          document.body.classList.remove('scrolled');
        }
      }
    };

    // Use capture phase (true) to catch scroll events from any nested element
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('scroll', handleScroll, true);
      document.body.classList.remove('scrolled');
    };
  }, [location.pathname]);

  const setupApp = async (user) => {
    if (user.id === currentUserIdRef.current) return;

    // Check if banned
    const { data: profile } = await supabase.from('profiles').select('is_banned').eq('id', user.id).single();
    if (profile?.is_banned) {
      await supabase.auth.signOut();
      setBannedPopup(true);
      navigate('/auth');
      return;
    }

    currentUserIdRef.current = user.id;

    // 1. Setup Push Notifications (FCM)
    if (Capacitor.isNativePlatform()) {
      setupPushNotifications(user);
    }

    // 2. Setup Realtime Listener (as fallback/backup)
    setupRealtime(user);
  };

  const cleanupApp = () => {
    if (channelRef.current) {
      supabase.removeChannel(channelRef.current);
      channelRef.current = null;
    }
    if (profileChannelRef.current) {
      supabase.removeChannel(profileChannelRef.current);
      profileChannelRef.current = null;
    }
    currentUserIdRef.current = null;
  };

  const setupPushNotifications = async (user) => {
    try {
      let permStatus = await PushNotifications.checkPermissions();
      if (permStatus.receive === 'prompt') {
        permStatus = await PushNotifications.requestPermissions();
      }

      if (permStatus.receive !== 'granted') return;

      await PushNotifications.register();

      // Create a channel for local notifications (needed for Android)
      await LocalNotifications.createChannel({
        id: 'messages',
        name: 'New Messages',
        description: 'Notifications for new chat messages',
        importance: 5,
        visibility: 1,
        sound: 'beep.wav',
        vibration: true
      });

      // Get FCM Token and save to profile
      PushNotifications.addListener('registration', async (token) => {
        console.log('Registration success, token:', token.value);
        await supabase
          .from('profiles')
          .update({ fcm_token: token.value })
          .eq('id', user.id);
      });

      // Handle notification received while app is OPEN
      PushNotifications.addListener('pushNotificationReceived', (notification) => {
        console.log('Push received in foreground:', notification);
        // Only show local notification if it doesn't have a system UI block already
        // In most cases, foreground notifications should be handled by in-app UI
      });

      // Handle notification action (tapping it)
      PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
        const data = action.notification.data;
        if (data?.sender_id) {
          navigate(`/chat/${data.sender_id}`);
        }
      });

    } catch (err) {
      console.error('Push setup error:', err);
    }
  };

  const getSenderName = async (senderId) => {
    const { data: profiles } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', senderId);

    const profile = profiles && profiles.length > 0 ? profiles[0] : null;
    if (!profile) return 'A Friend';

    const fullName = `${profile.first_name || ''} ${profile.last_name || ''}`.trim();
    return fullName || profile.username || `User #${profile.friend_code}` || 'A Friend';
  };

  const formatMessageSnippet = (text) => {
    if (!text) return 'Sent a message';
    const upperText = text.toUpperCase();
    if (upperText.startsWith('BINGO_SHARE:') || upperText.startsWith('BINGO_SHARE:') || upperText.startsWith('BINGGO_SHARE:')) {
      try {
        const jsonStart = text.indexOf('{');
        if (jsonStart !== -1) {
          const jsonData = JSON.parse(text.substring(jsonStart));
          return `Shared ${jsonData.title || jsonData.name || 'a movie/series'} with you`;
        }
      } catch (e) { }
      return 'Shared a movie/series with you';
    }
    return text;
  };

  const setupRealtime = (user) => {
    if (channelRef.current) supabase.removeChannel(channelRef.current);

    channelRef.current = supabase.channel(`user-notifications-${user.id}`)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `receiver_id=eq.${user.id}`
      }, async (payload) => {
        // Handle message notification
        if (!location.pathname.startsWith(`/chat/${payload.new.sender_id}`)) {
          const senderDisplayName = await getSenderName(payload.new.sender_id);
          const decryptedContent = await decryptMessage(payload.new.content, user.id, payload.new.sender_id);
          const messageSnippet = formatMessageSnippet(decryptedContent);

          LocalNotifications.schedule({
            notifications: [{
              title: senderDisplayName,
              body: messageSnippet,
              id: Math.floor(Math.random() * 1000000),
              channelId: 'messages',
              smallIcon: 'ic_stat_notify',
              largeIcon: 'ic_stat_notify',
              iconColor: '#e50914',
              extra: { sender_id: payload.new.sender_id }
            }]
          });
        }
      })
      .subscribe();

    if (profileChannelRef.current) supabase.removeChannel(profileChannelRef.current);

    profileChannelRef.current = supabase.channel(`user-profile-${user.id}`)
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'profiles',
        filter: `id=eq.${user.id}`
      }, async (payload) => {
        if (payload.new.is_banned) {
          await supabase.auth.signOut();
          cleanupApp();
          setBannedPopup(true);
          navigate('/auth');
        }
      })
      .subscribe();

  };

  const setupDeepLinks = async () => {
    CapacitorApp.addListener('appUrlOpen', async (data) => {
      await Browser.close().catch(() => { });
      const url = new URL(data.url);
      const hash = url.hash || url.search;

      // Handle OAuth Login Redirect
      if (hash && hash.includes('access_token')) {
        const params = new URLSearchParams(hash.replace(/^#/, ''));
        const accessToken = params.get('access_token');
        const refreshToken = params.get('refresh_token');

        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
          navigate('/', { replace: true });
          return; // Stop execution if auth
        }
      }

      // Handle normal app deep links (e.g., sharing a movie/series link)
      let pathToNavigate = url.pathname;

      // If the deep link was triggered via custom scheme (com.binggoo.app://detail/...)
      // the URL parser treats 'detail' as the host and '/...' as the pathname.
      // Support both legacy and new schemes for maximum compatibility
      if ((url.protocol === 'binggoo:' || url.protocol === 'com.binggoo.app:' || url.protocol === 'com.BINGO.app:') && url.host) {
        pathToNavigate = '/' + url.host + url.pathname;
      }

      if (pathToNavigate && pathToNavigate !== '/' && pathToNavigate !== '') {
        setTimeout(() => {
          navigate(pathToNavigate + url.search);
        }, 100);
      }
    });
  };

  if (loading) {
    return (
      <div style={{ background: '#000', height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <MovieLoader />
      </div>
    );
  }

  // Blocking App Update Popup
  if (appUpdateRequired) {
    return (
      <div className="modal-overlay" style={{ position: 'fixed', zIndex: 100000, inset: 0, backgroundColor: '#000' }}>
        <div className="modal-content" style={{ maxWidth: '320px', textAlign: 'center', alignItems: 'center' }}>
          <div style={{ width: '60px', height: '60px', borderRadius: '30px', background: 'rgba(229, 9, 20, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px' }}>
            <Download size={32} color="#e50914" />
          </div>
          <h3 className="modal-title" style={{ fontSize: '22px', marginBottom: '10px' }}>Update Required</h3>
          <p style={{ color: '#a1a1aa', fontSize: '14px', lineHeight: '1.6', margin: '0 0 10px' }}>
            A newer version ({latestVersion?.version || 'New'}) of BINGO is available. Please update to continue watching.
          </p>
          {latestVersion?.changelog && (
            <div style={{ background: 'rgba(255,255,255,0.05)', borderRadius: '12px', padding: '12px', marginBottom: '24px', textAlign: 'left', width: '100%' }}>
              <p style={{ color: '#71717a', fontSize: '10px', fontWeight: 'bold', textTransform: 'uppercase', marginBottom: '4px' }}>What's New</p>
              <p style={{ color: '#d4d4d8', fontSize: '12px', lineHeight: '1.4' }}>{latestVersion.changelog}</p>
            </div>
          )}
          <button
            className="onboarding-next-btn"
            onClick={() => {
              if (latestVersion?.download_url) {
                Browser.open({ url: latestVersion.download_url });
              } else {
                alert('Download link not available. Please check back later.');
              }
            }}
            style={{ width: '100%' }}
          >
            Update Now ({latestVersion?.file_size || ''})
          </button>
        </div>
      </div>
    );
  }

  // Maintenance Mode Popup
  if (maintenanceMode) {
    return (
      <div className="modal-overlay" style={{ position: 'fixed', zIndex: 100000, inset: 0, backgroundColor: '#000' }}>
        <div className="modal-content" style={{ maxWidth: '320px', textAlign: 'center', alignItems: 'center' }}>
          <div style={{ width: '60px', height: '60px', borderRadius: '30px', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px' }}>
            <AlertCircle size={32} color="#ef4444" />
          </div>
          <h3 className="modal-title" style={{ fontSize: '22px', marginBottom: '10px' }}>System Maintenance</h3>
          <p style={{ color: '#a1a1aa', fontSize: '14px', lineHeight: '1.6', margin: '0 0 24px' }}>
            BINGO is currently undergoing emergency maintenance to improve your experience. We'll be back online shortly!
          </p>
          <button
            className="btn-add-friend"
            onClick={() => window.location.reload()}
            style={{ width: '100%' }}
          >
            Check Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      {!location.pathname.startsWith('/player') && <TitleBar />}
      {location.pathname !== '/onboarding' && location.pathname !== '/auth' && <BottomNav />}
      <main
        className="main-content"
        ref={scrollContainerRef}
      >
        <Routes>
          <Route path="/" element={
            showOnboarding ? <Navigate to="/onboarding" replace /> :
              (session ? <Home /> : <Navigate to="/auth" replace />)
          } />
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/auth" element={<Auth />} />

          {/* Protected Routes */}
          <Route path="/search" element={session ? <SearchPage /> : <Navigate to="/auth" replace />} />
          <Route path="/detail/:id" element={session ? <Detail /> : <Navigate to="/auth" replace />} />
          <Route path="/player/:id" element={session ? <Player /> : <Navigate to="/auth" replace />} />
          <Route path="/profile" element={session ? <Profile /> : <Navigate to="/auth" replace />} />
          <Route path="/friends" element={session ? <FriendsPage /> : <Navigate to="/auth" replace />} />
          <Route path="/chat/:friendId" element={session ? <ChatPage /> : <Navigate to="/auth" replace />} />
          <Route path="/library" element={session ? <LibraryPage /> : <Navigate to="/auth" replace />} />
          <Route path="/admin" element={session ? <AdminDashboard /> : <Navigate to="/auth" replace />} />
          {!location.pathname.startsWith('/admin') && (
            <Route path="*" element={<Navigate to="/" replace />} />
          )}
        </Routes>
      </main>

      {/* Banned Popup */}
      {bannedPopup && (
        <div className="modal-overlay" style={{ position: 'fixed', zIndex: 100000, inset: 0 }}>
          <div className="modal-content" style={{ maxWidth: '320px', textAlign: 'center', alignItems: 'center' }}>
            <div style={{ width: '60px', height: '60px', borderRadius: '30px', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '10px' }}>
              <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10"></circle>
                <line x1="4.93" y1="4.93" x2="19.07" y2="19.07"></line>
              </svg>
            </div>
            <h3 className="modal-title" style={{ fontSize: '22px', marginBottom: '5px' }}>Account Banned</h3>
            <p style={{ color: '#a1a1aa', fontSize: '14px', lineHeight: '1.5', margin: '0 0 20px' }}>
              Your account has been suspended due to violations of our terms of service. You can no longer access BINGO.
            </p>
            <button
              className="btn-add-friend"
              onClick={() => { setBannedPopup(false); navigate('/auth'); }}
              style={{ width: '100%' }}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
