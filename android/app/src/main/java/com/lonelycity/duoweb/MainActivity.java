package com.lonelycity.duoweb;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // 必须在 super.onCreate 之前安装：显示启动图并把主题切到 AppTheme.NoActionBar
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        if (bridge == null) {
            return;
        }
        WebView webView = bridge.getWebView();
        if (webView == null) {
            return;
        }

        // 暴露给本地看板页面的原生桥（导出 JSON 等）
        webView.addJavascriptInterface(new DuoBridge(this), "DuoAndroid");

        // 返回键：先让页面关闭弹窗；否则交给 WebView 历史；最后退到后台而不杀进程
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                handleBack();
            }
        });
    }

    private void handleBack() {
        WebView webView = bridge != null ? bridge.getWebView() : null;
        if (webView == null) {
            finish();
            return;
        }
        webView.evaluateJavascript(
            "(function(){try{if(typeof window.__duoBack==='function'){return window.__duoBack()===true;}}catch(e){}return false;})()",
            value -> {
                if ("true".equals(value)) {
                    return;
                }
                if (webView.canGoBack()) {
                    webView.goBack();
                } else {
                    moveTaskToBack(true);
                }
            }
        );
    }
}
