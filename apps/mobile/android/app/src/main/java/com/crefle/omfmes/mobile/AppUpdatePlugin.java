package com.crefle.omfmes.mobile;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String UPDATES_DIR = "updates";
    private static final String APK_NAME = "update.apk";
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 30_000;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AppUpdateInstallReceiver.Listener installListener = this::onInstallStatus;

    @Override
    public void load() {
        AppUpdateInstallReceiver.setListener(installListener);
    }

    @Override
    protected void handleOnDestroy() {
        AppUpdateInstallReceiver.clearListener(installListener);
        worker.shutdownNow();
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        String token = call.getString("token");
        String sha256 = call.getString("sha256");
        Object rawSize = call.getData().opt("sizeBytes");
        if (url == null || sha256 == null || !(rawSize instanceof Number)) {
            call.reject("url, sha256 and sizeBytes are required");
            return;
        }
        long sizeBytes = ((Number) rawSize).longValue();
        worker.execute(() -> runDownload(call, url, token, sha256, sizeBytes));
    }

    private void runDownload(PluginCall call, String url, String token, String sha256, long sizeBytes) {
        File dir = updatesDir();
        clear(dir);
        File target = new File(dir, APK_NAME);
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(url).openConnection();
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            if (token != null && !token.isEmpty()) {
                connection.setRequestProperty("Authorization", "Bearer " + token);
            }
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) {
                call.reject("download failed with HTTP " + status, "HTTP_" + status);
                return;
            }
            File saved = ReleaseDownload.save(connection.getInputStream(), target, sha256, sizeBytes, this::onProgress);
            JSObject out = new JSObject();
            out.put("path", saved.getAbsolutePath());
            call.resolve(out);
        } catch (ReleaseDownload.Failure e) {
            call.reject(e.getMessage() != null ? e.getMessage() : e.code, e.code, e);
        } catch (IOException | RuntimeException e) {
            target.delete();
            call.reject(e.getMessage() != null ? e.getMessage() : ReleaseDownload.NETWORK, ReleaseDownload.NETWORK, e);
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    private void onProgress(long receivedBytes, long totalBytes) {
        JSObject event = new JSObject();
        event.put("receivedBytes", receivedBytes);
        event.put("totalBytes", totalBytes);
        notifyListeners("downloadProgress", event);
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject out = new JSObject();
        out.put("allowed", getContext().getPackageManager().canRequestPackageInstalls());
        call.resolve(out);
    }

    @PluginMethod
    public void openInstallPermissionSettings(PluginCall call) {
        Context context = getContext();
        Intent intent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + context.getPackageName()));
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        context.startActivity(intent);
        call.resolve();
    }

    @PluginMethod
    public void install(PluginCall call) {
        String path = call.getString("path");
        File apk = path != null ? new File(path) : null;
        if (apk == null || !apk.isFile() || !isInsideUpdatesDir(apk)) {
            call.reject("path must be a downloaded update");
            return;
        }
        worker.execute(() -> runInstall(call, apk));
    }

    private void runInstall(PluginCall call, File apk) {
        Context context = getContext();
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        params.setSize(apk.length());
        params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int sessionId = -1;
        try {
            sessionId = installer.createSession(params);
            try (PackageInstaller.Session session = installer.openSession(sessionId)) {
                try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite(APK_NAME, 0, apk.length())) {
                    byte[] buffer = new byte[64 * 1024];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        out.write(buffer, 0, n);
                    }
                    session.fsync(out);
                }
                Intent callback = new Intent(context, AppUpdateInstallReceiver.class);
                PendingIntent pending = PendingIntent.getBroadcast(
                    context,
                    sessionId,
                    callback,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE
                );
                session.commit(pending.getIntentSender());
            }
            call.resolve();
        } catch (IOException | RuntimeException e) {
            if (sessionId != -1) {
                installer.abandonSession(sessionId);
            }
            call.reject(e.getMessage() != null ? e.getMessage() : "install failed", e);
        }
    }

    private void onInstallStatus(String status, String message) {
        JSObject event = new JSObject();
        event.put("status", status);
        if (message != null) {
            event.put("message", message);
        }
        notifyListeners("installStatus", event);
    }

    private File updatesDir() {
        return new File(getContext().getCacheDir(), UPDATES_DIR);
    }

    private boolean isInsideUpdatesDir(File file) {
        try {
            return file.getCanonicalFile().getParentFile().equals(updatesDir().getCanonicalFile());
        } catch (IOException e) {
            return false;
        }
    }

    private static void clear(File dir) {
        File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        for (File file : files) {
            file.delete();
        }
    }
}
