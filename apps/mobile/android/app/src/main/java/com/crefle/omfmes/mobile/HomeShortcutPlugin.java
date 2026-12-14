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

    interface Pinning {
        boolean supported();

        List<String> pinnedIds();

        boolean requestPin();
    }

    static boolean shouldRequest(boolean supported, List<String> pinnedIds) {
        return supported && !pinnedIds.contains(SHORTCUT_ID);
    }

    static boolean requestIfNeeded(Pinning pinning) {
        try {
            return shouldRequest(pinning.supported(), pinning.pinnedIds()) && pinning.requestPin();
        } catch (RuntimeException e) {
            return false;
        }
    }

    @PluginMethod
    public void requestHomeShortcut(PluginCall call) {
        Context context = getContext();
        ShortcutManager shortcuts = context.getSystemService(ShortcutManager.class);
        boolean requested = shortcuts != null && requestIfNeeded(new LauncherPinning(context, shortcuts));
        JSObject result = new JSObject();
        result.put("requested", requested);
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
