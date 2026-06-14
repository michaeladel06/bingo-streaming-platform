const { app, BrowserWindow, session, ipcMain, webFrameMain } = require('electron');
const path = require('path');
const isDev = process.env.NODE_ENV === 'development';

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      webSecurity: false, // Allow loading local files and CDN scripts
      devTools: true,
      disableBlinkFeatures: 'AuxClick' // Stops middle-click ad triggers
    },
    autoHideMenuBar: true,
    backgroundColor: '#000000',
    frame: false, // Custom title bar for premium look
    show: false // Don't show until ready to prevent flicker
  });

  win.once('ready-to-show', () => {
    win.show();
  });

  // Removed rigid 16:9 aspect ratio as requested by user
  // to allow full available window space utilization.

  // IPC Handlers for custom title bar controls
  ipcMain.on('window-minimize', () => {
    win.minimize();
  });

  ipcMain.on('window-maximize', () => {
    if (win.isMaximized()) {
      win.unmaximize();
    } else {
      win.maximize();
    }
  });

  ipcMain.on('window-close', () => {
    win.close();
  });

  ipcMain.on('window-toggle-fullscreen', () => {
    win.setFullScreen(!win.isFullScreen());
  });

  ipcMain.on('window-set-fullscreen', (event, flag) => {
    win.setFullScreen(flag);
  });

  // Send window state to renderer to update icons (Maximize vs Restore)
  win.on('maximize', () => win.webContents.send('window-state-change', 'maximized'));
  win.on('unmaximize', () => win.webContents.send('window-state-change', 'restored'));
  win.on('enter-full-screen', () => win.webContents.send('window-state-change', 'fullscreen-enter'));
  win.on('leave-full-screen', () => win.webContents.send('window-state-change', 'fullscreen-exit'));

  if (isDev) {
    win.loadURL('http://localhost:5173');
    win.webContents.openDevTools();
  } else {
    const indexPath = path.join(__dirname, '../dist/index.html');
    win.loadFile(indexPath).catch(err => {
      console.error('Failed to load index.html:', err);
      console.error('Tried path:', indexPath);
    });

    // Uncomment the line below to debug production builds:
    // win.webContents.openDevTools();

    win.webContents.on('did-fail-load', (event, errorCode, errorDescription, validatedURL) => {
      console.error('Page failed to load:', errorCode, errorDescription, validatedURL);
    });

    win.webContents.on('console-message', (event, level, message, line, sourceId) => {
      console.log(`[Renderer] ${message} (${sourceId}:${line})`);
    });
  }

  // ==========================================
  // 🛡️ AD SHIELD 2.0 (Aggressive Blocking)
  // ==========================================
  
  // 1. Instantly deny all popups (Modern API)
  win.webContents.setWindowOpenHandler(({ url }) => {
    console.log('[Ad Shield] Blocked popup attempt to:', url);
    // You can add logic here to allow specific URLs if needed
    return { action: 'deny' };
  });

  // 1b. Fallback for older/specific window opening methods
  win.webContents.on('new-window', (event, url) => {
    event.preventDefault();
    console.log('[Ad Shield] Blocked new-window attempt to:', url);
  });

  // 2. Prevent the main app from being hijacked/redirected
  win.webContents.on('will-navigate', (event, url) => {
    const isLocalhost = url.startsWith('http://localhost') || url.startsWith('https://localhost');
    const isFileUrl = url.startsWith('file://');
    const isSupabase = url.includes('supabase.co');
    
    // Allow the app to stay on our pages
    if (!isLocalhost && !isFileUrl && !isSupabase) {
      console.log('[Ad Shield] Blocked top-level navigation to:', url);
      event.preventDefault();
      // If it's an external link the user actually wants to open, 
      // we would use shell.openExternal(url) here, but for now we block everything.
    }
  });

  // 3. Robust Iframe Protection (Whitelisting only trusted video hosts)
  win.webContents.on('will-frame-navigate', (event) => {
    const url = event.url || '';
    if (!url || event.isMainFrame) return;
    
    try {
      const hostLower = new URL(url).hostname.toLowerCase();
      const trustedHosts = [
        "vidsrc", "vidlink", "rabbit", "player", "cdn", "video", 
        "google", "cloudflare", "stream", "m3u8", "vid", "src", 
        "membed", "vizcloud", "upstream", "filemoon", "dood", 
        "vegas", "mixdrop", "voe", "ok.ru", "vidplay", "megacloud",
        "vidoza", "streamtape", "waaw", "hxfile", "fembed", "2embed",
        "moviesapi", "databasegdrive", "gdriveplayer", "superembed", 
        "embed.me", "hydrax", "filelions", "streamwish", "voe.sx", 
        "streamhub", "vidhub", "vidplay.site", "vidplay.online",
        "vidoza.net", "fembed.com", "vidsrc.to", "vidsrc.me", "vidsrc.xyz",
        "vidsrc.net", "vidsrc.pm", "vidsrc.pro", "vidsrc.io", "vidsrc.cc",
        "vidsrc-embed.ru", "vidsrc-embed.su", "vidsrcme.su", "vsrc.su"
      ];
      
      // Specifically block any URL that looks like an ad-redirect inside the iframe
      if (url.includes('onclick') || url.includes('popunder') || url.includes('ads.') || url.includes('tracker')) {
        event.preventDefault();
        return;
      }
      
      const isTrusted = trustedHosts.some(h => hostLower.includes(h)) || 
                        url.startsWith('about:blank') || 
                        url.startsWith('blob:');
                        
      if (!isTrusted) {
        console.log('[Ad Shield] Blocked unauthorized iframe navigation to:', hostLower);
        event.preventDefault();
      }
    } catch (e) {
      if (!url.startsWith('blob:') && !url.startsWith('about:')) {
         event.preventDefault();
      }
    }
  });

  // 3b. Block iframe's attempt to reload/navigate top-level window
  win.webContents.on('will-navigate', (event, url) => {
    if (event.isMainFrame) {
        const isLocalhost = url.startsWith('http://localhost') || url.startsWith('https://localhost');
        const isFileUrl = url.startsWith('file://');
        const isSupabase = url.includes('supabase.co');
        
        if (!isLocalhost && !isFileUrl && !isSupabase) {
          console.log('[Ad Shield] Blocked suspicious top-level navigation attempt to:', url);
          event.preventDefault();
        }
    }
  });

  // 4. Handle HTML5 Fullscreen requests (Essential for Iframe Players)
  win.webContents.on('enter-html-full-screen', () => {
    console.log('[Player] Entering Fullscreen via Iframe Request');
    win.setFullScreen(true);
  });
  
  win.webContents.on('leave-html-full-screen', () => {
    console.log('[Player] Leaving Fullscreen');
    // Don't auto-exit window fullscreen if the user manually entered it
  });

  // 5. Inject "Clean Mode" script into every frame (Kills ads inside the player)
  win.webContents.on('did-frame-finish-load', (event, isMainFrame, frameProcessId, frameRoutingId) => {
    if (isMainFrame) return;
    
    const cleanPlayerCode = `
      (function() {
        if (window.__BINGO_CLEANED__) return;
        window.__BINGO_CLEANED__ = true;

        // 1. Hard-block window creation
        window.open = function() { console.log('[Ad Shield] Blocked window.open'); return null; };
        window.alert = () => null;
        window.confirm = () => null;
        window.prompt = () => null;

        // 2. Click Trap Killer
        window.addEventListener('click', function(e) {
          if (e.target.tagName === 'A' && (e.target.href.includes('ads') || e.target.href.includes('click'))) {
            e.preventDefault();
            e.stopPropagation();
          }
        }, true);

        const kill = () => {
          // A. Find the Video Element
          const videos = document.querySelectorAll('video');
          const biggestVideo = Array.from(videos).sort((a, b) => {
            return (b.offsetWidth * b.offsetHeight) - (a.offsetWidth * a.offsetHeight);
          })[0];

          if (biggestVideo) {
            const playerContainer = biggestVideo.closest('.jwplayer, .vjs-player, .plyr, [class*="player"]') || biggestVideo;
            
            // Force the player container to be the primary visible element
            playerContainer.style.setProperty('z-index', '2147483647', 'important');
            playerContainer.style.setProperty('position', 'fixed', 'important');
            playerContainer.style.setProperty('top', '0', 'important');
            playerContainer.style.setProperty('left', '0', 'important');
            playerContainer.style.setProperty('width', '100vw', 'important');
            playerContainer.style.setProperty('height', '100vh', 'important');
            playerContainer.style.setProperty('background', '#000', 'important');
            playerContainer.style.setProperty('pointer-events', 'auto', 'important');
            
            // Unhide parents
            let p = playerContainer.parentElement;
            while(p && p !== document.body) {
              p.style.setProperty('display', 'block', 'important');
              p.style.setProperty('visibility', 'visible', 'important');
              p.style.setProperty('opacity', '1', 'important');
              p = p.parentElement;
            }
          }

          // B. Kill everything else
          const adSelectors = [
            'div[id*="pop"]', 'div[class*="pop"]', 'div[id*="ad"]', 'div[class*="ad"]',
            'iframe:not([src*="vidsrc"]):not([src*="vidlink"])',
            '#over_video', '.video-ad-overlay', '.fake-close',
            'div[style*="z-index: 2147483647"]:not(:has(video))',
            'div[style*="position: fixed"][style*="inset: 0"]:not(:has(video))'
          ];
          
          adSelectors.forEach(s => {
            document.querySelectorAll(s).forEach(el => {
              if (!el.contains(biggestVideo) && !el.className.includes('jw-') && !el.className.includes('vjs-') && !el.className.includes('plyr')) {
                el.remove();
              }
            });
          });

          // C. Spoof adblock
          window.isAdBlockActive = false;
          window.adsBlocked = false;
        };

        // Run immediately and often
        kill();
        setInterval(kill, 800);
      })();
    `;
    
    const frame = webFrameMain.fromId(frameProcessId, frameRoutingId);
    if (frame) {
      frame.executeJavaScript(cleanPlayerCode)
        .catch(err => console.error('[Clean Mode] Script injection failed:', err));
    }
  });

  // 5. Global Keyboard Shortcuts
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown') {
      if (input.key === 'Escape' && win.isFullScreen()) {
        win.setFullScreen(false);
        event.preventDefault();
      }
      if (input.key === 'F11') {
        win.setFullScreen(!win.isFullScreen());
        event.preventDefault();
      }
    }
  });

  // 6. Block pesky "Ghost Windows" and WebViews
  win.webContents.on('did-create-window', (childWin) => {
    console.log('[Ad Shield] Ghost window detected, closing instantly.');
    childWin.close();
  });
  
  win.webContents.on('will-attach-webview', (event) => {
    console.log('[Ad Shield] Blocked WebView attachment');
    event.preventDefault();
  });
}

app.whenReady().then(() => {
  // ==========================================
  // 🛡️ THE ULTIMATE NETWORK AD SHIELD
  // ==========================================
  const fastBlockList = [
    "doubleclick.net", "google-analytics.com", "googlesyndication.com",
    "popads.net", "onclickads.net", "popcash", "popunder", "trafficstars",
    "adsystem", "adservice", "adskeeper", "propellerads", "adsterra",
    "ads", "analytics", "tracker", "adcash", "juicyads", "exoclick",
    "taboola", "outbrain", "smartadserver", "adnxs.com", "pubmatic.com",
    "rubiconproject.com", "openx.net", "adform", "yieldlab.net",
    "casalemedia.com", "bidswitch.net", "criteo.com", "moatads.com",
    "bet365", "1xbet", "melbet", "mostbet", "parimatch", "pin-up",
    "fortyseven.com", "mightywhale.com", "jscache.com",
    "popmyads.com", "poptm.com", "ad-maven.com", "bidvertiser.com",
    "revenuehits.com", "clickadu.com", "evadav.com",
    "a.realsrv.com", "r.stripcdn.com", "mndtrk.com", "shorte.st",
    "hooligra.ph", "theporndude.com", "chaturbate.com", "bongacams.com"
,
    "ouo.io", "shrinkme.io", "clk.sh", "adpayee.com", "viral-affiliate.com",
    "mobyads.com", "ad-score.com", "vidoza.net/static/js/ads.js", "stags.io",
    "fast-ad.net", "ad-high.com", "nativeads.com", "leadbolt.com", "airpush.com",
    "admob.com", "inmobi.com", "vungle.com", "applovin.com", "unityads.com",
    "superad.com", "ad-blocker.org", "fuckadblock.js", "adblock.js", "detect-adblock",
    "ad-delivery.net", "ad-p.cc", "ad-plus.cc", "ad-srv.net", "ad.style", "ad120m.com",
    "ad6media.fr", "adalliance.io", "adapi.org", "adbakery.net", "adbay.com",
    "adbeat.com", "adblade.com", "adblink.com", "adbooth.com", "adbox.com",
    "adbuffs.com", "adbundle.com", "adbutler.com", "adcash.com", "adcloud.com",
    "adcrowd.com", "addm.co", "addthis.com", "addynamo.net", "adecn.com"
  ];

  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    try {
      const urlStr = details.url.toLowerCase();
      
      // Don't block our own app or supabase
      if (urlStr.includes('localhost') || urlStr.includes('file://') || urlStr.includes('supabase.co')) {
        return callback({ cancel: false });
      }

      const isBlocked = fastBlockList.some(blocked => urlStr.includes(blocked)) || 
                        urlStr.includes("/ads/") || 
                        urlStr.includes("adserver") || 
                        urlStr.includes("ad_type=") ||
                        urlStr.includes("pop_under") ||
                        urlStr.includes("popunder") ||
                        urlStr.includes("overlay") ||
                        urlStr.includes("bitly") ||
                        urlStr.includes("shorturl") ||
                        urlStr.includes("tinyurl") ||
                        (urlStr.includes("onclick") && !urlStr.includes("vidlink") && !urlStr.includes("vidsrc"));

      if (isBlocked) {
        console.log('[Network Shield] Blocked:', urlStr.substring(0, 60) + "...");
        return callback({ cancel: true });
      }
    } catch(e) {}
    
    callback({ cancel: false });
  });


  // ==========================================
  // 🎭 BROWSER SPOOFING (Anti-Desktop Block)
  // ==========================================
  // VidSrc and other players block 'file://' requests to stop desktop apps.
  // We trick them by spoofing a standard web browser origin.
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const isLocal = details.url.startsWith('http://localhost') || details.url.startsWith('file://');
    
    if (!isLocal) {
      details.requestHeaders['Origin'] = 'http://localhost:5173';
      details.requestHeaders['Referer'] = 'http://localhost:5173/';
      // Some strict players also check User-Agent for standard browser
      details.requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    }
    
    callback({ cancel: false, requestHeaders: details.requestHeaders });
  });

  // 8. Surgical CSP Injection (Smarter than Sandbox)
  // This allows players to work without 'sandbox' attribute but blocks popups at browser level.
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const urlStr = details.url.toLowerCase();
    const isLocal = urlStr.startsWith('http://localhost') || urlStr.startsWith('file://');
    
    let responseHeaders = { ...details.responseHeaders };

    if (isLocal) {
      // Main App CSP
      responseHeaders['Content-Security-Policy'] = [
        "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https: wss:; script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.jsdelivr.net https://cdnjs.cloudflare.com; connect-src 'self' https: wss: ws:;"
      ];
    } else {
      // We remove the sandbox directive as requested, but keep other protections.
      responseHeaders['Content-Security-Policy'] = [
        "frame-ancestors 'self' http://localhost:5173;"
      ];
      
      // Remove any existing X-Frame-Options to ensure player can load in our app
      delete responseHeaders['x-frame-options'];
      delete responseHeaders['X-Frame-Options'];
    }
    
    callback({ responseHeaders });
  });

  // 9. Deny dangerous permissions (Ads love these)
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    const isLocal = url.startsWith('http://localhost') || url.startsWith('file://');
    
    const allowedPermissions = ['fullscreen', 'media'];
    if (isLocal || allowedPermissions.includes(permission)) {
      return callback(true);
    }
    
    console.log(`[Ad Shield] Denied permission: ${permission} for ${url}`);
    callback(false);
  });

  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
