package com.crefle.omfmes.mobile;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    private SplashScreenViewProvider splash;
    private boolean pageDrawn = false;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this).setOnExitAnimationListener(view -> {
            splash = view;
            removeSplashWhenPageDrawn();
        });
        bridgeBuilder.addWebViewListener(new WebViewListener() {
            @Override
            public void onPageLoaded(WebView webView) {
                webView.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) {
                        pageDrawn = true;
                        removeSplashWhenPageDrawn();
                    }
                });
            }
        });
        registerPlugin(LocalNetworkPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
    }

    private void removeSplashWhenPageDrawn() {
        if (splash == null || !pageDrawn) return;
        splash.remove();
        splash = null;
    }
}
