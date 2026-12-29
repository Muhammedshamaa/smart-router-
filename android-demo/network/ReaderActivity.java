package com.muhammedshamaa.smartrouter.demo;

import android.app.Activity;
import android.app.AlertDialog;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.*;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.IOException;
import org.json.JSONTokener;

/** Private process with no Capacitor bridge. The router owns its login form. */
public final class ReaderActivity extends Activity {
    private static final String HOST = "192.168.1.1";
    private static final String ROOT = "http://" + HOST + "/";
    private static boolean configured;
    private ConnectivityManager manager;
    private WebView page;
    private boolean ar;
    private TextView status;
    private String diagnostic = "";
    private final java.util.concurrent.atomic.AtomicInteger posts = new java.util.concurrent.atomic.AtomicInteger();
    private boolean buttonSeen;
    private boolean scriptError;
    private int generation;
    private String probe;
    private final Runnable inspect = new Runnable() {
        @Override public void run() {
            if (closing || isFinishing() || page.getUrl() == null || !allowed(Uri.parse(page.getUrl()))) return;
            int document = generation;
            page.evaluateJavascript(probe, raw -> {
                if (document != generation || closing || isFinishing()) return;
                if (raw == null || !raw.matches("[0-7]")) { report("SCRIPT"); return; }
                int flags = Integer.parseInt(raw);
                buttonSeen |= (flags & 1) != 0;
                scriptError |= (flags & 2) != 0;
                String state = (flags & 4) != 0 ? "LOGIN" : "PAGE";
                status.setText("V3 · " + state + (buttonSeen ? " · TAP" : "")
                        + " · POST " + posts.get() + (scriptError && !diagnostic.contains(" · JS") ? " · JS" : "") + diagnostic);
                if ((flags & 4) != 0) page.postDelayed(this, 900);
            });
        }
    };
    private boolean listening;
    private volatile boolean closing;

    private LocalNetworkPlugin.Snapshot route() {
        LocalNetworkPlugin.Snapshot s = LocalNetworkPlugin.snapshot(manager);
        return s.network != null && s.network.getNetworkHandle() == getIntent().getLongExtra("network",-1)
            && HOST.equals(s.gateway.getHostAddress()) && s.phone.equals(getIntent().getStringExtra("phone")) ? s : null;
    }

    private final ConnectivityManager.NetworkCallback observer = new ConnectivityManager.NetworkCallback() {
        private void verify() { runOnUiThread(() -> { if (!closing && route() == null) finish(); }); }
        @Override public void onAvailable(Network n) { verify(); }
        @Override public void onLost(Network n) { verify(); }
        @Override public void onLinkPropertiesChanged(Network n, android.net.LinkProperties p) { verify(); }
        @Override public void onCapabilitiesChanged(Network n, android.net.NetworkCapabilities c) { verify(); }
    };

    private boolean allowed(Uri url) {
        return !closing && "http".equals(url.getScheme()) && (HOST.equals(url.getEncodedAuthority()) || (HOST + ":80").equals(url.getEncodedAuthority()));
    }

    // Never display or log URLs, form values, console text, tokens or request bodies.
    private void report(String code) {
        runOnUiThread(() -> {
            if (closing || status == null) return;
            if (code.equals("JS")) scriptError = true;
            if (diagnostic.contains(" · " + code) || diagnostic.length() > 32) return;
            diagnostic += " · " + code;
            status.append(" · " + code);
        });
    }

    private boolean routerDialog(String url, String message, JsResult result, boolean confirm) {
        if (closing || isFinishing() || url == null || !allowed(Uri.parse(url)) || route() == null) {
            result.cancel();
            return true;
        }
        AlertDialog.Builder builder = new AlertDialog.Builder(this)
            .setTitle(ar ? "رسالة من صفحة الراوتر" : "Router page message")
            .setMessage(message)
            .setPositiveButton(android.R.string.ok, (d, i) -> result.confirm())
            .setOnCancelListener(d -> result.cancel());
        if (confirm) builder.setNegativeButton(android.R.string.cancel, (d, i) -> result.cancel());
        AlertDialog dialog = builder.create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
        return true;
    }

    private final WebChromeClient chrome = new WebChromeClient() {
        @Override public boolean onJsAlert(WebView v, String url, String msg, JsResult result) {
            return routerDialog(url, msg, result, false);
        }
        @Override public boolean onJsConfirm(WebView v, String url, String msg, JsResult result) {
            return routerDialog(url, msg, result, true);
        }
        @Override public boolean onJsPrompt(WebView v, String url, String msg, String initial, JsPromptResult result) {
            result.cancel();
            report("PROMPT");
            return true;
        }
        @Override public boolean onConsoleMessage(ConsoleMessage event) {
            if (event.messageLevel() == ConsoleMessage.MessageLevel.ERROR) report("JS");
            return true;
        }
    };

    // A form may target an empty child frame. Never allow a blank top-level navigation.
    private boolean blankChild(WebResourceRequest request) {
        return !closing && !request.isForMainFrame() && "about:blank".equals(request.getUrl().toString());
    }

    private final WebViewClient client = new WebViewClient() {
        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (blankChild(request)) return false;
            boolean blocked = !allowed(request.getUrl()) || route() == null;
            if (blocked) report("NAV");
            return blocked;
        }
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            if (blankChild(request)) return null;
            if (allowed(request.getUrl()) && route() != null) {
                if ("POST".equals(request.getMethod())) posts.incrementAndGet();
                return null;
            }
            report("BLOCKED");
            return new WebResourceResponse("text/plain","UTF-8",null);
        }
        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            generation++;
            view.removeCallbacks(inspect);
            if (!allowed(Uri.parse(url)) || route() == null) finish();
        }
        @Override public void onPageFinished(WebView view, String url) {
            view.removeCallbacks(inspect);
            if (!closing && allowed(Uri.parse(url))) view.post(inspect);
        }
        @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse response) {
            if (!"/favicon.ico".equals(req.getUrl().getPath())) report("HTTP " + response.getStatusCode());
        }
        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (!request.isForMainFrame()) report("NET " + error.getErrorCode());
            if (request.isForMainFrame() && !closing) {
                Toast.makeText(ReaderActivity.this, ar ? "تعذر فتح صفحة الراوتر" : "Cannot open router", Toast.LENGTH_LONG).show();
                finish();
            }
        }
    };

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        ar = getIntent().getBooleanExtra("arabic", true);
        manager = getSystemService(ConnectivityManager.class);
        try {
            LocalNetworkPlugin.Snapshot current = route();
            if (current == null || !manager.bindProcessToNetwork(current.network)) { finish(); return; }
            manager.registerDefaultNetworkCallback(observer);
            listening = true;
            if (!configured) {
                WebView.setDataDirectorySuffix("router");
                configured = true;
            }
            WebView.setWebContentsDebuggingEnabled(false);
            try (BufferedReader source = new BufferedReader(new InputStreamReader(getAssets().open("pageState.js"),"UTF-8"))) {
                StringBuilder js = new StringBuilder();
                String line;
                while ((line = source.readLine()) != null) js.append(line).append('\n');
                probe = js.toString();
            } catch (IOException missing) { finish(); return; }
            page = new WebView(this);
            page.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
            page.setSaveEnabled(false);
            WebSettings settings = page.getSettings();
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            WebStorage.getInstance().deleteAllData();
            page.setWebChromeClient(chrome);
            settings.setUseWideViewPort(true);
            settings.setLoadWithOverviewMode(true);
            settings.setBuiltInZoomControls(true);
            settings.setDisplayZoomControls(false);
            page.setWebViewClient(client);
            CookieManager.getInstance().setAcceptThirdPartyCookies(page,false);
            LinearLayout root = new LinearLayout(this);
            root.setOrientation(LinearLayout.VERTICAL);
            root.setFitsSystemWindows(true);
            TextView note = new TextView(this);
            note.setPadding(24,12,24,12);
            note.setText(ar ? "HTTP غير مشفر · 192.168.1.1\nسجّل الدخول أولًا ثم افتح Traffic Monitor أو Status."
                            : "Unencrypted HTTP · 192.168.1.1\nSign in first, then open Traffic Monitor or Status.");
            root.addView(note);
            LinearLayout actions = new LinearLayout(this);
            Button read = new Button(this);
            read.setText(ar ? "اقرأ الجدول الظاهر" : "Read visible table");
            read.setOnClickListener(v -> readTable());
            actions.addView(read,new LinearLayout.LayoutParams(0,-2,1));
            Button zoom = new Button(this);
            zoom.setText(ar ? "تكبير" : "Zoom");
            zoom.setOnClickListener(v -> page.zoomBy(1.6f));
            actions.addView(zoom);
            Button close = new Button(this);
            close.setText(ar ? "إغلاق" : "Close");
            close.setOnClickListener(v -> finish());
            actions.addView(close);
            root.addView(actions);
            status = new TextView(this);
            status.setPadding(24, 0, 24, 0);
            status.setText(ar ? "القارئ ٣ · جارٍ فتح الصفحة" : "Reader 3 · Loading");
            root.addView(status);
            root.addView(page,new LinearLayout.LayoutParams(-1,0,1));
            setContentView(root);
            CookieManager.getInstance().removeAllCookies(done -> {
                if (!closing && route() != null) page.loadUrl(ROOT);
                else finish();
            });
        } catch (RuntimeException error) { finish(); }
    }

    private void readTable() {
        if (closing || route() == null) { finish(); return; }
        if (page.getUrl() == null || !allowed(Uri.parse(page.getUrl()))) return;
        try (BufferedReader source = new BufferedReader(new InputStreamReader(getAssets().open("reader.js"),"UTF-8"))) {
            StringBuilder script = new StringBuilder();
            String line;
            while ((line = source.readLine()) != null) script.append(line).append('\n');
            page.evaluateJavascript(script.toString(), raw -> {
                if (closing || isFinishing() || route() == null) return;
                String result = "";
                try {
                    Object value = new JSONTokener(raw).nextValue();
                    if (value instanceof String && ((String)value).length() <= 20000) result = (String)value;
                } catch (Exception ignored) { /* never log page content */ }
                if (result.isEmpty()) result = ar ? "لم أجد جدولًا مدعومًا. افتح Traffic Monitor أو Status وانتظر ظهور الأرقام."
                    : "No supported rows. Open Traffic Monitor or Status and wait for the numbers.";
                AlertDialog dialog = new AlertDialog.Builder(this)
                    .setTitle(ar ? "لقطة من الصفحة · ↑ رفع ↓ تنزيل Σ استهلاك" : "Snapshot · ↑ up ↓ down Σ usage")
                    .setMessage(result).setPositiveButton(android.R.string.ok,null).create();
                dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                dialog.show();
            });
        } catch (IOException error) { finish(); }
    }

    @Override protected void onPause() {
        closing = true;
        if (page != null) {
            page.removeCallbacks(inspect);
            page.stopLoading();
            page.onPause();
            page.clearHistory();
            page.clearCache(true);
            CookieManager.getInstance().removeAllCookies(null);
            WebStorage.getInstance().deleteAllData();
        }
        super.onPause();
        finish();
    }

    @Override protected void onDestroy() {
        closing = true;
        if (listening) manager.unregisterNetworkCallback(observer);
        if (page != null) {
            if (page.getParent() != null) ((android.view.ViewGroup)page.getParent()).removeView(page);
            page.destroy();
        }
        super.onDestroy();
    }
}
