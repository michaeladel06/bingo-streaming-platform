package com.binggoo.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public class BackgroundDownloadService extends Service {

    private static final String TAG = "BgDownloadService";
    private static final String CHANNEL_ID = "background_downloads";
    private static final int NOTIFICATION_ID_BASE = 1000;
    private static final int FOREGROUND_NOTIF_ID = 999;
    private boolean isForeground = false;

    public static final String ACTION_START_DOWNLOAD = "com.binggoo.app.START_DOWNLOAD";
    public static final String ACTION_CANCEL_DOWNLOAD = "com.binggoo.app.CANCEL_DOWNLOAD";
    public static final String ACTION_CANCEL_ALL = "com.binggoo.app.CANCEL_ALL";
    public static final String ACTION_UPDATE_PROGRESS = "com.binggoo.app.UPDATE_PROGRESS";

    private final ExecutorService executor = Executors.newFixedThreadPool(3);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ConcurrentHashMap<String, DownloadTask> activeTasks = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Integer> notificationIds = new ConcurrentHashMap<>();

    private ProgressCallback progressCallback;
    private int nextNotifId = NOTIFICATION_ID_BASE;

    // Callback interface for communicating with the plugin
    public interface ProgressCallback {
        void onProgress(String downloadId, int progress, String status, long downloadedBytes, long totalBytes);
        void onComplete(String downloadId, String playlistPath);
        void onError(String downloadId, String error);
    }

    public static class DownloadInfo {
        public String downloadId;
        public String title;
        public int progress;
        public String status;
        public long downloadedBytes;
        public long totalBytes;
    }

    public class DownloadTask {
        String downloadId;
        String title;
        String variantUrl;
        List<String> segmentUrls;
        String displayName;
        JSONObject metadata;
        List<String[]> subtitles;
        AtomicBoolean cancelled = new AtomicBoolean(false);
        int progress;
        long downloadedBytes;
        long totalBytes;
        String status = "starting";
        int notifId;
        File baseDir;

        DownloadTask(String downloadId) {
            this.downloadId = downloadId;
            this.notifId = getNextNotifId();
        }
    }

    private final IBinder binder = new DownloadBinder();

    public class DownloadBinder extends android.os.Binder {
        public BackgroundDownloadService getService() {
            return BackgroundDownloadService.this;
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return binder;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        createNotificationChannel();
        Log.d(TAG, "BackgroundDownloadService created");
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_STICKY;

        String action = intent.getAction();
        Log.d(TAG, "onStartCommand: " + action);

        if (ACTION_START_DOWNLOAD.equals(action)) {
            handleStartDownload(intent);
        } else if (ACTION_CANCEL_DOWNLOAD.equals(action)) {
            String downloadId = intent.getStringExtra("downloadId");
            if (downloadId != null) {
                cancelDownload(downloadId);
            }
        } else if (ACTION_CANCEL_ALL.equals(action)) {
            cancelAll();
        }

        // If we have active tasks, return START_STICKY to keep process alive
        if (!activeTasks.isEmpty()) {
            return START_STICKY;
        }
        return START_NOT_STICKY;
    }

    private synchronized int getNextNotifId() {
        return nextNotifId++;
    }

    private void handleStartDownload(Intent intent) {
        String downloadId = intent.getStringExtra("downloadId");
        String variantUrl = intent.getStringExtra("variantUrl");
        String metadataJson = intent.getStringExtra("metadata");
        String displayName = intent.getStringExtra("displayName");

        @SuppressWarnings("unchecked")
        List<String> segmentUrls = (List<String>) intent.getSerializableExtra("segmentUrls");

        @SuppressWarnings("unchecked")
        List<String> subtitleUrls = intent.getStringArrayListExtra("subtitleUrls");

        @SuppressWarnings("unchecked")
        List<String> subtitleLabels = intent.getStringArrayListExtra("subtitleLabels");

        if (downloadId == null || (variantUrl == null && segmentUrls == null)) {
            Log.e(TAG, "Missing required parameters");
            return;
        }

        // Don't start duplicate
        if (activeTasks.containsKey(downloadId)) {
            Log.d(TAG, "Download already active: " + downloadId);
            return;
        }

        DownloadTask task = new DownloadTask(downloadId);
        task.variantUrl = variantUrl;
        task.displayName = displayName;
        task.title = displayName != null ? displayName : downloadId;
        task.segmentUrls = segmentUrls != null ? segmentUrls : new ArrayList<>();

        if (subtitleUrls != null && subtitleLabels != null) {
            task.subtitles = new ArrayList<>();
            for (int i = 0; i < subtitleUrls.size() && i < subtitleLabels.size(); i++) {
                task.subtitles.add(new String[]{subtitleUrls.get(i), subtitleLabels.get(i)});
            }
        }

        try {
            task.metadata = metadataJson != null ? new JSONObject(metadataJson) : new JSONObject();
        } catch (Exception e) {
            task.metadata = new JSONObject();
        }

        // Create base directory
        String safeName = (displayName != null ? displayName : downloadId)
                .replaceAll("[/\\\\?%*:|\"<>]", "_");
        if (safeName.length() > 200) safeName = safeName.substring(0, 200);

        File dataDir = getFilesDir();
        task.baseDir = new File(dataDir, "downloads/" + safeName);
        task.baseDir.mkdirs();

        activeTasks.put(downloadId, task);

        // Start the download in background thread
        executor.submit(() -> executeDownload(task));

        // Show initial notification
        showDownloadNotification(task, 0, "Starting...");
    }

    private void executeDownload(DownloadTask task) {
        try {
            task.status = "resolving";
            updateProgress(task, 0);

            // If we don't have pre-parsed segments, fetch and parse the playlist
            if (task.segmentUrls.isEmpty() && task.variantUrl != null) {
                task.status = "fetching_playlist";
                updateProgress(task, 1);

                String playlistText = httpGet(task.variantUrl);

                if (playlistText.contains("#EXT-X-STREAM-INF")) {
                    // Master playlist - find the best variant
                    task.status = "selecting_quality";
                    updateProgress(task, 2);

                    String bestUrl = selectBestVariant(playlistText, task.variantUrl);
                    if (bestUrl == null) {
                        notifyError(task, "No variants found in master playlist");
                        return;
                    }
                    task.variantUrl = bestUrl;
                    playlistText = httpGet(bestUrl);
                }

                // Parse segments from the playlist
                task.status = "parsing_playlist";
                updateProgress(task, 3);

                List<String> segments = parseSegmentUrls(playlistText, task.variantUrl);
                if (segments.isEmpty()) {
                    notifyError(task, "No segments found in playlist");
                    return;
                }
                task.segmentUrls = segments;

                // Download init segment if present
                String initUrl = parseInitSegmentUrl(playlistText, task.variantUrl);
                if (initUrl != null) {
                    downloadFile(initUrl, new File(task.baseDir, "init.mp4"), task);
                }

                // Download encryption keys if present
                List<String[]> keys = parseKeyUrls(playlistText, task.variantUrl);
                for (int i = 0; i < keys.size(); i++) {
                    String[] keyInfo = keys.get(i);
                    if (keyInfo[0] != null) {
                        downloadFile(keyInfo[0], new File(task.baseDir, "key_" + i + ".bin"), task);
                    }
                }
            }

            task.totalBytes = task.segmentUrls.size() * 500000L; // Estimate ~500KB per segment
            task.status = "downloading";
            updateProgress(task, 3);

            // Download subtitles
            if (task.subtitles != null) {
                for (int i = 0; i < task.subtitles.size(); i++) {
                    if (task.cancelled.get()) return;
                    String[] sub = task.subtitles.get(i);
                    try {
                        downloadFile(sub[0], new File(task.baseDir, "sub_" + i + ".vtt"), task);
                    } catch (Exception e) {
                        Log.w(TAG, "Failed to download subtitle " + i + ": " + e.getMessage());
                    }
                }
            }

            // Download all segments
            int total = task.segmentUrls.size();
            int completed = 0;
            long totalBytesDownloaded = 0;

            for (int i = 0; i < total; i++) {
                if (task.cancelled.get()) return;

                String segUrl = task.segmentUrls.get(i);
                String fileName = String.format("%05d.ts", i);
                File segFile = new File(task.baseDir, fileName);

                // Skip if already downloaded
                if (segFile.exists() && segFile.length() > 0) {
                    completed++;
                    totalBytesDownloaded += segFile.length();
                    int pct = (int) ((completed * 100L) / total);
                    task.progress = pct;
                    task.downloadedBytes = totalBytesDownloaded;
                    updateProgress(task, pct);
                    continue;
                }

                try {
                    long bytes = downloadFileWithRetry(segUrl, segFile, task, i, total);
                    completed++;
                    totalBytesDownloaded += bytes;

                    int pct = (int) ((completed * 100L) / total);
                    task.progress = pct;
                    task.downloadedBytes = totalBytesDownloaded;

                    // Update notification and callback
                    updateProgress(task, pct);

                } catch (Exception e) {
                    Log.e(TAG, "Segment " + i + " download failed: " + e.getMessage());
                    notifyError(task, "Segment " + i + " failed: " + e.getMessage());
                    return;
                }
            }

            // Generate playlist
            task.status = "finalizing";
            updateProgress(task, 98);

            generatePlaylist(task, total);

            // Generate metadata.json
            generateMetadata(task, total, totalBytesDownloaded);

            // Mark complete
            task.status = "completed";
            task.progress = 100;
            showDownloadNotification(task, 100, "Complete");

            // Notify callback
            if (progressCallback != null) {
                String playlistPath = "downloads/" + task.baseDir.getName() + "/playlist.m3u8";
                progressCallback.onComplete(task.downloadId, playlistPath);
            }

            // Remove from active tasks
            activeTasks.remove(task.downloadId);

            // Cancel notification after a delay
            mainHandler.postDelayed(() -> {
                NotificationManagerCompat.from(this).cancel(task.notifId);
                // Stop service if no active tasks
                if (activeTasks.isEmpty()) {
                    stopSelf();
                }
            }, 5000);

        } catch (Exception e) {
            Log.e(TAG, "Download failed: " + e.getMessage(), e);
            notifyError(task, "Download failed: " + e.getMessage());
        }
    }

    private String httpGet(String urlStr) throws Exception {
        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Referer", "https://apiplayer.ru/");
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(15000);
        conn.connect();

        int responseCode = conn.getResponseCode();
        if (responseCode == 429) {
            conn.disconnect();
            Thread.sleep(3000);
            return httpGet(urlStr);
        }
        if (responseCode != 200) {
            conn.disconnect();
            throw new Exception("HTTP " + responseCode + " for " + urlStr);
        }

        InputStream in = new BufferedInputStream(conn.getInputStream());
        java.util.Scanner s = new java.util.Scanner(in).useDelimiter("\\A");
        String result = s.hasNext() ? s.next() : "";
        conn.disconnect();
        return result;
    }

    private String selectBestVariant(String masterPlaylist, String baseUrl) {
        String[] lines = masterPlaylist.split("\n");
        String bestUrl = null;
        long bestBandwidth = 0;

        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.startsWith("#EXT-X-STREAM-INF:")) {
                long bw = 0;
                java.util.regex.Matcher m = java.util.regex.Pattern.compile("BANDWIDTH=(\\d+)").matcher(line);
                if (m.find()) {
                    bw = Long.parseLong(m.group(1));
                }
                // Next non-comment line is the URL
                for (int j = i + 1; j < lines.length; j++) {
                    String next = lines[j].trim();
                    if (next.isEmpty() || next.startsWith("#")) continue;
                    if (bw > bestBandwidth) {
                        bestBandwidth = bw;
                        bestUrl = resolveUrl(baseUrl, next);
                    }
                    i = j;
                    break;
                }
            }
        }
        return bestUrl;
    }

    private List<String> parseSegmentUrls(String playlist, String baseUrl) {
        List<String> urls = new ArrayList<>();
        String[] lines = playlist.split("\n");

        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].trim();
            if (line.startsWith("#EXTINF:")) {
                for (int j = i + 1; j < lines.length; j++) {
                    String next = lines[j].trim();
                    if (next.isEmpty()) continue;
                    if (next.startsWith("#")) {
                        if (next.startsWith("#EXTINF:")) break;
                        continue;
                    }
                    urls.add(resolveUrl(baseUrl, next));
                    i = j;
                    break;
                }
            }
        }
        return urls;
    }

    private String parseInitSegmentUrl(String playlist, String baseUrl) {
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("#EXT-X-MAP:URI=\"([^\"]+)\"").matcher(playlist);
        if (m.find()) {
            String uri = m.group(1);
            // Try without quotes too
            if (uri == null) {
                m = java.util.regex.Pattern.compile("#EXT-X-MAP:URI=([^,\\s]+)").matcher(playlist);
                if (m.find()) {
                    uri = m.group(1);
                }
            }
            return uri != null ? resolveUrl(baseUrl, uri) : null;
        }
        return null;
    }

    private List<String[]> parseKeyUrls(String playlist, String baseUrl) {
        List<String[]> keys = new ArrayList<>();
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("#EXT-X-KEY:METHOD=AES-128,URI=\"([^\"]+)\"").matcher(playlist);
        while (m.find()) {
            String uri = m.group(1);
            keys.add(new String[]{resolveUrl(baseUrl, uri)});
        }
        // Also try without quotes
        m = java.util.regex.Pattern.compile("#EXT-X-KEY:METHOD=AES-128,URI=([^,\\s]+)").matcher(playlist);
        while (m.find()) {
            String uri = m.group(1);
            if (!uri.startsWith("\"")) {
                keys.add(new String[]{resolveUrl(baseUrl, uri)});
            }
        }
        return keys;
    }

    private String resolveUrl(String base, String relative) {
        if (relative == null) return null;
        if (relative.startsWith("http://") || relative.startsWith("https://")) return relative;
        
        try {
            // Handle proxy URLs: https://origin/p/BASE64ENCODED_ORIGINAL_URL/segment.ts
            java.util.regex.Pattern proxyPattern = java.util.regex.Pattern.compile("^(https?://[^/]+)/p/([A-Za-z0-9_\\-]+=?=?)$");
            java.util.regex.Matcher m = proxyPattern.matcher(base);
            if (m.find()) {
                String proxyOrigin = m.group(1);
                String b64Part = m.group(2);
                
                // Convert URL-safe base64 to standard base64
                String standardB64 = b64Part.replace("-", "+").replace("_", "/");
                while (standardB64.length() % 4 != 0) {
                    standardB64 += "=";
                }
                
                try {
                    byte[] decodedBytes = java.util.Base64.getDecoder().decode(standardB64);
                    String decodedUrl = new String(decodedBytes, "UTF-8");
                    URL resolvedOriginal = new URL(new URL(decodedUrl), relative);
                    
                    // Re-encode as proxy URL
                    String newB64 = java.util.Base64.getUrlEncoder().withoutPadding()
                            .encodeToString(resolvedOriginal.toString().getBytes("UTF-8"));
                    return proxyOrigin + "/p/" + newB64;
                } catch (Exception ex) {
                    Log.w(TAG, "Proxy resolve failed, falling back: " + ex.getMessage());
                }
            }
            return new URL(new URL(base), relative).toString();
        } catch (Exception e) {
            Log.w(TAG, "resolveUrl failed for base=" + base + " relative=" + relative + ": " + e.getMessage());
            return relative;
        }
    }

    private long downloadFileWithRetry(String urlStr, File destFile, DownloadTask task, int index, int total) throws Exception {
        int maxRetries = 5;
        for (int attempt = 1; attempt <= maxRetries; attempt++) {
            try {
                return downloadFile(urlStr, destFile, task);
            } catch (Exception e) {
                boolean is429 = e.getMessage() != null && e.getMessage().contains("429");
                if (attempt == maxRetries) throw e;
                long delay = is429 ? attempt * 4000L : attempt * 1500L;
                Thread.sleep(delay);
            }
        }
        throw new Exception("Download failed after retries");
    }

    private long downloadFile(String urlStr, File destFile, DownloadTask task) throws Exception {
        if (task.cancelled.get()) throw new Exception("Cancelled");

        URL url = new URL(urlStr);
        HttpURLConnection conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Referer", "https://apiplayer.ru/");
        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36");
        conn.setRequestProperty("Accept", "*/*");
        conn.setRequestProperty("Accept-Language", "en-US,en;q=0.9");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        conn.connect();

        int responseCode = conn.getResponseCode();
        if (responseCode == 429) {
            conn.disconnect();
            throw new Exception("HTTP 429");
        }
        if (responseCode != 200) {
            conn.disconnect();
            throw new Exception("HTTP " + responseCode + " for " + urlStr);
        }

        long totalBytes = 0;
        try (InputStream in = new BufferedInputStream(conn.getInputStream());
             OutputStream out = new FileOutputStream(destFile)) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (task.cancelled.get()) {
                    out.close();
                    destFile.delete();
                    throw new Exception("Cancelled");
                }
                out.write(buffer, 0, read);
                totalBytes += read;
            }
        } finally {
            conn.disconnect();
        }

        if (totalBytes == 0) {
            destFile.delete();
            throw new Exception("Downloaded file is empty");
        }

        return totalBytes;
    }

    private void generatePlaylist(DownloadTask task, int totalSegments) {
        StringBuilder m3u8 = new StringBuilder();
        m3u8.append("#EXTM3U\n");

        // Add subtitle tracks
        if (task.subtitles != null) {
            for (int i = 0; i < task.subtitles.size(); i++) {
                String lang = "ara" + (i > 0 ? i : "");
                m3u8.append("#EXT-X-MEDIA:TYPE=SUBTITLES,GROUP-ID=\"subs\",NAME=\"")
                        .append(task.subtitles.get(i)[1])
                        .append("\",LANGUAGE=\"")
                        .append(lang)
                        .append("\",DEFAULT=")
                        .append(i == 0 ? "YES" : "NO")
                        .append(",AUTOSELECT=")
                        .append(i == 0 ? "YES" : "NO")
                        .append(",URI=\"sub_")
                        .append(i)
                        .append(".vtt\"\n");
            }
        }

        m3u8.append("#EXT-X-PLAYLIST-TYPE:VOD\n");
        m3u8.append("#EXT-X-TARGETDURATION:10\n");
        m3u8.append("#EXT-X-VERSION:3\n");
        m3u8.append("#EXT-X-MEDIA-SEQUENCE:0\n");

        // Check if init segment exists
        File initFile = new File(task.baseDir, "init.mp4");
        if (initFile.exists()) {
            m3u8.append("#EXT-X-MAP:URI=\"init.mp4\"\n");
        }

        // Check for encryption keys
        File keyFile0 = new File(task.baseDir, "key_0.bin");
        if (keyFile0.exists()) {
            m3u8.append("#EXT-X-KEY:METHOD=AES-128,URI=\"key_0.bin\"\n");
        }

        for (int i = 0; i < totalSegments; i++) {
            m3u8.append("#EXTINF:10.0000,\n");
            m3u8.append(String.format("%05d.ts\n", i));
        }

        m3u8.append("#EXT-X-ENDLIST\n");

        try (FileOutputStream fos = new FileOutputStream(new File(task.baseDir, "playlist.m3u8"))) {
            fos.write(m3u8.toString().getBytes("UTF-8"));
        } catch (Exception e) {
            Log.e(TAG, "Failed to write playlist", e);
        }
    }

    private void generateMetadata(DownloadTask task, int totalSegments, long totalBytes) {
        try {
            JSONObject meta = task.metadata;
            meta.put("status", "completed");
            meta.put("progress", 100);
            meta.put("total_segments", totalSegments);
            meta.put("downloaded_segments", totalSegments);
            meta.put("file_size", totalBytes);
            meta.put("local_file_path", "downloads/" + task.baseDir.getName() + "/playlist.m3u8");

            // Build subtitle paths
            JSONArray subPaths = new JSONArray();
            if (task.subtitles != null) {
                for (int i = 0; i < task.subtitles.size(); i++) {
                    File subFile = new File(task.baseDir, "sub_" + i + ".vtt");
                    if (subFile.exists()) {
                        JSONObject subObj = new JSONObject();
                        subObj.put("path", "downloads/" + task.baseDir.getName() + "/sub_" + i + ".vtt");
                        subObj.put("label", task.subtitles.get(i)[1]);
                        subPaths.put(subObj);
                    }
                }
            }
            meta.put("local_subtitle_paths", subPaths);
            if (subPaths.length() > 0) {
                meta.put("local_subtitle_path", subPaths.getJSONObject(0).getString("path"));
            } else {
                meta.put("local_subtitle_path", JSONObject.NULL);
            }

            try (FileOutputStream fos = new FileOutputStream(new File(task.baseDir, "metadata.json"))) {
                fos.write(meta.toString(2).getBytes("UTF-8"));
            }
        } catch (Exception e) {
            Log.e(TAG, "Failed to write metadata", e);
        }
    }

    private void updateProgress(DownloadTask task, int pct) {
        showDownloadNotification(task, pct, task.status);

        if (progressCallback != null) {
            mainHandler.post(() -> {
                try {
                    progressCallback.onProgress(
                            task.downloadId,
                            pct,
                            task.status,
                            task.downloadedBytes,
                            task.totalBytes
                    );
                } catch (Exception e) {
                    Log.w(TAG, "Progress callback error", e);
                }
            });
        }
    }

    private void notifyError(DownloadTask task, String error) {
        task.status = "failed";
        showDownloadNotification(task, task.progress, "Failed: " + error);
        activeTasks.remove(task.downloadId);

        if (progressCallback != null) {
            mainHandler.post(() -> {
                try {
                    progressCallback.onError(task.downloadId, error);
                } catch (Exception e) {
                    Log.w(TAG, "Error callback failed", e);
                }
            });
        }

        // Stop service if no active tasks
        mainHandler.postDelayed(() -> {
            if (activeTasks.isEmpty()) {
                stopSelf();
            }
        }, 2000);
    }

    private void cancelDownload(String downloadId) {
        DownloadTask task = activeTasks.get(downloadId);
        if (task != null) {
            task.cancelled.set(true);
            NotificationManagerCompat.from(this).cancel(task.notifId);
            activeTasks.remove(downloadId);

            if (progressCallback != null) {
                mainHandler.post(() -> {
                    try {
                        progressCallback.onProgress(downloadId, 0, "cancelled", 0, 0);
                    } catch (Exception e) {
                        Log.w(TAG, "Cancel callback error", e);
                    }
                });
            }
        }

        if (activeTasks.isEmpty()) {
            stopSelf();
        }
    }

    private void cancelAll() {
        for (DownloadTask task : activeTasks.values()) {
            task.cancelled.set(true);
            NotificationManagerCompat.from(this).cancel(task.notifId);
        }
        activeTasks.clear();

        if (progressCallback != null) {
            mainHandler.post(() -> {
                try {
                    progressCallback.onProgress("all", 0, "cancelled", 0, 0);
                } catch (Exception e) {
                    Log.w(TAG, "Cancel all callback error", e);
                }
            });
        }

        stopSelf();
    }

    public void setProgressCallback(ProgressCallback callback) {
        this.progressCallback = callback;
    }

    public boolean isDownloading() {
        return !activeTasks.isEmpty();
    }

    public List<DownloadInfo> getActiveDownloads() {
        List<DownloadInfo> list = new ArrayList<>();
        for (DownloadTask task : activeTasks.values()) {
            DownloadInfo info = new DownloadInfo();
            info.downloadId = task.downloadId;
            info.title = task.title;
            info.progress = task.progress;
            info.status = task.status;
            info.downloadedBytes = task.downloadedBytes;
            info.totalBytes = task.totalBytes;
            list.add(info);
        }
        return list;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Background Downloads",
                    NotificationManager.IMPORTANCE_LOW
            );
            channel.setDescription("Notifications for ongoing background downloads");
            channel.setShowBadge(false);
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) {
                manager.createNotificationChannel(channel);
            }
        }
    }

    private void showForegroundNotification() {
        int totalDownloads = activeTasks.size();
        int totalProgress = 0;
        boolean allComplete = true;
        String firstTitle = null;

        for (DownloadTask t : activeTasks.values()) {
            totalProgress += t.progress;
            if (!"completed".equals(t.status) && !"failed".equals(t.status) && !"cancelled".equals(t.status)) {
                allComplete = false;
            }
            if (firstTitle == null) firstTitle = t.title;
        }

        int avgProgress = totalDownloads > 0 ? totalProgress / totalDownloads : 0;

        String contentText;
        if (totalDownloads == 0) {
            contentText = "No active downloads";
        } else if (allComplete) {
            contentText = "All downloads complete!";
        } else if (totalDownloads == 1) {
            contentText = "Downloading... " + avgProgress + "%";
        } else {
            contentText = "Downloading " + totalDownloads + " files... " + avgProgress + "%";
        }

        Intent openIntent = new Intent(Intent.ACTION_VIEW, android.net.Uri.parse("binggoo://downloads"));
        openIntent.setPackage(getPackageName());
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pendingIntent = PendingIntent.getActivity(
                this, FOREGROUND_NOTIF_ID, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(com.binggoo.app.R.drawable.ic_stat_notify)
                .setContentTitle(firstTitle != null ? firstTitle : "Downloads")
                .setContentText(contentText)
                .setSubText(totalDownloads > 1 ? (totalDownloads + " active downloads") : null)
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setOngoing(!allComplete)
                .setAutoCancel(allComplete)
                .setProgress(100, avgProgress, avgProgress == 0 && !allComplete)
                .setContentIntent(pendingIntent)
                .setSilent(true)
                .build();

        try {
            if (!isForeground) {
                startForeground(FOREGROUND_NOTIF_ID, notification);
                isForeground = true;
            } else {
                NotificationManagerCompat.from(this).notify(FOREGROUND_NOTIF_ID, notification);
            }
        } catch (Exception e) {
            Log.w(TAG, "Failed to show foreground notification", e);
        }
    }

    private void showDownloadNotification(DownloadTask task, int progress, String statusText) {
        // Always update the summary/foreground notification
        showForegroundNotification();
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        Log.d(TAG, "BackgroundDownloadService destroyed");
        // Cancel all notifications
        NotificationManagerCompat.from(this).cancel(FOREGROUND_NOTIF_ID);
        for (Integer notifId : notificationIds.values()) {
            NotificationManagerCompat.from(this).cancel(notifId);
        }
        notificationIds.clear();
        isForeground = false;
    }
}