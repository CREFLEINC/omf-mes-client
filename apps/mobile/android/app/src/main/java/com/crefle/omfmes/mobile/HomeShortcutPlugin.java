package com.crefle.omfmes.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.drawable.Icon;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "HomeShortcut")
public class HomeShortcutPlugin extends Plugin {

    static final String SHORTCUT_ID = "open-app";
    static final String REQUESTED = "requested";
    static final String UNSUPPORTED = "unsupported";
    static final String ALREADY_PINNED = "already-pinned";
    static final String FAILED = "failed";

    interface Pinning {
        boolean supported();

        List<String> pinnedIds();

        boolean requestPin();
    }

    static String requestIfNeeded(Pinning pinning) {
        try {
            if (!pinning.supported()) {
                return UNSUPPORTED;
            }
            if (pinning.pinnedIds().contains(SHORTCUT_ID)) {
                return ALREADY_PINNED;
            }
            return pinning.requestPin() ? REQUESTED : UNSUPPORTED;
        } catch (RuntimeException e) {
            return FAILED;
        }
    }

    @PluginMethod
    public void requestHomeShortcut(PluginCall call) {
        Context context = getContext();
        ShortcutManager shortcuts = context.getSystemService(ShortcutManager.class);
        String outcome = shortcuts == null ? UNSUPPORTED : requestIfNeeded(new LauncherPinning(context, shortcuts));
        JSObject result = new JSObject();
        result.put("requested", REQUESTED.equals(outcome));
        if (!REQUESTED.equals(outcome)) {
            result.put("reason", outcome);
        }
        call.resolve(result);
    }

    private static final class LauncherPinning implements Pinning {

        private final Context context;
        private final ShortcutManager shortcuts;

        LauncherPinning(Context context, ShortcutManager shortcuts) {
            this.context = context;
            this.shortcuts = shortcuts;
        }

        @Override
        public boolean supported() {
            return shortcuts.isRequestPinShortcutSupported();
        }

        @Override
        public List<String> pinnedIds() {
            List<String> ids = new ArrayList<>();
            for (ShortcutInfo info : shortcuts.getPinnedShortcuts()) {
                ids.add(info.getId());
            }
            return ids;
        }

        @Override
        public boolean requestPin() {
            Intent open = new Intent(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setClass(context, MainActivity.class);
            CharSequence label = context.getApplicationInfo().loadLabel(context.getPackageManager());
            ShortcutInfo shortcut = new ShortcutInfo.Builder(context, SHORTCUT_ID)
                .setShortLabel(label)
                .setIcon(Icon.createWithResource(context, R.mipmap.ic_launcher))
                .setIntent(open)
                .build();
            return shortcuts.requestPinShortcut(shortcut, null);
        }
    }
}
