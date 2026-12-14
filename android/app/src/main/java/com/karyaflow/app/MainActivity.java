package com.karyaflow.app;

import android.app.Activity;
import android.os.Bundle;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * KaryaFlow offline-bundled Android app.
 *
 * The whole web UI ships inside the APK (assets/frontend/) and loads from
 * file:///android_asset/frontend/index.html — so the app shell works with no
 * server at all. You point it at your n8n/Caddy host inside the app's own
 * Settings tab (n8n base URL + API key); those API calls go cross-origin, which
 * is allowed by enabling universal file access here and by the CORS headers
 * Caddy adds to /api and /webhook.
 *
 * No lambdas / Java-8 desugaring, so it also builds with the classic dx toolchain.
 */
public class MainActivity extends Activity {

    private WebView web;
    private static final String INDEX = "file:///android_asset/frontend/index.html";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        // Bundled page lives on file://; allow it to reach the remote n8n host.
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());

        if (state != null) {
            web.restoreState(state);
        } else {
            web.loadUrl(INDEX);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (web != null) web.saveState(out);
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Reload");
        menu.add(0, 2, 0, "Home");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        int id = item.getItemId();
        if (id == 1) { if (web != null) web.reload(); return true; }
        if (id == 2) { if (web != null) web.loadUrl(INDEX); return true; }
        return super.onOptionsItemSelected(item);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
