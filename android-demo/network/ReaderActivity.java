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
import android.util.Base64;
import java.nio.charset.StandardCharsets;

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
    private WebView dashboard;
    private LocalLedger ledger;
    private boolean ready;
    private boolean busy;
    private String reader;
    private String navigate;
    private Button toggle;
    private boolean entered;
    private int navigation;
    private int activeTable;
    private boolean disconnected;
    private int refreshSeconds;
    private Button interval;
    private Button refresh;
    private LinearLayout refreshBar;
    private String loginProbe;
    private boolean openingFromSample;

    private String[] intervals() {
        return ar ? new String[]{"يدوي فقط","كل ١٥ ثانية","كل ٣٠ ثانية","كل دقيقة","كل ٥ دقائق","كل ١٥ دقيقة"}
                  : new String[]{"Manual only","Every 15 seconds","Every 30 seconds","Every minute","Every 5 minutes","Every 15 minutes"};
    }

    private void updateInterval() {
        interval.setText((ar ? "التحديث · " : "Refresh · ") + intervals()[RefreshPolicy.index(refreshSeconds)] + " ▾");
    }

    private void chooseInterval() {
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(ar ? "فترة تحديث لوحة المتابعة" : "Dashboard refresh interval")
            .setSingleChoiceItems(intervals(), RefreshPolicy.index(refreshSeconds), (d, index) -> {
                refreshSeconds = RefreshPolicy.seconds(index);
                getSharedPreferences("dashboard", MODE_PRIVATE).edit().putInt("seconds", refreshSeconds).apply();
                updateInterval();
                scheduleNext();
                d.dismiss();
            }).setNegativeButton(android.R.string.cancel,null).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }

    private void scheduleNext() {
        page.removeCallbacks(sample);
        if (paused || closing || isFinishing()) return;
        long delay = RefreshPolicy.delay(refreshSeconds, dashboard.getVisibility() == View.VISIBLE);
        if (delay > 0) page.postDelayed(sample, delay);
        else if (!entered && dashboard.getVisibility() != View.VISIBLE) page.postDelayed(sample, 1700);
    }

    private void requestSample() {
        page.removeCallbacks(sample);
        page.post(sample);
    }


    private void disconnect() {
        if (closing || disconnected) return;
        disconnected = true;
        clearSession();
        Toast.makeText(this, ar ? "تغيرت الشبكة. أعد اختبار الاتصال." : "Network changed. Check your connection again.", Toast.LENGTH_LONG).show();
        finish();
    }

    private void session(String raw) {
        activeTable = 0;
        if (raw == null || raw.length() > 64000) return;
        try {
            org.json.JSONObject data = new org.json.JSONObject(raw);
            if (data.optBoolean("login")) {
                navigation++;
                if (entered) Toast.makeText(this, ar ? "سجّل الدخول مجدداً" : "Sign in again", Toast.LENGTH_SHORT).show();
                entered = false;
                if (dashboard.getVisibility() == View.VISIBLE) toggle.performClick();
                return;
            }
            if (data.optJSONArray("devices") != null && data.getJSONArray("devices").length() > 0) activeTable |= 1;
            if (data.optJSONArray("line") != null && data.getJSONArray("line").length() > 0) activeTable |= 2;
            if (!managing && !entered && (activeTable != 0 || data.optBoolean("signedIn"))) {
                entered = true;
                if (dashboard.getVisibility() != View.VISIBLE) {
                    openingFromSample = true;
                    toggle.performClick();
                    openingFromSample = false;
                }
            }
        } catch (org.json.JSONException ignored) { /* Not a recognized table. */ }
    }

    private boolean managing;
    private void manage(String target) {
        String phone = getIntent().getStringExtra("phone");
        String help = "access".equals(target)
                ? (ar ? "الحظر وفك الحظر من Access Control. لا تحظر هاتف الإدارة. تجنب تغيير وضع القائمة." :
                        "Use Access Control to block or unblock. Do not block this phone or change the list mode.")
                : (ar ? "حدّد أولوية الجهاز من QoS. الأولوية لا تضمن حد سرعة ثابتًا." :
                        "Choose device priority in QoS. Priority does not guarantee a fixed cap.");
        AlertDialog dialog = new AlertDialog.Builder(this)
            .setTitle(ar ? "إعدادات الراوتر الفعلية" : "Live router settings")
            .setMessage(help + "\n" + (ar ? "عنوان هاتفك · " : "Your phone · ") + phone +
                (ar ? "\nطابق الجهاز قبل أي تغيير. التطبيق يفتح القائمة فقط." : "\nVerify the target. The app only opens the menu."))
            .setNegativeButton(android.R.string.cancel,null)
            .setPositiveButton(ar ? "فتح القائمة" : "Open menu",(d,i)->{
                if (closing || route()==null) return;
                if (dashboard.getVisibility()==View.VISIBLE) toggle.performClick();
                managing=true;
                status.setText((ar ? "هاتف الإدارة · " : "Admin phone · ") + phone);
                shortcut(target,++navigation,6,"");
            }).create();
        dialog.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        dialog.show();
    }

    private void shortcut(String target, int token, int tries, String visited) {
        if (paused || closing || isFinishing() || navigation != token) return;
        if (route() == null) { disconnect(); return; }
        if (!managing && (activeTable & ("traffic".equals(target) ? 1 : 2)) != 0) return;
        if (tries == 0) {
            if (managing) {
                status.setText("access".equals(target) ? "Advanced › Security › Access Control" : "Advanced › QoS");
                return;
            }
            if (dashboard.getVisibility() == View.VISIBLE) toggle.performClick();
            String reason = visited.contains("done") ? "TABLE" : visited.contains("System Tools") ? "TOOLS" :
                visited.contains("Advanced") ? "ADV" : "MENU";
            status.setText((ar ? "افتح الجدول يدويًا · " : "Open table manually · ") + reason);
            Toast.makeText(this, ar ? "افتح الجدول يدويًا من قائمة Advanced" : "Open the table manually from Advanced", Toast.LENGTH_LONG).show();
            return;
        }
        if (page.getUrl() == null || !allowed(Uri.parse(page.getUrl()))) return;
        String script = visited.contains("done") ? "'wait'" :
            navigate + "('" + target + "'," + org.json.JSONObject.quote(visited) + ")";
        page.evaluateJavascript(script, value -> {
            if (closing || navigation != token) return;
            String step = value == null ? "" : value.replace("\"", "");
            if (managing && "done".equals(step)) return;
            boolean ok = "Security".equals(step) || "Advanced".equals(step) || "System Tools".equals(step) || "done".equals(step);
            String next = ok ? visited + "|" + step : visited;
            int left = ok || "wait".equals(step) ? tries - 1 : 0;
            requestSample();
            page.postDelayed(() -> shortcut(target, token, left, next), 1100);
        });
    }
    private int generation;
    private int sequence;

    private void showSnapshot(String raw) {
        if (!ready || closing) return;
        // Never evaluate the router response as code in the offline dashboard.
        if (raw == null || raw.length() > 64000) raw = "null";
        raw = ledger.snapshot(raw);
        String encoded = Base64.encodeToString(raw.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP);
        dashboard.evaluateJavascript("receive('" + encoded + "')", null);
    }

    private final Runnable sample = new Runnable() {
        @Override public void run() {
            if (paused || closing || isFinishing()) return;
            if (route() == null) { disconnect(); return; }
            page.removeCallbacks(this);
            boolean probeOnly = dashboard.getVisibility() != View.VISIBLE;
            if (!ready || busy || page.getUrl() == null || !allowed(Uri.parse(page.getUrl()))) return;
            busy = true;
            refresh.setEnabled(false);
            int doc = generation;
            int ticket = ++sequence;
            page.postDelayed(() -> {
                if (ticket == sequence && !closing && busy) {
                    activeTable = 0;
                    sequence++;
                    busy = false;
                    refresh.setEnabled(true);
                    showSnapshot(null);
                    scheduleNext();
                    report("TIMEOUT");
                }
            }, 4500);
            page.evaluateJavascript(probeOnly ? loginProbe : reader, raw -> {
                if (ticket != sequence || closing || isFinishing()) return;
                busy = false;
                refresh.setEnabled(true);
                if (route() == null) { disconnect(); return; }
                if (doc != generation) return;
                session(raw);
                if (!probeOnly || !entered) showSnapshot(raw);
                if (probeOnly && dashboard.getVisibility() == View.VISIBLE) requestSample();
                else scheduleNext();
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
        private void verify() { runOnUiThread(() -> { if (!closing && route() == null) disconnect(); }); }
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

            if (diagnostic.contains(" · " + code) || diagnostic.length() > 32) return;
            diagnostic += " · " + code;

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

                return null;
            }
            report("BLOCKED");
            return new WebResourceResponse("text/plain","UTF-8",null);
        }
        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            generation++;
            sequence++;
            busy = false;
            refresh.setEnabled(true);
            activeTable = 0;
            showSnapshot(null);
            view.removeCallbacks(sample);
            if (!allowed(Uri.parse(url)) || route() == null) finish();
        }
        @Override public void onPageFinished(WebView view, String url) {
            view.removeCallbacks(sample);
            if (!closing && allowed(Uri.parse(url))) view.post(sample);
        }
        @Override public void onReceivedHttpError(WebView view, WebResourceRequest req, WebResourceResponse response) {
            if (req.isForMainFrame() && (response.getStatusCode() == 401 || response.getStatusCode() == 403)) {
                showSnapshot("{\"login\":true}");
                session("{\"login\":true}");
            }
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
            if (!configured) {
                WebView.setDataDirectorySuffix("router");
                configured = true;
            }
            WebView.setWebContentsDebuggingEnabled(false);
            ledger = new LocalLedger(this);
            String html = asset("dashboard.html").replace("<html>", ar ? "<html lang='ar'>" : "<html lang='en'>");
            if (getIntent().getBooleanExtra("journalOnly", false)) {
                createDashboard(true);
                setContentView(dashboard);
                loadDashboard(html);
                return;
            }
            LocalNetworkPlugin.Snapshot current = route();
            if (current == null || !manager.bindProcessToNetwork(current.network)) { finish(); return; }
            manager.registerDefaultNetworkCallback(observer);
            listening = true;
            String parser = asset("reader.js");
            reader = "((sessionOnly) => (" + parser + "))(false)";
            loginProbe = "((sessionOnly) => (" + parser + "))(true)";
            navigate = asset("navigate.js").trim();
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
            Button read = toggle = new Button(this);
            read.setText(ar ? "لوحة المتابعة" : "Dashboard");
            read.setAllCaps(false);
            read.setOnClickListener(v -> {
                navigation++;
                managing=false;
                boolean open = dashboard.getVisibility() != View.VISIBLE;
                dashboard.setVisibility(open ? View.VISIBLE : View.GONE);
                refreshBar.setVisibility(open ? View.VISIBLE : View.GONE);
                page.removeCallbacks(sample);
                read.setText(open ? (ar ? "صفحة الراوتر" : "Router page") : (ar ? "لوحة المتابعة" : "Dashboard"));
                actions.getChildAt(1).setVisibility(open ? View.GONE : View.VISIBLE);
                note.setVisibility(open ? View.GONE : View.VISIBLE);
                status.setVisibility(open ? View.GONE : View.VISIBLE);
                if (open) {
                    page.clearFocus();
                    getSystemService(android.view.inputmethod.InputMethodManager.class)
                        .hideSoftInputFromWindow(page.getWindowToken(), 0);
                    dashboard.requestFocus();
                    if (!openingFromSample) requestSample();
                }
            });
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
            refreshBar = new LinearLayout(this);
            refreshBar.setVisibility(View.GONE);
            interval = new Button(this);
            interval.setAllCaps(false);
            interval.setTextSize(13);
            refreshSeconds = RefreshPolicy.seconds(RefreshPolicy.index(
                getSharedPreferences("dashboard", MODE_PRIVATE).getInt("seconds", 0)));
            updateInterval();
            interval.setOnClickListener(v -> chooseInterval());
            refreshBar.addView(interval, new LinearLayout.LayoutParams(0,-2,3));
            refresh = new Button(this);
            refresh.setAllCaps(false);
            refresh.setTextSize(14);
            refresh.setText(ar ? "تحديث الآن" : "Refresh now");
            refresh.setOnClickListener(v -> requestSample());
            refreshBar.addView(refresh, new LinearLayout.LayoutParams(0,-2,2));
            root.addView(refreshBar);
            status = new TextView(this);
            status.setPadding(24, 0, 24, 0);
            status.setText(ar ? "اختر فترة التحديث من لوحة المتابعة" : "Choose refresh interval in Dashboard");

            root.addView(status);
            FrameLayout panes = new FrameLayout(this);
            panes.addView(page);
            createDashboard(false);
            dashboard.setVisibility(View.GONE);
            panes.addView(dashboard);
            root.addView(panes,new LinearLayout.LayoutParams(-1,0,1));
            setContentView(root);
            loadDashboard(html);
            CookieManager.getInstance().removeAllCookies(done -> {
                if (!closing && route() != null) page.loadUrl(ROOT);
                else finish();
            });
        } catch (IOException | RuntimeException error) {
            Toast.makeText(this, ar ? "تعذر فتح لوحة المتابعة" : "Dashboard unavailable", Toast.LENGTH_LONG).show();
            finish();
        }
    }

    private void createDashboard(boolean journalOnly) {
        dashboard = new WebView(this);
        dashboard.setSaveEnabled(false);
        WebSettings local = dashboard.getSettings();
        local.setBlockNetworkLoads(true);
        local.setAllowFileAccess(false);
        local.setAllowContentAccess(false);
        local.setJavaScriptEnabled(true);
        // This isolated, network-disabled view loads packaged HTML only.
        // No persistence handler is registered on the router WebView.
        dashboard.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onJsPrompt(WebView view, String url, String operation, String payload, JsPromptResult result) {
                if (view != dashboard || closing || !ready || (!journalOnly && route()==null) ||
                        !("save".equals(operation) || "load".equals(operation) || "clear".equals(operation))) {
                    result.cancel();
                } else result.confirm(ledger.transfer(operation,payload));
                return true;
            }
        });
        dashboard.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (journalOnly) return true;
                String url = request.getUrl().toString();
                if(request.isForMainFrame() && request.hasGesture() && entered &&
                        ("router55://access".equals(url) || "router55://priority".equals(url))) {
                    manage(url.endsWith("access") ? "access" : "priority");
                    return true;
                }
                if (request.isForMainFrame() && request.hasGesture() &&
                        ("router55://traffic".equals(url) || "router55://dsl".equals(url))) {
                    Toast.makeText(ReaderActivity.this, ar ? "جارٍ فتح الجدول…" : "Opening table…", Toast.LENGTH_SHORT).show();
                    shortcut(url.endsWith("traffic") ? "traffic" : "dsl", ++navigation, 9, "");
                }
                return true;
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!closing) {
                    ready = true;
                    if (journalOnly) {
                        dashboard.evaluateJavascript("openLocalJournal()", null);
                        return;
                    }
                    page.removeCallbacks(sample);
                    page.post(sample);
                }
            }
        });
    }

    private void loadDashboard(String html) {
        dashboard.loadData(Base64.encodeToString(html.getBytes(StandardCharsets.UTF_8), Base64.NO_WRAP),
                "text/html", "base64");
    }

    private String asset(String name) throws IOException {
        try (BufferedReader source = new BufferedReader(new InputStreamReader(getAssets().open(name), StandardCharsets.UTF_8))) {
            StringBuilder script = new StringBuilder();
            String line;
            while ((line = source.readLine()) != null) script.append(line).append('\n');
            return script.toString();
        }
    }

    private static final long GRACE_MS = 60_000L;
    private final android.os.Handler timer = new android.os.Handler(android.os.Looper.getMainLooper());
    private boolean paused;
    private long pausedAt;
    private final Runnable expire = () -> {
        if (paused && !closing) {
            clearSession();
            finish();
        }
    };

    static boolean canResume(long elapsed, boolean sameRoute) {
        return sameRoute && elapsed >= 0 && elapsed < GRACE_MS;
    }

    @Override protected void onPause() {
        paused = true;
        pausedAt = android.os.SystemClock.elapsedRealtime();
        navigation++;
        sequence++;
        busy = false;
        if (page != null && !closing) {
            page.removeCallbacks(sample);
            page.onPause();
            // This process is isolated from the app's main WebView.
            page.pauseTimers();
        }
        if (dashboard != null) dashboard.onPause();
        if (isFinishing() || page == null) {
            clearSession();
            finish();
        } else if (!closing) timer.postDelayed(expire, GRACE_MS);
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        if (!paused || isFinishing() || closing) return;
        timer.removeCallbacks(expire);
        if (page == null || !canResume(android.os.SystemClock.elapsedRealtime() - pausedAt, route() != null)) {
            clearSession();
            finish();
            return;
        }
        paused = false;
        page.resumeTimers();
        page.onResume();
        dashboard.onResume();
        refresh.setEnabled(true);
        scheduleNext();
    }

    private void clearSession() {
        timer.removeCallbacks(expire);
        if (closing) return;
        closing = true;
        if (page != null) {
            page.removeCallbacks(sample);
            page.stopLoading();
            if (paused) page.resumeTimers();
            page.clearHistory();
            page.clearCache(true);
            CookieManager.getInstance().removeAllCookies(null);
            WebStorage.getInstance().deleteAllData();
        }
    }

    @Override protected void onDestroy() {
        clearSession();
        if (listening) {
            manager.unregisterNetworkCallback(observer);
            manager.bindProcessToNetwork(null);
        }
        if (dashboard != null) {
            if (dashboard.getParent() != null) ((android.view.ViewGroup)dashboard.getParent()).removeView(dashboard);
            dashboard.destroy();
        }
        if (page != null) {
            if (page.getParent() != null) ((android.view.ViewGroup)page.getParent()).removeView(page);
            page.destroy();
        }
        super.onDestroy();
    }
}
