package com.lonelycity.duoweb;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * 暴露给看板页面的原生桥：window.DuoAndroid.saveJson(filename, text)
 * Android 10+ 直接写入“下载/多分宝破解”；旧系统或失败时回退到系统分享面板。
 */
public class DuoBridge {

    private static final String EXPORT_FOLDER = "多分宝破解";

    private final MainActivity activity;

    DuoBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void saveJson(final String filename, final String content) {
        final String safeName = sanitizeFilename(filename);
        final String data = content == null ? "{}" : content;
        new Thread(() -> {
            boolean saved = false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                saved = saveToDownloads(safeName, data);
            }
            if (saved) {
                toast("已保存到 下载/" + EXPORT_FOLDER + "/" + safeName);
                return;
            }
            shareFallback(safeName, data);
        }, "duo-export").start();
    }

    private String sanitizeFilename(String raw) {
        String value = raw == null ? "" : raw.trim();
        value = value.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "-");
        if (value.isEmpty()) {
            value = "duo-report";
        }
        if (!value.toLowerCase().endsWith(".json")) {
            value = value + ".json";
        }
        if (value.length() > 100) {
            value = value.substring(0, 95) + ".json";
        }
        return value;
    }

    private boolean saveToDownloads(String filename, String content) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return false;
        }
        Uri uri = null;
        OutputStream out = null;
        try {
            ContentResolver resolver = activity.getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.Downloads.DISPLAY_NAME, filename);
            values.put(MediaStore.Downloads.MIME_TYPE, "application/json");
            values.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + EXPORT_FOLDER);
            values.put(MediaStore.Downloads.IS_PENDING, 1);
            uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
            if (uri == null) {
                return false;
            }
            out = resolver.openOutputStream(uri);
            if (out == null) {
                throw new IllegalStateException("empty output stream");
            }
            out.write(content.getBytes(StandardCharsets.UTF_8));
            out.flush();
            out.close();
            out = null;
            ContentValues done = new ContentValues();
            done.put(MediaStore.Downloads.IS_PENDING, 0);
            resolver.update(uri, done, null, null);
            return true;
        } catch (Exception e) {
            if (out != null) {
                try {
                    out.close();
                } catch (Exception ignored) {
                }
            }
            if (uri != null) {
                try {
                    activity.getContentResolver().delete(uri, null, null);
                } catch (Exception ignored) {
                }
            }
            return false;
        }
    }

    private void shareFallback(String filename, String content) {
        try {
            File baseDir = activity.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
            if (baseDir == null) {
                baseDir = activity.getCacheDir();
            }
            File dir = new File(baseDir, "exports");
            if (!dir.exists() && !dir.mkdirs()) {
                throw new IllegalStateException("unable to create export directory");
            }
            File file = new File(dir, filename);
            try (FileOutputStream fos = new FileOutputStream(file)) {
                fos.write(content.getBytes(StandardCharsets.UTF_8));
            }
            final Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file);
            activity.runOnUiThread(() -> {
                try {
                    Intent send = new Intent(Intent.ACTION_SEND);
                    send.setType("application/json");
                    send.putExtra(Intent.EXTRA_STREAM, uri);
                    send.putExtra(Intent.EXTRA_SUBJECT, filename);
                    send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    activity.startActivity(Intent.createChooser(send, "保存或分享导出文件"));
                } catch (Exception e) {
                    toast("导出失败：无法打开系统分享");
                }
            });
        } catch (Exception e) {
            toast("导出失败，请重试");
        }
    }

    private void toast(final String message) {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                Toast.makeText(activity, message, Toast.LENGTH_LONG).show();
            }
        });
    }
}
