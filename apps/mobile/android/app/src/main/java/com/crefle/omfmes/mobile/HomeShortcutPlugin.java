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

    static boolean shouldRequest(boolean supported, List<String> pinnedIds) {
        return supported && !pinnedIds.contains(SHORTCUT_ID);
    }

    @PluginMethod
    public void requestHomeShortcut(PluginCall call) {
        Context context = getContext();
        ShortcutManager shortcuts = context.getSystemService(ShortcutManager.class);
        boolean requested = false;
        if (shortcuts != null && shouldRequest(shortcuts.isRequestPinShortcutSupported(), pinnedIds(shortcuts))) {
            requested = shortcuts.requestPinShortcut(openAppShortcut(context), null);
        }
        JSObject result = new JSObject();
        result.put("requested", requested);
        call.resolve(result);
    }

    private static List<String> pinnedIds(ShortcutManager shortcuts) {
        List<String> ids = new ArrayList<>();
        for (ShortcutInfo info : shortcuts.getPinnedShortcuts()) {
            ids.add(info.getId());
        }
        return ids;
    }

    private static ShortcutInfo openAppShortcut(Context context) {
        Intent open = new Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER)
            .setClass(context, MainActivity.class);
        CharSequence label = context.getApplicationInfo().loadLabel(context.getPackageManager());
        return new ShortcutInfo.Builder(context, SHORTCUT_ID)
            .setShortLabel(label)
            .setIcon(Icon.createWithResource(context, R.mipmap.ic_launcher))
            .setIntent(open)
            .build();
    }
}
