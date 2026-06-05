package com.binggoo.app;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.startapp.sdk.adsbase.StartAppAd;
import com.startapp.sdk.adsbase.adlisteners.AdEventListener;
import com.startapp.sdk.adsbase.adlisteners.AdDisplayListener;
import com.startapp.sdk.adsbase.Ad;

@CapacitorPlugin(name = "StartIoAd")
public class StartIoAdPlugin extends Plugin {
    private StartAppAd startAppAd;

    @Override
    public void load() {
        startAppAd = new StartAppAd(getContext());
    }

    @PluginMethod
    public void showAd(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            // Load and show a rewarded video ad
            startAppAd.loadAd(StartAppAd.AdMode.REWARDED_VIDEO, new AdEventListener() {
                @Override
                public void onReceiveAd(Ad ad) {
                    startAppAd.showAd(new AdDisplayListener() {
                        @Override
                        public void adHidden(Ad ad) {
                            // User finished or closed the ad
                            JSObject ret = new JSObject();
                            ret.put("completed", true);
                            call.resolve(ret);
                        }

                        @Override
                        public void adDisplayed(Ad ad) {
                            // Ad started playing
                        }

                        @Override
                        public void adClicked(Ad ad) {
                            // User tapped the ad
                        }

                        @Override
                        public void adNotDisplayed(Ad ad) {
                            // Failed to display
                            JSObject ret = new JSObject();
                            ret.put("completed", false);
                            call.resolve(ret);
                        }
                    });
                }

                @Override
                public void onFailedToReceiveAd(Ad ad) {
                    // Ad failed to load
                    JSObject ret = new JSObject();
                    ret.put("completed", false);
                    ret.put("error", ad.getErrorMessage());
                    call.resolve(ret);
                }
            });
        });
    }
}
