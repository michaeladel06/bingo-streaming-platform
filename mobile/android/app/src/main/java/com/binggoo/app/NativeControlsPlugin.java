package com.binggoo.app;

import android.content.Context;
import android.media.AudioManager;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "NativeControls")
public class NativeControlsPlugin extends Plugin {

    @PluginMethod
    public void adjustVolume(PluginCall call) {
        boolean up = call.getBoolean("up", true);
        getActivity().runOnUiThread(() -> {
            AudioManager audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            int direction = up ? AudioManager.ADJUST_RAISE : AudioManager.ADJUST_LOWER;
            audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, direction, 0);
            
            int current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
            int max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int percent = (int) (((float) current / max) * 100);
            
            JSObject ret = new JSObject();
            ret.put("value", percent);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void getVolume(PluginCall call) {
        AudioManager audioManager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        int current = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC);
        int max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
        int percent = (int) (((float) current / max) * 100);
        
        JSObject ret = new JSObject();
        ret.put("value", percent);
        call.resolve(ret);
    }

    @PluginMethod
    public void setBrightness(PluginCall call) {
        double value = call.getDouble("value", 0.5);
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.screenBrightness = (float) value;
            window.setAttributes(lp);
            call.resolve();
        });
    }

    @PluginMethod
    public void getBrightness(PluginCall call) {
        WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
        float b = lp.screenBrightness;
        if (b < 0) b = 0.5f;
        
        JSObject ret = new JSObject();
        ret.put("value", b);
        call.resolve(ret);
    }
}
