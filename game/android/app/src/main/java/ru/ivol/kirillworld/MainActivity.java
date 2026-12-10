package ru.ivol.kirillworld;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.view.PixelCopy;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayOutputStream;
import java.util.Locale;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Game shell: a full-screen WebView showing games served by the on-tablet
 * GameServer.
 * Game files can be replaced over Wi-Fi without reinstalling (see
 * tools/kw.mjs).
 */
public class MainActivity extends Activity implements GameServer.Ui {
    static final String BASE = "http://127.0.0.1:" + GameServer.PORT + "/";

    private final Handler main = new Handler(Looper.getMainLooper());
    private FrameLayout frame;
    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady;
    private String url = BASE + "index.html";
    private volatile String launchedFrom = "";

    private void readLaunch(Intent intent) {
        String from = intent == null ? null : intent.getStringExtra("from");
        launchedFrom = from == null ? "" : from;
        GameServer.log("launched from: " + (launchedFrom.isEmpty() ? "launcher" : launchedFrom));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        readLaunch(intent);
        // KidTube opens the games again: start from the hub.
        if (!launchedFrom.isEmpty())
            open("index.html");
    }

    /**
     * Back to KidTube when it started us (its Lock Task resumes there), otherwise
     * to background.
     */
    private void leave() {
        if ("kidtube".equals(launchedFrom)) {
            Intent back = getPackageManager().getLaunchIntentForPackage("ru.ivol.kidtube");
            if (back != null) {
                back.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_REORDER_TO_FRONT);
                try {
                    startActivity(back);
                } catch (Exception e) {
                    GameServer.log("back to kidtube failed: " + e);
                }
            }
            finish();
            return;
        }
        moveTaskToBack(true);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        readLaunch(getIntent());
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        GameServer.startOnce(this);
        GameService.start(this);
        frame = new FrameLayout(this);
        frame.setBackgroundColor(0xffe8f4fd);
        setContentView(frame);
        createWeb();
        tts = new TextToSpeech(this, status -> {
            if (status == TextToSpeech.SUCCESS) {
                tts.setLanguage(new Locale("ru", "RU"));
                tts.setSpeechRate(0.9f);
                ttsReady = true;
            }
        });
        GameServer.ui = this;
        immersive();
    }

    @SuppressLint({ "SetJavaScriptEnabled", "AddJavascriptInterface" })
    private void createWeb() {
        if (web != null) {
            frame.removeView(web);
            web.destroy();
        }
        web = new WebView(this);
        web.setBackgroundColor(0xffe8f4fd);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                GameServer.log("js " + m.messageLevel() + ": " + m.message() + " (" + m.sourceId().replace(BASE, "")
                        + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Only local pages: no way out to the internet for the child.
                return !request.getUrl().toString().startsWith(BASE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    // Server may still be starting: retry shortly.
                    GameServer.log("page error " + error.getErrorCode() + ", retrying");
                    main.postDelayed(() -> {
                        if (web == view)
                            view.loadUrl(url);
                    }, 700);
                }
            }

            @Override
            public void onPageFinished(WebView view, String loaded) {
                if (loaded.startsWith(BASE))
                    url = loaded;
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                GameServer.log("webview renderer gone, recreating");
                if (view == web) {
                    web = null;
                    frame.removeView(view);
                    view.destroy();
                    main.postDelayed(MainActivity.this::createWeb, 300);
                }
                return true;
            }
        });
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        web.loadUrl(url);
    }

    /** Calls exposed to games as window.Android. */
    private class Bridge {
        @JavascriptInterface
        public void openCollection() {
            main.post(() -> startActivity(new Intent(MainActivity.this, CollectionActivity.class)));
        }

        @JavascriptInterface
        public void say(String text) {
            if (ttsReady)
                tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "say");
        }

        @JavascriptInterface
        public void buzz(int ms) {
            Vibrator v = getSystemService(Vibrator.class);
            if (v != null && v.hasVibrator())
                v.vibrate(VibrationEffect.createOneShot(Math.max(10, Math.min(ms, 400)),
                        VibrationEffect.DEFAULT_AMPLITUDE));
        }

        @JavascriptInterface
        public String version() {
            return BuildConfig.VERSION_NAME + " (" + BuildConfig.VERSION_CODE + ")";
        }

        /** "kidtube" when started by the KidTube kiosk (extra "from"), otherwise "". */
        @JavascriptInterface
        public String launchedFrom() {
            return launchedFrom;
        }

        /**
         * Leave the games: back to KidTube (its locked task resumes) or to the
         * launcher.
         */
        @JavascriptInterface
        public void exitApp() {
            main.post(MainActivity.this::leave);
        }
    }

    // ----------------------------------------------------------------
    // GameServer.Ui (remote control)

    @Override
    public void reload() {
        main.post(() -> {
            if (web != null)
                web.reload();
            else
                createWeb();
        });
    }

    @Override
    public void open(String path) {
        String target = path.startsWith("http") ? path : BASE + path.replaceFirst("^/", "");
        main.post(() -> {
            url = target;
            if (web != null)
                web.loadUrl(target);
        });
    }

    @Override
    public String eval(String js) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>("null");
        main.post(() -> {
            if (web == null) {
                done.countDown();
                return;
            }
            web.evaluateJavascript(js, value -> {
                result.set(value);
                done.countDown();
            });
        });
        if (!done.await(10, TimeUnit.SECONDS))
            throw new Exception("eval timeout");
        return result.get();
    }

    @Override
    public byte[] shot(float scale) throws Exception {
        View decor = getWindow().getDecorView();
        int w = decor.getWidth(), h = decor.getHeight();
        if (w == 0 || h == 0)
            throw new Exception("window not laid out");
        Bitmap full = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        CountDownLatch done = new CountDownLatch(1);
        AtomicInteger code = new AtomicInteger(-1);
        PixelCopy.request(getWindow(), full, r -> {
            code.set(r);
            done.countDown();
        }, main);
        if (!done.await(5, TimeUnit.SECONDS) || code.get() != PixelCopy.SUCCESS)
            throw new Exception("pixel copy failed " + code.get());
        scale = Math.max(0.1f, Math.min(scale, 1f));
        Bitmap small = Bitmap.createScaledBitmap(full, Math.round(w * scale), Math.round(h * scale), true);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        small.compress(Bitmap.CompressFormat.JPEG, 75, out);
        full.recycle();
        small.recycle();
        return out.toByteArray();
    }

    // ---------------------------------------------------------------- lifecycle

    private void immersive() {
        getWindow().getDecorView()
                .setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus)
            immersive();
    }

    @Override
    public void onBackPressed() {
        if (web == null) {
            moveTaskToBack(true);
            return;
        }
        // Games handle "back" themselves (window.kwBack returns true when handled).
        web.evaluateJavascript("(window.kwBack && window.kwBack()) ? 1 : 0", v -> {
            if (!"1".equals(v))
                leave();
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        GameServer.ui = this;
        if (web != null)
            web.onResume();
    }

    @Override
    protected void onPause() {
        if (web != null)
            web.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        if (GameServer.ui == this)
            GameServer.ui = null;
        if (tts != null)
            tts.shutdown();
        if (web != null)
            web.destroy();
        super.onDestroy();
    }

    static int unusedColor() {
        return Color.WHITE;
    }

    static boolean unusedSdk() {
        return Build.VERSION.SDK_INT > 0;
    }
}
