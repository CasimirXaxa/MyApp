package com.karyaflow.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Context;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;

/**
 * KaryaFlow Android shell.
 * A thin WebView that opens the user's self-hosted KaryaFlow URL.
 * DOM storage is enabled so the PWA's localStorage settings persist.
 * No lambdas / Java-8 desugaring, so it builds with the classic dx toolchain.
 */
public class MainActivity extends Activity {

    private WebView web;
    private SharedPreferences prefs;
    private static final String KEY_URL = "server_url";

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = getSharedPreferences("karyaflow", Context.MODE_PRIVATE);

        web = new WebView(this);
        setContentView(web);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());

        String url = prefs.getString(KEY_URL, null);
        if (url == null || url.length() == 0) {
            askUrl(true);
        } else {
            web.loadUrl(url);
        }
    }

    private void askUrl(final boolean first) {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setHint("http://192.168.1.50:8080");
        input.setText(prefs.getString(KEY_URL, ""));

        AlertDialog.Builder b = new AlertDialog.Builder(this);
        b.setTitle("KaryaFlow server URL");
        b.setMessage("Enter the address where your KaryaFlow app is served (your Caddy/n8n host).");
        b.setView(input);
        b.setCancelable(!first);
        b.setPositiveButton("Save", new DialogInterface.OnClickListener() {
            public void onClick(DialogInterface d, int which) {
                String u = input.getText().toString().trim();
                if (u.length() > 0) {
                    if (!u.startsWith("http://") && !u.startsWith("https://")) {
                        u = "http://" + u;
                    }
                    prefs.edit().putString(KEY_URL, u).apply();
                    web.loadUrl(u);
                }
            }
        });
        if (!first) {
            b.setNegativeButton("Cancel", null);
        }
        b.show();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Change server URL");
        menu.add(0, 2, 0, "Reload");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        int id = item.getItemId();
        if (id == 1) { askUrl(false); return true; }
        if (id == 2) { if (web != null) web.reload(); return true; }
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
