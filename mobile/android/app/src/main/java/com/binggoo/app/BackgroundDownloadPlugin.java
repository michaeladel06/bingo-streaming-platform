package com.binggoo.app;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.IBinder;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "BackgroundDownload")
public class BackgroundDownloadPlugin extends Plugin {

    private static final String TAG = "BgDownloadPlugin";
    private BackgroundDownloadService downloadService;
    private boolean serviceBound = false;

    private final ServiceConnection serviceConnection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder service) {
            BackgroundDownloadService.DownloadBinder binder = (BackgroundDownloadService.DownloadBinder) service;
            downloadService = binder.getService();
            downloadService.setProgressCallback(new BackgroundDownloadService.ProgressCallback() {
                @Override
                public void onProgress(String downloadId, int progress, String status, long downloadedBytes, long totalBytes) {
                    JSObject data = new JSObject();
                    data.put("downloadId", downloadId);
                    data.put("progress", progress);
                    data.put("status", status);
                    data.put("downloadedBytes", downloadedBytes);
                    data.put("totalBytes", totalBytes);
                    notifyListeners("downloadProgress", data);
                }

                @Override
                public void onComplete(String downloadId, String playlistPath) {
                    JSObject data = new JSObject();
                    data.put("downloadId", downloadId);
                    data.put("playlistPath", playlistPath);
                    data.put("status", "completed");
                    notifyListeners("downloadComplete", data);
                }

                @Override
                public void onError(String downloadId, String error) {
                    JSObject data = new JSObject();
                    data.put("downloadId", downloadId);
                    data.put("error", error);
                    data.put("status", "failed");
                    notifyListeners("downloadError", data);
                }
            });
            serviceBound = true;
            Log.d(TAG, "Service connected");
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            downloadService = null;
            serviceBound = false;
            Log.d(TAG, "Service disconnected");
        }
    };

    @Override
    public void load() {
        super.load();
        // Bind to the service when plugin loads
        Activity activity = getActivity();
        if (activity != null) {
            Intent intent = new Intent(activity, BackgroundDownloadService.class);
            activity.bindService(intent, serviceConnection, Context.BIND_AUTO_CREATE);
        }
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (serviceBound) {
            try {
                getActivity().unbindService(serviceConnection);
            } catch (Exception e) {
                Log.e(TAG, "Error unbinding service", e);
            }
            serviceBound = false;
        }
    }

    @PluginMethod
    public void startDownload(PluginCall call) {
        String downloadId = call.getString("downloadId");
        String tmdbId = call.getString("tmdbId");
        String title = call.getString("title");
        String type = call.getString("type", "movie");
        String quality = call.getString("quality", "Auto");
        String image = call.getString("image", "");
        String variantUrl = call.getString("variantUrl");
        String displayName = call.getString("displayName");

        if (downloadId == null || variantUrl == null) {
            call.reject("downloadId and variantUrl are required");
            return;
        }

        int season = call.getInt("season", 0);
        int episode = call.getInt("episode", 0);

        // Parse segment URLs array (optional - if pre-parsed from JS)
        JSArray segmentsArray = call.getArray("segments", null);
        List<String> segmentUrls = new ArrayList<>();
        if (segmentsArray != null) {
            try {
                for (int i = 0; i < segmentsArray.length(); i++) {
                    segmentUrls.add(segmentsArray.getString(i));
                }
            } catch (JSONException e) {
                Log.e(TAG, "Error parsing segments array", e);
            }
        }

        // Parse subtitle URLs
        JSArray subtitlesArray = call.getArray("subtitles", null);
        List<String[]> subtitles = new ArrayList<>();
        if (subtitlesArray != null) {
            try {
                for (int i = 0; i < subtitlesArray.length(); i++) {
                    JSONObject sub = subtitlesArray.getJSONObject(i);
                    String subUrl = sub.optString("url", "");
                    String subLabel = sub.optString("label", "Arabic " + (i + 1));
                    if (!subUrl.isEmpty()) {
                        subtitles.add(new String[]{subUrl, subLabel});
                    }
                }
            } catch (JSONException e) {
                Log.e(TAG, "Error parsing subtitles array", e);
            }
        }

        // Build metadata JSON
        JSObject metadata = new JSObject();
        metadata.put("downloadId", downloadId);
        metadata.put("tmdbId", tmdbId);
        metadata.put("title", title);
        metadata.put("type", type);
        metadata.put("season", season);
        metadata.put("episode", episode);
        metadata.put("quality", quality);
        metadata.put("image", image);
        metadata.put("displayName", displayName);

        Intent intent = new Intent(getActivity(), BackgroundDownloadService.class);
        intent.setAction(BackgroundDownloadService.ACTION_START_DOWNLOAD);
        intent.putExtra("downloadId", downloadId);
        intent.putExtra("variantUrl", variantUrl);
        intent.putExtra("segmentUrls", new java.util.ArrayList<>(segmentUrls));
        intent.putExtra("metadata", metadata.toString());
        intent.putExtra("displayName", displayName != null ? displayName : title);

        // Pass subtitles as serializable
        if (!subtitles.isEmpty()) {
            ArrayList<String> subUrls = new ArrayList<>();
            ArrayList<String> subLabels = new ArrayList<>();
            for (String[] sub : subtitles) {
                subUrls.add(sub[0]);
                subLabels.add(sub[1]);
            }
            intent.putStringArrayListExtra("subtitleUrls", subUrls);
            intent.putStringArrayListExtra("subtitleLabels", subLabels);
        }

        getActivity().startForegroundService(intent);

        JSObject result = new JSObject();
        result.put("downloadId", downloadId);
        result.put("started", true);
        call.resolve(result);
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        String downloadId = call.getString("downloadId");
        if (downloadId == null) {
            call.reject("downloadId is required");
            return;
        }

        Intent intent = new Intent(getActivity(), BackgroundDownloadService.class);
        intent.setAction(BackgroundDownloadService.ACTION_CANCEL_DOWNLOAD);
        intent.putExtra("downloadId", downloadId);
        getActivity().startService(intent);

        call.resolve();
    }

    @PluginMethod
    public void cancelAll(PluginCall call) {
        Intent intent = new Intent(getActivity(), BackgroundDownloadService.class);
        intent.setAction(BackgroundDownloadService.ACTION_CANCEL_ALL);
        getActivity().startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void getActiveDownloads(PluginCall call) {
        if (serviceBound && downloadService != null) {
            List<BackgroundDownloadService.DownloadInfo> downloads = downloadService.getActiveDownloads();
            JSArray result = new JSArray();
            for (BackgroundDownloadService.DownloadInfo info : downloads) {
                JSObject obj = new JSObject();
                obj.put("downloadId", info.downloadId);
                obj.put("title", info.title);
                obj.put("progress", info.progress);
                obj.put("status", info.status);
                obj.put("downloadedBytes", info.downloadedBytes);
                obj.put("totalBytes", info.totalBytes);
                result.put(obj);
            }
            JSObject ret = new JSObject();
            ret.put("downloads", result);
            call.resolve(ret);
        } else {
            JSObject ret = new JSObject();
            ret.put("downloads", new JSArray());
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void isServiceRunning(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("running", serviceBound && downloadService != null && downloadService.isDownloading());
        call.resolve(ret);
    }
}