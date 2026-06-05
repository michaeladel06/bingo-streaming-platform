package com.binggoo.app;

import android.os.Bundle;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.content.Context;
import android.media.AudioManager;
import android.webkit.JavascriptInterface;
import android.view.Window;
import android.view.WindowManager;
import android.view.View;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URI;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

public class MainActivity extends BridgeActivity {
    private static final String TAG = "AdGuardDNS";
    private static final ConcurrentHashMap<String, Boolean> domainCache = new ConcurrentHashMap<>();
    private static final ExecutorService dnsExecutor = Executors.newFixedThreadPool(4); // Use a pool instead of infinite threads

    private static final Set<String> fastBlockList = new HashSet<String>() {{
        add("doubleclick.net");
        add("google-analytics.com");
        add("googlesyndication.com");
        add("popads.net");
        add("onclickads.net");
        add("onclick");
        add("popcash");
        add("popunder");
        add("trafficstars");
        add("ptpimg.me");
        add("adsystem");
        add("adservice");
        add("adskeeper");
        add("propellerads");
        add("vidoza.net/ads");
        add("adsterra");
        add("yande.re");
    }};

    public static class NativeBridge {
        private Context mContext;
        private MainActivity activity;

        NativeBridge(MainActivity activity) {
            this.activity = activity;
            this.mContext = activity.getApplicationContext();
        }

        @JavascriptInterface
        public void adjustVolume(final boolean up) {
            activity.runOnUiThread(() -> {
                AudioManager audioManager = (AudioManager) mContext.getSystemService(Context.AUDIO_SERVICE);
                int direction = up ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER;
                audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0);
            });
        }

        @JavascriptInterface
        public int getVolume() {
            AudioManager audioManager = (AudioManager) mContext.getSystemService(Context.AUDIO_SERVICE);
            int current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
            int max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            return (int) (((float) current / max) * 100);
        }

        @JavascriptInterface
        public void setBrightness(final float value) {
            activity.runOnUiThread(() -> {
                Window window = activity.getWindow();
                WindowManager.LayoutParams lp = window.getAttributes();
                lp.screenBrightness = value; 
                window.setAttributes(lp);
            });
        }

        @JavascriptInterface
        public float getBrightness() {
            WindowManager.LayoutParams lp = activity.getWindow().getAttributes();
            return lp.screenBrightness;
        }

        @JavascriptInterface
        public void setImmersive(final boolean immersive) {
            activity.runOnUiThread(() -> {
                View decorView = activity.getWindow().getDecorView();
                if (immersive) {
                    decorView.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                    );
                } else {
                    decorView.setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    );
                }
            });
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Register custom NativePlayer plugin BEFORE super.onCreate() 
        // because Capacitor bridge initializes during super.onCreate()
        registerPlugin(NativePlayerPlugin.class);
        registerPlugin(StartIoAdPlugin.class);
        
        super.onCreate(savedInstanceState);
        
        // Initialize StartApp SDK
        com.startapp.sdk.adsbase.StartAppSDK.init(this, "205616272", true);
        // Enable test ads so rewarded video loads in debug/test builds
        com.startapp.sdk.adsbase.StartAppSDK.setTestAdsEnabled(true);
        
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
            android.view.WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }
        
        WebView webView = getBridge().getWebView();
        if (webView != null) {
            webView.addJavascriptInterface(new NativeBridge(this), "NativeControls");
        }
    }

    @Override
    public void onStart() {
        super.onStart();
        
        WebView webView = getBridge().getWebView();
        if (webView == null) return;
        
        // 1. Extreme Popup Blocking (Zero-Window Policy)
        // Set to true so popups route to onCreateWindow and we can return false to drop them.
        // If false, Android routes popups to the current window, causing a "blank site" hijack!
        webView.getSettings().setSupportMultipleWindows(true);
        webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        
        webView.setWebChromeClient(new com.getcapacitor.BridgeWebChromeClient(getBridge()) {
            @Override
            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, android.os.Message resultMsg) {
                Log.d(TAG, "BLOCKED: New window request detected and killed.");
                return false; // Drop the popup!
            }
        });

        // WebViewClient configuration is handled by Capacitor's BridgeActivity.
    }

    private WebResourceResponse createEmptyResponse() {
        return new WebResourceResponse("text/plain", "UTF-8", new ByteArrayInputStream("".getBytes()));
    }

    private boolean isBlockedByAdGuard(String domain) {
        try {
            // Using AdGuard's official DNS resolve endpoint
            URL url = new URI("https://dns.adguard.com/resolve?name=" + domain + "&type=A").toURL();
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(800); 
            conn.setReadTimeout(800);
            
            if (conn.getResponseCode() == 200) {
                java.util.Scanner s = new java.util.Scanner(conn.getInputStream()).useDelimiter("\\A");
                String result = s.hasNext() ? s.next() : "";
                
                // AdGuard DNS responds with 0.0.0.0 for ad-blocking purposes in the 'data' field
                return result.contains("0.0.0.0") || result.contains("\"Status\": 3"); // 3 = NXDOMAIN (Not Found)
            }
        } catch (Exception e) {
            return false;
        }
        return false;
    }
}
