import React, { useEffect, useState, useRef } from 'react';
import { Routes, Route, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { supabase } from './supabaseClient';
import { Capacitor } from '@capacitor/core';
import Lottie from 'lottie-react';
import { App as CapacitorApp } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Browser } from '@capacitor/browser';
import { AlertCircle, Download, X } from 'lucide-react';
import { StatusBar, Style } from '@capacitor/status-bar';
import { ScreenOrientation } from '@capacitor/screen-orientation';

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
import DownloadsPage from './pages/DownloadsPage';
import OfflinePlayer from './pages/OfflinePlayer';
import Onboarding from './pages/Onboarding';
import WatchHistory from './pages/WatchHistory';
import NotificationsSettings from './pages/NotificationsSettings';
import Privacy from './pages/Privacy';
import AppSettings from './pages/AppSettings';
import Help from './pages/Help';
import { useAppStore } from './store/appStore';
import AdminDashboard from './pages/AdminDashboard';
import { decryptMessage } from './utils/encryption';

// Components
import BottomNav from './components/BottomNav';


class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, info) {
    console.error('[ErrorBoundary] Caught error:', error, info);
  }
  handleReset = () => {
    this.setState({ hasError: false, error: null });
    try { window.location.href = '/'; } catch {}
  };
  render() {
    if (this.state.hasError) {
      return (
        <div style={{ background: '#000', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '24px', color: '#fff', textAlign: 'center' }}>
          <div style={{ width: '64px', height: '64px', borderRadius: '32px', background: 'rgba(239, 68, 68, 0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', marginBottom: '16px' }}>
            <AlertCircle size={32} color="#ef4444" />
          </div>
          <h2 style={{ fontFamily: 'Outfit', fontSize: '22px', fontWeight: 800, margin: '0 0 8px' }}>Something went wrong</h2>
          <p style={{ color: '#a1a1aa', fontSize: '14px', lineHeight: 1.5, margin: '0 0 24px', maxWidth: '320px' }}>
            We hit an unexpected error rendering this page. Try again or head back home.
          </p>
          <button
            onClick={this.handleReset}
            style={{ padding: '12px 24px', borderRadius: '12px', background: 'var(--accent)', color: '#fff', border: 'none', fontSize: '14px', fontWeight: 700, cursor: 'pointer' }}
          >
            Go to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}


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
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [slowConnection, setSlowConnection] = useState(false);
  const [slowPromptDismissed, setSlowPromptDismissed] = useState(false);
  const { showOnboarding, setShowOnboarding, appUpdateRequired, setAppUpdateRequired } = useAppStore();
  const channelRef = useRef(null);
  const profileChannelRef = useRef(null);
  const currentUserIdRef = useRef(null);
  const maintenanceChannelRef = useRef(null);

  // ── Lock Screen Orientation to Portrait on App Mount ───────────────────────
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      try {
        ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => {});
      } catch (e) {
        console.warn('Orientation lock portrait failed on startup', e);
      }
    }
  }, []);

  // ── Status Bar Management ──────────────────────────────────────────────────
  // Normal pages: status bar visible (black bg, white icons), content pushed below it.
  // Player page:  status bar hidden, overlay restored for immersive fullscreen.
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    const isPlayer = location.pathname.startsWith('/player') || location.pathname.startsWith('/offline-player');
    if (isPlayer) {
      // Let webview go full screen behind hidden status bar
      StatusBar.setOverlaysWebView({ overlay: true }).catch(() => { });
      StatusBar.hide().catch(() => { });
    } else {
      // Push web content below the status bar
      StatusBar.setOverlaysWebView({ overlay: false }).catch(() => { });
      StatusBar.show().catch(() => { });
      StatusBar.setBackgroundColor({ color: '#000000' }).catch(() => { });
      StatusBar.setStyle({ style: Style.Dark }).catch(() => { });
    }
  }, [location.pathname]);
  // ──────────────────────────────────────────────────────────────────────────

  // ── Offline Detection ──────────────────────────────────────────────────────
  useEffect(() => {
    const handleOffline = () => {
      setIsOffline(true);
      // If going offline mid-session, navigate to downloads
      if (location.pathname !== '/downloads' && location.pathname !== '/offline-player') {
        navigate('/downloads', { replace: false });
      }
    };
    const handleOnline = () => setIsOffline(false);

    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [location.pathname]);
  // ──────────────────────────────────────────────────────────────────────────

  // ── Slow Connection Detection ──────────────────────────────────────────────
  // Watches the Network Information API and runs a periodic latency ping.
  // When the network is detected as slow (effective type 'slow-2g'/'2g',
  // downlink below 1 Mbps, or measured latency above 3s) we surface a
  // banner offering the user a quick way to switch to offline downloads.
  useEffect(() => {
    let isMounted = true
    const SLOW_LATENCY_MS = 3000
    const SLOW_DOWNLINK_MBPS = 1.0
    const SLOW_EFFECTIVE_TYPES = new Set(['slow-2g', '2g'])

    const getConnection = () => (
      navigator.connection || navigator.mozConnection || navigator.webkitConnection || null
    )

    const readConnectionInfo = () => {
      const conn = getConnection()
      if (!conn) return false
      const effectiveType = conn.effectiveType
      const downlink = typeof conn.downlink === 'number' ? conn.downlink : null
      const saveData = !!conn.saveData
      if (saveData) return true
      if (effectiveType && SLOW_EFFECTIVE_TYPES.has(effectiveType)) return true
      if (downlink !== null && downlink < SLOW_DOWNLINK_MBPS) return true
      return false
    }

    const measureLatency = async () => {
      if (!isMounted) return
      if (!navigator.onLine) {
        setSlowConnection(false)
        return
      }
      if (readConnectionInfo()) {
        setSlowConnection(true)
        return
      }
      try {
        const ctrl = new AbortController()
        const timeoutId = setTimeout(() => ctrl.abort(), 6000)
        const start = Date.now()
        // Use a tiny, cache-busted request to the app's own Supabase project.
        // The endpoint may 4xx, but timing the round-trip is what we care about.
        await fetch(`${supabase.supabaseUrl}/?_sb_ping=${Date.now()}`, {
          method: 'HEAD',
          cache: 'no-store',
          signal: ctrl.signal
        }).catch(() => null)
        clearTimeout(timeoutId)
        const latency = Date.now() - start
        if (isMounted) {
          setSlowConnection(latency > SLOW_LATENCY_MS)
        }
      } catch {
        // Network error → treat as slow so we can offer downloads.
        if (isMounted) setSlowConnection(true)
      }
    }

    // Initial check + periodic polling (every 30s).
    measureLatency()
    const interval = setInterval(measureLatency, 30000)

    // React to network type changes (e.g. user toggles wifi/mobile data).
    const conn = getConnection()
    const handleConnChange = () => {
      // Allow the banner to show again if the connection type actually changes.
      setSlowPromptDismissed(false)
      measureLatency()
    }
    if (conn && typeof conn.addEventListener === 'function') {
      conn.addEventListener('change', handleConnChange)
    }

    return () => {
      isMounted = false
      clearInterval(interval)
      if (conn && typeof conn.removeEventListener === 'function') {
        conn.removeEventListener('change', handleConnChange)
      }
    }
  }, [])
  // ──────────────────────────────────────────────────────────────────────────

  useEffect(() => {
    // 1. App initialization & logic
    const initApp = async () => {
      // If offline on startup, skip all network calls and go to downloads
      if (!navigator.onLine) {
        setIsOffline(true);
        setLoading(false);
        // Try to restore session from cache for route protection
        const { data: { session: cachedSession } } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
        setSession(cachedSession);
        navigate('/downloads', { replace: true });
        return;
      }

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
        const currentVersion = "2.0.0"; // Current App Version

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

        // 4. Sync with native background download service
        const { useDownloadStore } = await import('./store/downloadStore')
        await useDownloadStore.getState().syncWithBackgroundService()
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

    // Handle Deep Links
    setupDeepLinks();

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

      // Create channel for push notifications as well (needed for Android FCM background)
      await PushNotifications.createChannel({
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
        const senderId = data?.sender_id || data?.senderId;
        if (senderId) {
          navigate(`/chat/${senderId}`);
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
      <ErrorBoundary>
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
        <Route path="/downloads" element={session || isOffline ? <DownloadsPage /> : <Navigate to="/auth" replace />} />
        <Route path="/offline-player" element={session || isOffline ? <OfflinePlayer /> : <Navigate to="/auth" replace />} />
        <Route path="/admin" element={session ? <AdminDashboard /> : <Navigate to="/auth" replace />} />
        <Route path="/watch-history" element={session ? <WatchHistory /> : <Navigate to="/auth" replace />} />
        <Route path="/notifications-settings" element={session ? <NotificationsSettings /> : <Navigate to="/auth" replace />} />
        <Route path="/privacy" element={session ? <Privacy /> : <Navigate to="/auth" replace />} />
        <Route path="/app-settings" element={session ? <AppSettings /> : <Navigate to="/auth" replace />} />
        <Route path="/help" element={session ? <Help /> : <Navigate to="/auth" replace />} />
        {/* Standalone Admin Panel is also served via Netlify redirect at /admin/ if accessed directly */}
        {!location.pathname.startsWith('/admin') && (
          <Route path="*" element={<Navigate to="/" replace />} />
        )}
      </Routes>
      {!showOnboarding &&
        !location.pathname.startsWith('/detail') &&
        !location.pathname.startsWith('/chat') &&
        !location.pathname.startsWith('/friends') &&
        !location.pathname.startsWith('/player') &&
        !location.pathname.startsWith('/offline-player') &&
        !location.pathname.startsWith('/downloads') &&
        !location.pathname.startsWith('/admin') &&
        !location.pathname.startsWith('/auth') && (
          <BottomNav />
        )}

      {/* Offline Banner */}
      {isOffline && !location.pathname.startsWith('/offline-player') && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 99999,
          background: 'linear-gradient(135deg, #1a1a1a, #2d1a1a)',
          borderBottom: '1px solid rgba(239,68,68,0.3)',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          backdropFilter: 'blur(10px)'
        }}>
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: '#ef4444',
            flexShrink: 0,
            animation: 'pulse 2s infinite'
          }} />
          <div style={{ flex: 1 }}>
            <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: '#fca5a5' }}>No Internet Connection</p>
            <p style={{ margin: 0, fontSize: '11px', color: '#71717a' }}>You can still watch your downloaded content</p>
          </div>
          {location.pathname !== '/downloads' && (
            <button
              onClick={() => navigate('/downloads')}
              style={{
                background: 'rgba(239,68,68,0.15)',
                border: '1px solid rgba(239,68,68,0.4)',
                borderRadius: '8px',
                color: '#fca5a5',
                padding: '4px 10px',
                fontSize: '11px',
                fontWeight: 600,
                cursor: 'pointer',
                flexShrink: 0
              }}
            >My Downloads</button>
          )}
        </div>
      )}

      {/* Slow Connection Banner — only when actually online but sluggish */}
      {!isOffline && slowConnection && !slowPromptDismissed &&
        !location.pathname.startsWith('/downloads') &&
        !location.pathname.startsWith('/offline-player') && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 99998,
          background: 'linear-gradient(135deg, #1a1a1a, #2d2410)',
          borderBottom: '1px solid rgba(245,158,11,0.35)',
          padding: '8px 16px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          backdropFilter: 'blur(10px)'
        }}>
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            background: '#f59e0b',
            flexShrink: 0,
            animation: 'pulse 2s infinite'
          }} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: '#fcd34d' }}>Slow Connection Detected</p>
            <p style={{ margin: 0, fontSize: '11px', color: '#a1a1aa' }}>Streaming may stall. Watch your downloads instead.</p>
          </div>
          <button
            onClick={() => navigate('/downloads')}
            style={{
              background: 'rgba(245,158,11,0.15)',
              border: '1px solid rgba(245,158,11,0.4)',
              borderRadius: '8px',
              color: '#fcd34d',
              padding: '4px 10px',
              fontSize: '11px',
              fontWeight: 600,
              cursor: 'pointer',
              flexShrink: 0
            }}
          >My Downloads</button>
          <button
            onClick={() => setSlowPromptDismissed(true)}
            aria-label="Dismiss"
            style={{
              background: 'transparent',
              border: 'none',
              color: '#a1a1aa',
              cursor: 'pointer',
              padding: 4,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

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
      </ErrorBoundary>
    </div>
  );
}

export default App;
