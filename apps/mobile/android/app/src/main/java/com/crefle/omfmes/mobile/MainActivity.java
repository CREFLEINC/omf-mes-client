package com.crefle.omfmes.mobile;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(LocalNetworkPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        registerPlugin(HomeShortcutPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
