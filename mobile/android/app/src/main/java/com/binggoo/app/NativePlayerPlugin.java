package com.binggoo.app;

import android.content.ContentValues;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Log;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.Arrays;
import java.util.Iterator;

@CapacitorPlugin(name = "NativePlayer")
public class NativePlayerPlugin extends Plugin {

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "Unknown Title");

        if (url == null) {
            call.reject("Must provide a video URL");
            return;
        }

        Intent intent = new Intent(getContext(), PlayerActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("title", title);

        JSObject headers = call.getObject("headers", null);
        if (headers != null) {
            intent.putExtra("headers", headers.toString());
        }

        getContext().startActivity(intent);

        call.resolve();
    }

    @PluginMethod
    public void playOffline(PluginCall call) {
        String playlistContent = call.getString("playlistContent");
        String segmentsBaseDir = call.getString("segmentsBaseDir");
        String path = call.getString("playlistPath");
        String title = call.getString("title", "Unknown Title");

        if (playlistContent == null && path == null) {
            call.reject("Must provide playlistContent or playlistPath");
            return;
        }

        try {
            File cacheDir = getContext().getCacheDir();
            File dataDir = getContext().getFilesDir(); // matches Directory.Data
            File cachePlaylist;

            if (playlistContent == null) {
                // Fallback: read playlist from Directory.Data (internal storage)
                File playlistFile = new File(dataDir, path);

                if (!playlistFile.exists() || !playlistFile.isFile()) {
                    call.reject("Playlist not found at " + playlistFile.getAbsolutePath());
                    return;
                }

                Log.d("NativePlayer", "Using offline m3u8: " + playlistFile.getAbsolutePath());

                FileInputStream fis = new FileInputStream(playlistFile);
                byte[] data = new byte[(int) playlistFile.length()];
                fis.read(data);
                fis.close();
                playlistContent = new String(data, "UTF-8");

                cachePlaylist = new File(cacheDir, "offline_" + playlistFile.getParentFile().getName() + ".m3u8");
                segmentsBaseDir = path.substring(0, path.lastIndexOf('/') + 1);
            } else {
                cachePlaylist = new File(cacheDir, "offline_" + System.currentTimeMillis() + ".m3u8");
                if (segmentsBaseDir == null || segmentsBaseDir.isEmpty()) {
                    segmentsBaseDir = "downloads/";
                }
            }

            // Resolve relative URIs against the data directory
            String[] lines = playlistContent.split("\n");
            StringBuilder sb = new StringBuilder();
            File baseDir = new File(dataDir, segmentsBaseDir);

            for (String line : lines) {
                String trimmed = line.trim();
                if (trimmed.length() > 0 &&
                    !trimmed.startsWith("#") &&
                    !trimmed.startsWith("file://")) {
                    File segmentFile = new File(baseDir, trimmed);
                    if (segmentFile.exists()) {
                        sb.append(Uri.fromFile(segmentFile).toString()).append("\n");
                    } else {
                        sb.append(line).append("\n");
                    }
                } else if (trimmed.startsWith("#EXT-X-KEY:") || trimmed.startsWith("#EXT-X-MAP:")) {
                    sb.append(fixUriInTag(line, "URI", baseDir)).append("\n");
                } else {
                    sb.append(line).append("\n");
                }
            }

            try (FileOutputStream fos = new FileOutputStream(cachePlaylist)) {
                fos.write(sb.toString().getBytes("UTF-8"));
            }

            String subtitlePath = call.getString("subtitlePath");

            // Launch internal PlayerActivity
            Intent intent = new Intent(getContext(), PlayerActivity.class);
            intent.putExtra("url", Uri.fromFile(cachePlaylist).toString());
            intent.putExtra("title", title);
            intent.putExtra("isOffline", true);

            if (subtitlePath != null && !subtitlePath.isEmpty()) {
                File subFile = new File(getContext().getFilesDir(), subtitlePath);
                if (subFile.exists()) {
                    intent.putExtra("subtitleUrl", Uri.fromFile(subFile).toString());
                    Log.d("NativePlayer", "Passing offline subtitle: " + Uri.fromFile(subFile).toString());
                } else {
                    File absSubFile = new File(subtitlePath);
                    if (absSubFile.exists()) {
                        intent.putExtra("subtitleUrl", Uri.fromFile(absSubFile).toString());
                        Log.d("NativePlayer", "Passing offline subtitle (abs): " + Uri.fromFile(absSubFile).toString());
                    }
                }
            }

            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);

            call.resolve();
        } catch (Exception e) {
            Log.e("NativePlayer", "playOffline failed", e);
            call.reject("Failed to play offline: " + e.getMessage());
        }
    }

    private String fixUriInTag(String line, String attr, File parentDir) {
        String search = attr + "=\"";
        int start = line.indexOf(search);
        if (start < 0) return line;
        start += search.length();
        int end = line.indexOf("\"", start);
        if (end < 0) return line;
        String uriValue = line.substring(start, end);
        File resolved = new File(parentDir, uriValue);
        String absUri = resolved.exists() ? Uri.fromFile(resolved).toString() : uriValue;
        return line.substring(0, start) + absUri + line.substring(end);
    }

    @PluginMethod
    public void isAppInstalled(PluginCall call) {
        String packageName = call.getString("package");
        if (packageName == null) {
            call.reject("Package name is required");
            return;
        }

        try {
            getContext().getPackageManager().getPackageInfo(packageName, 0);
            JSObject ret = new JSObject();
            ret.put("installed", true);
            call.resolve(ret);
        } catch (PackageManager.NameNotFoundException e) {
            JSObject ret = new JSObject();
            ret.put("installed", false);
            call.resolve(ret);
        }
    }

    @PluginMethod
    public void launchExternal(PluginCall call) {
        String url = call.getString("url");
        String packageName = call.getString("package");

        if (url == null) {
            call.reject("URL is required");
            return;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(Uri.parse(url), "video/*");
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (packageName != null && !packageName.isEmpty()) {
                intent.setPackage(packageName);
            }
            getContext().startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app found to handle this URL");
        } catch (Exception e) {
            Log.e("NativePlayer", "launchExternal failed", e);
            call.reject("Failed to launch: " + e.getMessage());
        }
    }

    @PluginMethod
    public void exportToDownloads(PluginCall call) {
        String sourceDir = call.getString("sourceDir");
        String title = call.getString("title", "Video");

        if (sourceDir == null) {
            call.reject("Must provide sourceDir");
            return;
        }

        try {
            File externalFilesDir = getContext().getExternalFilesDir(null);
            if (externalFilesDir == null) {
                call.reject("External storage not available");
                return;
            }

            File source = new File(externalFilesDir, sourceDir);
            if (!source.exists() || !source.isDirectory()) {
                call.reject("Source directory not found: " + source.getAbsolutePath());
                return;
            }

            File[] files = source.listFiles();
            if (files == null || files.length == 0) {
                call.reject("No files to export");
                return;
            }

            String safeTitle = title.replaceAll("[/\\\\:*?\"<>|]", "_").trim();
            if (safeTitle.isEmpty()) safeTitle = "Video";
            if (safeTitle.length() > 100) safeTitle = safeTitle.substring(0, 100);

            String destSubPath = "Bingo/" + safeTitle;
            int copied = 0;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();

                for (File file : files) {
                    if (!file.isFile()) continue;
                    String name = file.getName();
                    if (!name.endsWith(".ts") && !name.endsWith(".m3u8") && !name.endsWith(".vtt") && !name.endsWith(".mp4") && !name.endsWith(".bin")) continue;

                    String mimeType;
                    if (name.endsWith(".ts")) mimeType = "video/MP2T";
                    else if (name.endsWith(".m3u8")) mimeType = "application/vnd.apple.mpegurl";
                    else if (name.endsWith(".vtt")) mimeType = "text/vtt";
                    else if (name.endsWith(".mp4")) mimeType = "video/mp4";
                    else mimeType = "application/octet-stream";

                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, name);
                    values.put(MediaStore.Downloads.MIME_TYPE, mimeType);
                    values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + destSubPath);
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (uri != null) {
                        try (InputStream is = new FileInputStream(file);
                             OutputStream os = resolver.openOutputStream(uri)) {
                            byte[] buffer = new byte[8192];
                            int len;
                            while ((len = is.read(buffer)) != -1) {
                                os.write(buffer, 0, len);
                            }
                        }
                        values.clear();
                        values.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(uri, values, null, null);
                        copied++;
                    }
                }
            } else {
                File downloadDir = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                File destDir = new File(downloadDir, destSubPath);
                destDir.mkdirs();

                for (File file : files) {
                    if (!file.isFile()) continue;
                    String name = file.getName();
                    if (!name.endsWith(".ts") && !name.endsWith(".m3u8") && !name.endsWith(".vtt") && !name.endsWith(".mp4") && !name.endsWith(".bin")) continue;

                    File dest = new File(destDir, name);
                    try (InputStream is = new FileInputStream(file);
                         OutputStream os = new FileOutputStream(dest)) {
                        byte[] buffer = new byte[8192];
                        int len;
                        while ((len = is.read(buffer)) != -1) {
                            os.write(buffer, 0, len);
                        }
                    }
                    copied++;
                }
            }

            JSObject ret = new JSObject();
            ret.put("copied", copied);
            ret.put("path", destSubPath);
            call.resolve(ret);
        } catch (Exception e) {
            Log.e("NativePlayer", "exportToDownloads failed", e);
            call.reject("Failed to export to Downloads: " + e.getMessage());
        }
    }
}
