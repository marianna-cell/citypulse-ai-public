package app.citypulse.ai;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.DialogInterface;
import android.content.Intent;
import android.content.res.AssetFileDescriptor;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.HashMap;

/* JADX INFO: loaded from: classes.dex */
public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int LOCATION = 35;
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private static final int PICK_IMAGE = 34;
    private String locationOrigin;
    private ValueCallback<Uri[]> pendingImage;
    private GeolocationPermissions.Callback pendingLocation;
    private TripTools tripTools;
    private WebView web;

    @Override // android.app.Activity
    public void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        getWindow().setStatusBarColor(-15718092);
        getWindow().setNavigationBarColor(-15718092);
        this.web = new WebView(this);
        this.web.setBackgroundColor(-1051149);
        if (Build.VERSION.SDK_INT >= LOCATION && getApplicationInfo().targetSdkVersion >= LOCATION) {
            FrameLayout frameLayout = new FrameLayout(this);
            frameLayout.setBackgroundColor(-15718092);
            frameLayout.addView(this.web, new FrameLayout.LayoutParams(-1, -1));
            frameLayout.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() { // from class: app.citypulse.ai.MainActivity$$ExternalSyntheticLambda0
                @Override // android.view.View.OnApplyWindowInsetsListener
                public final WindowInsets onApplyWindowInsets(View view, WindowInsets windowInsets) {
                    return MainActivity.lambda$onCreate$0(view, windowInsets);
                }
            });
            getWindow().setSoftInputMode(16);
            setContentView(frameLayout);
            frameLayout.requestApplyInsets();
        } else {
            setContentView(this.web);
        }
        WebSettings settings = this.web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setGeolocationEnabled(true);
        settings.setAllowFileAccess(false);
        // Assets are served from the trusted app origin. Do not allow HTTP content
        // to be loaded into the WebView or expose content providers to web code.
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        this.web.setWebViewClient(new WebViewClient() { // from class: app.citypulse.ai.MainActivity.1
            @Override // android.webkit.WebViewClient
            public WebResourceResponse shouldInterceptRequest(WebView webView, WebResourceRequest webResourceRequest) {
                Uri url = webResourceRequest.getUrl();
                if (MainActivity.internal(url)) {
                    return MainActivity.this.asset(url);
                }
                return null;
            }

            @Override // android.webkit.WebViewClient
            public boolean shouldOverrideUrlLoading(WebView webView, WebResourceRequest webResourceRequest) {
                Uri url = webResourceRequest.getUrl();
                if (MainActivity.internal(url)) {
                    return false;
                }
                if ("https".equals(url.getScheme()) && webResourceRequest.isForMainFrame()) {
                    try {
                        MainActivity.this.startActivity(new Intent("android.intent.action.VIEW", url));
                        return true;
                    } catch (ActivityNotFoundException e) {
                        return true;
                    }
                }
                return true;
            }
        });
        this.web.setWebChromeClient(new WebChromeClient() { // from class: app.citypulse.ai.MainActivity.2
            @Override // android.webkit.WebChromeClient
            public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                if (consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR && consoleMessage.message().startsWith("CityPulse photo analysis:")) {
                    Log.w("CityPulseWeb", consoleMessage.message());
                    return true;
                }
                return super.onConsoleMessage(consoleMessage);
            }

            @Override // android.webkit.WebChromeClient
            public boolean onShowFileChooser(WebView webView, ValueCallback<Uri[]> valueCallback, WebChromeClient.FileChooserParams fileChooserParams) {
                if (MainActivity.this.pendingImage != null) {
                    MainActivity.this.pendingImage.onReceiveValue(null);
                }
                MainActivity.this.pendingImage = valueCallback;
                Intent intent = new Intent("android.intent.action.OPEN_DOCUMENT");
                intent.addCategory("android.intent.category.OPENABLE");
                intent.setType("image/*");
                try {
                    MainActivity.this.startActivityForResult(intent, MainActivity.PICK_IMAGE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    MainActivity.this.pendingImage.onReceiveValue(null);
                    MainActivity.this.pendingImage = null;
                    return true;
                }
            }

            @Override // android.webkit.WebChromeClient
            public void onGeolocationPermissionsShowPrompt(String str, GeolocationPermissions.Callback callback) {
                if (!MainActivity.ORIGIN.equals(str)) {
                    callback.invoke(str, false, false);
                    return;
                }
                if (MainActivity.this.checkSelfPermission("android.permission.ACCESS_COARSE_LOCATION") != 0) {
                    if (MainActivity.this.pendingLocation == null) {
                        MainActivity.this.pendingLocation = callback;
                        MainActivity.this.locationOrigin = str;
                        MainActivity.this.requestPermissions(new String[]{"android.permission.ACCESS_COARSE_LOCATION"}, MainActivity.LOCATION);
                        return;
                    }
                    callback.invoke(str, false, false);
                    return;
                }
                callback.invoke(str, true, false);
            }
        });
        this.tripTools = new TripTools(this, this.web);
        this.web.addJavascriptInterface(this.tripTools, "CityPulseAndroid");
        this.web.addJavascriptInterface(new DataControls(), "CityPulseData");
        if (Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(0, new OnBackInvokedCallback() { // from class: app.citypulse.ai.MainActivity$$ExternalSyntheticLambda1
                @Override // android.window.OnBackInvokedCallback
                public final void onBackInvoked() {
                    this.f$0.goBack();
                }
            });
        }
        this.web.loadUrl("https://appassets.androidplatform.net/");
    }

    static /* synthetic */ WindowInsets lambda$onCreate$0(View view, WindowInsets windowInsets) {
        Insets insets = windowInsets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
        view.setPadding(insets.left, insets.top, insets.right, insets.bottom);
        return WindowInsets.CONSUMED;
    }

    /* JADX INFO: Access modifiers changed from: private */
    final class DataControls {
        private DataControls() {
        }

        @JavascriptInterface
        public void clearLocalData() {
            MainActivity.this.runOnUiThread(new Runnable() { // from class: app.citypulse.ai.MainActivity$DataControls$$ExternalSyntheticLambda0
                @Override // java.lang.Runnable
                public final void run() {
                    this.f$0.m2x9e040014();
                }
            });
        }

        /* JADX INFO: renamed from: lambda$clearLocalData$1$app-citypulse-ai-MainActivity$DataControls, reason: not valid java name */
        /* synthetic */ void m2x9e040014() {
            String url = MainActivity.this.web.getUrl();
            if (url == null || !MainActivity.internal(Uri.parse(url)) || MainActivity.this.isFinishing()) {
                return;
            }
            new AlertDialog.Builder(MainActivity.this).setTitle("Удалить данные CityPulse?").setMessage("На этом устройстве будут удалены все локальные профили, обращения, фотографии и настройки.").setNegativeButton("Отмена", (DialogInterface.OnClickListener) null).setPositiveButton("Удалить", new DialogInterface.OnClickListener() { // from class: app.citypulse.ai.MainActivity$DataControls$$ExternalSyntheticLambda1
                @Override // android.content.DialogInterface.OnClickListener
                public final void onClick(DialogInterface dialogInterface, int i) {
                    this.f$0.m1xdb1796b5(dialogInterface, i);
                }
            }).show();
        }

        /* JADX INFO: renamed from: lambda$clearLocalData$0$app-citypulse-ai-MainActivity$DataControls, reason: not valid java name */
        /* synthetic */ void m1xdb1796b5(DialogInterface dialogInterface, int i) {
            ((ActivityManager) MainActivity.this.getSystemService(ActivityManager.class)).clearApplicationUserData();
        }
    }

    /* JADX INFO: Access modifiers changed from: private */
    public static boolean internal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    /* JADX INFO: Access modifiers changed from: private */
    public WebResourceResponse asset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.equals("/")) {
            path = "/index.html";
        }
        if (!path.matches("/[0-9A-Za-z._/-]+") || path.contains("..")) {
            return missing();
        }
        boolean z = true;
        String strSubstring = path.substring(1);
        String strMime = mime(strSubstring);
        if (!strMime.startsWith("text/") && !strMime.contains("json") && !"application/javascript".equals(strMime)) {
            z = false;
        }
        try {
            InputStream inputStreamOpen = getAssets().open(strSubstring, 2);
            HashMap map = new HashMap();
            map.put("X-Content-Type-Options", "nosniff");
            map.put("Referrer-Policy", "strict-origin-when-cross-origin");
            map.put("Content-Security-Policy", "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; connect-src 'self' https://api.openstreetmap.org; img-src 'self' data: blob: https://tile.openstreetmap.org; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'none'");
            try {
                AssetFileDescriptor assetFileDescriptorOpenFd = getAssets().openFd(strSubstring);
                try {
                    map.put("Content-Length", Long.toString(assetFileDescriptorOpenFd.getLength()));
                    if (assetFileDescriptorOpenFd != null) {
                        assetFileDescriptorOpenFd.close();
                    }
                } catch (Throwable th) {
                    if (assetFileDescriptorOpenFd != null) {
                        try {
                            assetFileDescriptorOpenFd.close();
                        } catch (Throwable th2) {
                            th.addSuppressed(th2);
                        }
                    }
                    throw th;
                }
            } catch (IOException e) {
            }
            return new WebResourceResponse(strMime, z ? "UTF-8" : null, 200, "OK", map, inputStreamOpen);
        } catch (IOException e2) {
            return missing();
        }
    }

    private WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String str) {
        if (str.endsWith(".html")) {
            return "text/html";
        }
        if (str.endsWith(".js") || str.endsWith(".mjs")) {
            return "text/javascript";
        }
        if (str.endsWith(".css")) {
            return "text/css";
        }
        if (str.endsWith(".geojson") || str.endsWith(".json")) {
            return "application/json";
        }
        if (str.endsWith(".png")) {
            return "image/png";
        }
        if (str.endsWith(".jpg")) {
            return "image/jpeg";
        }
        return str.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
    }

    @Override // android.app.Activity
    protected void onActivityResult(int i, int i2, Intent intent) {
        super.onActivityResult(i, i2, intent);
        if (i == PICK_IMAGE && this.pendingImage != null) {
            Uri data = (i2 != -1 || intent == null) ? null : intent.getData();
            this.pendingImage.onReceiveValue(data != null ? new Uri[]{data} : null);
            this.pendingImage = null;
        }
    }

    @Override // android.app.Activity
    public void onRequestPermissionsResult(int i, String[] strArr, int[] iArr) {
        super.onRequestPermissionsResult(i, strArr, iArr);
        if (i == 56) {
            this.tripTools.permissionsReturned();
        }
        if (i == 57) {
            this.tripTools.microphonePermissionReturned();
        }
        if (i == LOCATION && this.pendingLocation != null) {
            this.pendingLocation.invoke(this.locationOrigin, iArr.length > 0 && iArr[0] == 0, false);
            this.pendingLocation = null;
            this.locationOrigin = null;
        }
    }

    @Override // android.app.Activity
    public void onBackPressed() {
        goBack();
    }

    /* JADX INFO: Access modifiers changed from: private */
    public void goBack() {
        this.web.evaluateJavascript("(function(){const d=document.querySelector('dialog[open]');if(d){if(!d.querySelector('button:disabled'))d.close();return true;}return Boolean(window.CityPulseTrip?.dismissAssistant());})()", new ValueCallback() { // from class: app.citypulse.ai.MainActivity$$ExternalSyntheticLambda2
            @Override // android.webkit.ValueCallback
            public final void onReceiveValue(Object obj) {
                this.f$0.m0lambda$goBack$1$appcitypulseaiMainActivity((String) obj);
            }
        });
    }

    /* JADX INFO: renamed from: lambda$goBack$1$app-citypulse-ai-MainActivity, reason: not valid java name */
    /* synthetic */ void m0lambda$goBack$1$appcitypulseaiMainActivity(String str) {
        if (!"true".equals(str)) {
            if (Build.VERSION.SDK_INT < 31 || !isTaskRoot() || !moveTaskToBack(false)) {
                finishAfterTransition();
            }
        }
    }

    @Override // android.app.Activity
    protected void onStop() {
        if (this.tripTools != null) {
            this.tripTools.pause();
        }
        super.onStop();
    }

    @Override // android.app.Activity
    protected void onDestroy() {
        if (this.pendingImage != null) {
            this.pendingImage.onReceiveValue(null);
        }
        if (this.pendingLocation != null) {
            this.pendingLocation.invoke(this.locationOrigin, false, false);
        }
        if (this.tripTools != null) {
            this.tripTools.close();
        }
        if (this.web != null) {
            this.web.destroy();
        }
        super.onDestroy();
    }
}
