package com.crefle.omfmes.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;

public class AppUpdateInstallReceiver extends BroadcastReceiver {

    interface Listener {
        void onConfirmationRequired(int sessionId, Intent confirm);

        void onInstallStatus(int sessionId, String status, String message);
    }

    private static volatile Listener listener;

    static void setListener(Listener next) {
        listener = next;
    }

    static void clearListener(Listener current) {
        if (listener == current) {
            listener = null;
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        String message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
        int sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1);
        switch (status) {
            case PackageInstaller.STATUS_PENDING_USER_ACTION:
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                if (confirm == null) {
                    notify(sessionId, "failure", "missing confirmation intent");
                    return;
                }
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                Listener current = listener;
                if (current != null) {
                    current.onConfirmationRequired(sessionId, confirm);
                } else {
                    context.startActivity(confirm);
                }
                notify(sessionId, "pending-user-action", null);
                return;
            case PackageInstaller.STATUS_SUCCESS:
                notify(sessionId, "success", null);
                return;
            default:
                notify(sessionId, "failure", message != null ? message : "status " + status);
        }
    }

    private static void notify(int sessionId, String status, String message) {
        Listener current = listener;
        if (current != null) {
            current.onInstallStatus(sessionId, status, message);
        }
    }
}
