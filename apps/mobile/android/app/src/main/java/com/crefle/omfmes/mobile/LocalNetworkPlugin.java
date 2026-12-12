package com.crefle.omfmes.mobile;

import android.Manifest;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

@CapacitorPlugin(
    name = "LocalNetwork",
    permissions = { @Permission(alias = LocalNetworkPlugin.ALIAS, strings = { Manifest.permission.ACCESS_LOCAL_NETWORK }) }
)
public class LocalNetworkPlugin extends Plugin {

    static final String ALIAS = "localNetwork";

    private static final int LOCAL_NETWORK_PERMISSION_SDK = 37;

    @Override
    @PluginMethod
    public void checkPermissions(PluginCall call) {
        call.resolve(result(currentState()));
    }

    @Override
    @PluginMethod
    public void requestPermissions(PluginCall call) {
        if (!isEnforced() || getPermissionState(ALIAS) == PermissionState.GRANTED) {
            call.resolve(result(currentState()));
            return;
        }
        requestPermissionForAlias(ALIAS, call, "onPermissionResult");
    }

    @PermissionCallback
    private void onPermissionResult(PluginCall call) {
        call.resolve(result(currentState()));
    }

    private boolean isEnforced() {
        return Build.VERSION.SDK_INT >= LOCAL_NETWORK_PERMISSION_SDK;
    }

    private PermissionState currentState() {
        return isEnforced() ? getPermissionState(ALIAS) : PermissionState.GRANTED;
    }

    private static JSObject result(PermissionState state) {
        JSObject out = new JSObject();
        out.put(ALIAS, state.toString());
        return out;
    }
}
