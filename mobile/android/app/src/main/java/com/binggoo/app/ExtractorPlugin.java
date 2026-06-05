package com.binggoo.app;

import android.content.Intent;
import android.net.Uri;
import android.util.Log;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "Extractor")
public class ExtractorPlugin extends Plugin {

    public ExtractorPlugin() {
        Log.d("Extractor", "ExtractorPlugin initialized!");
    }

    private WebView extractionWebView;
    private boolean isFound = false;

    @PluginMethod
    public void launchIntent(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("URL is required");
            return;
        }

        try {
            Log.d("Extractor", "FORCING External Player for: " + url);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(Uri.parse(url), "video/*");
            
            // Add extras for VLC/MX Player
            intent.putExtra("http-user-agent", "Mozilla/5.0 (Linux; Android 14)");
            
            // Try to find any player that can handle this
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            Log.e("Extractor", "Failed to launch intent: " + e.getMessage());
            call.reject("Could not find a video player (VLC/MX Player). Please install one.");
        }
    }

    @PluginMethod
    public void extractStream(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("URL is required");
            return;
        }

        isFound = false;
        
        getActivity().runOnUiThread(() -> {
            if (extractionWebView == null) {
                extractionWebView = new WebView(getContext());
                extractionWebView.getSettings().setJavaScriptEnabled(true);
                extractionWebView.getSettings().setDomStorageEnabled(true);
                extractionWebView.getSettings().setMediaPlaybackRequiresUserGesture(false);
                extractionWebView.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
                extractionWebView.getSettings().setUserAgentString("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36");
            }

            extractionWebView.setWebViewClient(new WebViewClient() {
                @Override
                public void onPageFinished(WebView view, String url) {
                    view.evaluateJavascript(
                        "(function() { " +
                        "  setTimeout(function() { " +
                        "    var playBtn = document.querySelector('.play, .vjs-big-play-button, #play, [aria-label=\"Play\"]'); " +
                        "    if (playBtn) playBtn.click(); " +
                        "    document.body.click(); " +
                        "  }, 2000); " +
                        "})();", null);
                }

                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    String requestUrl = request.getUrl().toString();
                    
                    if (!isFound) {
                        String lowerUrl = requestUrl.toLowerCase();
                        if (lowerUrl.contains(".m3u8") || lowerUrl.contains(".mp4") || 
                            lowerUrl.contains(".ts") || lowerUrl.contains("/playlist") ||
                            lowerUrl.contains("/master") || (lowerUrl.contains("/video/") && !lowerUrl.contains(".html"))) {
                            
                            if (!requestUrl.contains("googletagmanager") && !requestUrl.contains("analytics") && !requestUrl.contains("doubleclick")) {
                                isFound = true;
                                Log.d("Extractor", "Stream FOUND: " + requestUrl);
                                JSObject ret = new JSObject();
                                ret.put("url", requestUrl);
                                call.resolve(ret);
                                
                                view.post(() -> {
                                    view.stopLoading();
                                    view.loadUrl("about:blank");
                                });
                            }
                        }
                    }
                    return super.shouldInterceptRequest(view, request);
                }
            });

            extractionWebView.loadUrl(url);
        });
        
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> {
            if (!isFound) {
                call.reject("Extraction timed out");
            }
        }, 45000);
    }
}
