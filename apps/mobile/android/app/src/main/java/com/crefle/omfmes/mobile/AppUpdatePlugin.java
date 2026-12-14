package com.crefle.omfmes.mobile;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.provider.Settings;

import androidx.lifecycle.Lifecycle;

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
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String UPDATES_DIR = "updates";
    private static final String APK_SUFFIX = ".apk";
    private static final Pattern SHA256_HEX = Pattern.compile("[0-9a-fA-F]{64}");
    private static final int CONNECT_TIMEOUT_MS = 15_000;
    private static final int READ_TIMEOUT_MS = 30_000;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final AppUpdateInstallReceiver.Listener installListener = new AppUpdateInstallReceiver.Listener() {
        @Override
        public void onConfirmationRequired(int sessionId, Intent confirm) {
            showOrKeepConfirmation(sessionId, confirm);
        }

        @Override
        public void onInstallStatus(int sessionId, String status, String message) {
            AppUpdatePlugin.this.onInstallStatus(sessionId, status, message);
        }
    };
    private Intent pendingConfirm;
    private int pendingConfirmSessionId = -1;

    @Override
    public void load() {
        AppUpdateInstallReceiver.setListener(installListener);
    }

    @Override
    protected void handleOnResume() {
        Intent confirm = pendingConfirm;
        if (confirm != null) {
            clearPendingConfirm();
            getContext().startActivity(confirm);
        }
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
        if (url == null || sha256 == null || !SHA256_HEX.matcher(sha256).matches() || !(rawSize instanceof Number)) {
            call.reject("url, sha256 (64 hex) and sizeBytes are required");
            return;
        }
        long sizeBytes = ((Number) rawSize).longValue();
        worker.execute(() -> runDownload(call, url, token, sha256, sizeBytes));
    }

    private void runDownload(PluginCall call, String url, String token, String sha256, long sizeBytes) {
        File dir = updatesDir();
        File target = new File(dir, sha256.toLowerCase(Locale.ROOT) + APK_SUFFIX);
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
            deleteOthers(dir, saved);
            JSObject out = new JSObject();
            out.put("path", saved.getAbsolutePath());
            call.resolve(out);
        } catch (ReleaseDownload.Failure e) {
            call.reject(e.getMessage() != null ? e.getMessage() : e.code, e.code, e);
        } catch (IOException | RuntimeException e) {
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
        if (apk == null || !apk.isFile() || !apk.getName().endsWith(APK_SUFFIX) || !isInsideUpdatesDir(apk)) {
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
                try (InputStream in = new FileInputStream(apk); OutputStream out = session.openWrite(apk.getName(), 0, apk.length())) {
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
            JSObject result = new JSObject();
            result.put("sessionId", sessionId);
            call.resolve(result);
        } catch (IOException | RuntimeException e) {
            abandonQuietly(installer, sessionId);
            call.reject(e.getMessage() != null ? e.getMessage() : "install failed", e);
        }
    }

    private void showOrKeepConfirmation(int sessionId, Intent confirm) {
        boolean foreground = getActivity() != null
            && getActivity().getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED);
        if (foreground) {
            if (pendingConfirmSessionId == sessionId) {
                clearPendingConfirm();
            }
            getContext().startActivity(confirm);
        } else {
            pendingConfirm = confirm;
            pendingConfirmSessionId = sessionId;
        }
    }

    private void clearPendingConfirm() {
        pendingConfirm = null;
        pendingConfirmSessionId = -1;
    }

    private void onInstallStatus(int sessionId, String status, String message) {
        if (!"pending-user-action".equals(status) && sessionId == pendingConfirmSessionId) {
            clearPendingConfirm();
        }
        JSObject event = new JSObject();
        event.put("sessionId", sessionId);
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

    private static void abandonQuietly(PackageInstaller installer, int sessionId) {
        if (sessionId == -1) {
            return;
        }
        try {
            installer.abandonSession(sessionId);
        } catch (RuntimeException ignored) {
        }
    }

    private static void deleteOthers(File dir, File keep) {
        File[] files = dir.listFiles();
        if (files == null) {
            return;
        }
        for (File file : files) {
            if (!file.equals(keep)) {
                file.delete();
            }
        }
    }
}
