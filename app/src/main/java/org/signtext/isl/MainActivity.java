package org.signtext.isl;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String START_PAGE =
            "https://" + HOST + "/assets/index.html?platform=android";
    private static final int CAMERA_REQUEST = 10;
    private static final int PHOTO_REQUEST = 11;
    private static final int BACKGROUND = Color.rgb(244, 245, 239);

    private WebView webView;
    private PermissionRequest cameraRequest;
    private ValueCallback<Uri[]> photoCallback;
    private boolean requestingCamera;
    private TextToSpeech speech;
    private boolean speechReady;
    private boolean resumed;
    private int utteranceId;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Handler main = new Handler(Looper.getMainLooper());
        speech = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            @Override
            public void onInit(final int status) {
                main.post(new Runnable() {
                    @Override
                    public void run() {
                        if (speech != null && status == TextToSpeech.SUCCESS) {
                            speechReady = speech.setLanguage(Locale.ENGLISH) >= TextToSpeech.LANG_AVAILABLE;
                        }
                    }
                });
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BACKGROUND);
        webView = new WebView(this);
        webView.setBackgroundColor(BACKGROUND);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        if (Build.VERSION.SDK_INT >= 35) {
            root.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
                @Override
                public WindowInsets onApplyWindowInsets(View view, WindowInsets insets) {
                    Insets bars = insets.getInsets(
                            WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                    Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
                    view.setPadding(bars.left, bars.top, bars.right, Math.max(bars.bottom, keyboard.bottom));
                    return insets;
                }
            });
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int lightBars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(lightBars, lightBars);
            }
        }
        setContentView(root);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);

        webView.addJavascriptInterface(new AppBridge(), "SignToTextAndroid");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return !allowsBundledPage(request.getUrl());
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!"http".equals(uri.getScheme()) && !"https".equals(uri.getScheme())) return null;
                if (!allowsBundledPage(uri) || !"GET".equals(request.getMethod())) return missing();
                String asset = uri.getPath().substring("/assets/".length());
                try {
                    String type = mediaType(asset);
                    return new WebResourceResponse(type, textAsset(type) ? "UTF-8" : null,
                            200, "OK", Collections.singletonMap("Cache-Control", "no-cache"),
                            getAssets().open(asset));
                } catch (IOException error) {
                    return missing();
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest request) {
                if (!trustedOrigin(request.getOrigin()) || !Arrays.asList(request.getResources())
                        .contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)) {
                    request.deny();
                    return;
                }
                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                    grantCamera(request);
                    return;
                }
                if (cameraRequest != null || requestingCamera) {
                    request.deny();
                    return;
                }
                cameraRequest = request;
                requestingCamera = true;
                requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_REQUEST);
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (cameraRequest == request) cameraRequest = null;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams parameters) {
                if (photoCallback != null) photoCallback.onReceiveValue(null);
                photoCallback = callback;
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                open.addCategory(Intent.CATEGORY_OPENABLE);
                open.setType("image/*");
                try {
                    startActivityForResult(open, PHOTO_REQUEST);
                } catch (ActivityNotFoundException error) {
                    photoCallback = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        webView.loadUrl(START_PAGE);
    }

    private static boolean trustedOrigin(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getHost())
                && uri.getUserInfo() == null && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static boolean allowsBundledPage(Uri uri) {
        String path = uri.getPath();
        return trustedOrigin(uri) && path != null && path.startsWith("/assets/")
                && !path.contains("..") && !path.contains("\\");
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static boolean textAsset(String type) {
        return type.startsWith("text/") || type.equals("application/javascript")
                || type.equals("application/json");
    }

    private static String mediaType(String asset) {
        if (asset.endsWith(".html")) return "text/html";
        if (asset.endsWith(".css")) return "text/css";
        if (asset.endsWith(".js") || asset.endsWith(".mjs")) return "application/javascript";
        if (asset.endsWith(".json")) return "application/json";
        if (asset.endsWith(".wasm")) return "application/wasm";
        if (asset.endsWith(".jpg") || asset.endsWith(".jpeg")) return "image/jpeg";
        if (asset.endsWith(".png")) return "image/png";
        if (asset.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private static void grantCamera(PermissionRequest request) {
        request.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != CAMERA_REQUEST) return;
        requestingCamera = false;
        PermissionRequest request = cameraRequest;
        cameraRequest = null;
        if (request == null) return;
        if (results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED) {
            grantCamera(request);
        } else {
            request.deny();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PHOTO_REQUEST || photoCallback == null) return;
        ValueCallback<Uri[]> callback = photoCallback;
        photoCallback = null;
        callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
    }

    @Override
    protected void onPause() {
        resumed = false;
        speech.stop();
        if (!requestingCamera) {
            webView.evaluateJavascript("window.dispatchEvent(new Event('sign-app-pause'))", null);
        }
        webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        resumed = true;
        webView.onResume();
    }

    @Override
    protected void onDestroy() {
        speech.shutdown();
        speech = null;
        if (cameraRequest != null) cameraRequest.deny();
        if (photoCallback != null) photoCallback.onReceiveValue(null);
        webView.destroy();
        super.onDestroy();
    }

    public final class AppBridge {
        @JavascriptInterface
        public void speakSign(final String value) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (resumed && speech != null && speechReady && value != null && !value.isEmpty()) {
                        speech.speak(value, TextToSpeech.QUEUE_ADD, null, "sign-" + ++utteranceId);
                    }
                }
            });
        }

        @JavascriptInterface
        public void stopSpeech() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (speech != null) speech.stop();
                }
            });
        }

        @JavascriptInterface
        public void copyText(String value) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    ClipboardManager clipboard = getSystemService(ClipboardManager.class);
                    if (clipboard != null) {
                        clipboard.setPrimaryClip(ClipData.newPlainText("ISL transcript", value));
                    }
                }
            });
        }
    }
}
