package ru.ivol.kirillworld;

import android.app.Activity;
import android.os.Bundle;
import android.view.*;
import android.widget.*;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Native offline picture collection (opened from the game hub). */
public class CollectionActivity extends Activity {
    private JSONArray themes;
    private int theme = -1, index = 0;
    private LinearLayout root;
    private final ExecutorService images = Executors.newSingleThreadExecutor();
    private int generation = 0;
    private final int ink = 0xff23405c;
    private float downX, downY;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        // Не гасить экран, пока окно игры видно; в фоне действует обычный тайм-аут.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        try (InputStream in = getAssets().open("catalog.js")) {
            String source = new String(in.readAllBytes(), StandardCharsets.UTF_8);
            int start = source.indexOf('[', source.indexOf("window.CATALOG"));
            themes = new JSONArray(source.substring(start, source.lastIndexOf(']') + 1));
            showHome();
        } catch (Exception e) {
            TextView error = text("Не удалось открыть коллекцию", 24);
            setContentView(error);
        }
        immersive();
    }
    private int dp(float value) { return Math.round(value * getResources().getDisplayMetrics().density); }
    private TextView text(String value, int size) {
        TextView t = new TextView(this);
        t.setText(value); t.setTextSize(size); t.setTextColor(ink);
        t.setGravity(Gravity.CENTER); return t;
    }
    private void base() {
        generation++;
        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(0xffe8f4fd);
        root.setPadding(dp(10), dp(6), dp(10), dp(6));
        setContentView(root);
    }
    private JSONObject item() throws JSONException { return themes.getJSONObject(theme).getJSONArray("items").getJSONObject(index); }
    private void load(ImageView view, String path) {
        int token = generation;
        images.submit(() -> {
            if (token != generation) return;
            Bitmap result = null;
            try (InputStream in = getAssets().open(path)) {
                BitmapFactory.Options options = new BitmapFactory.Options();
                options.inPreferredConfig = Bitmap.Config.RGB_565;
                options.inSampleSize = theme < 0 ? 2 : 1;
                result = BitmapFactory.decodeStream(in, null, options);
            } catch (IOException ignored) {}
            Bitmap bitmap = result;
            runOnUiThread(() -> {
                if (token == generation && !isDestroyed()) view.setImageBitmap(bitmap);
                else if (bitmap != null) bitmap.recycle();
            });
        });
    }
    private void showHome() {
        theme = -1;
        base();
        root.addView(text("Что посмотрим?", 26));
        ScrollView scroll = new ScrollView(this);
        root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        LinearLayout rows = new LinearLayout(this);
        rows.setOrientation(LinearLayout.VERTICAL); scroll.addView(rows);
        int rowHeight = Math.max(dp(160), (getResources().getDisplayMetrics().heightPixels - dp(105)) / 3);
        try {
            for (int i = 0; i < themes.length(); i += 3) {
                LinearLayout row = new LinearLayout(this);
                rows.addView(row, new LinearLayout.LayoutParams(-1, rowHeight));
                for (int j = i; j < Math.min(i + 3, themes.length()); j++) {
                    JSONObject t = themes.getJSONObject(j);
                    final int selected = j;
                    LinearLayout card = new LinearLayout(this);
                    card.setOrientation(LinearLayout.VERTICAL);
                    card.setPadding(dp(3), dp(3), dp(3), dp(4));
                    android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
                    bg.setColor(0xffffffff); bg.setCornerRadius(dp(16)); card.setBackground(bg);
                    card.setClipToOutline(true);
                    LinearLayout.LayoutParams cp = new LinearLayout.LayoutParams(0, -1, 1);
                    cp.setMargins(dp(5), dp(5), dp(5), dp(5)); row.addView(card, cp);
                    ImageView picture = new ImageView(this);
                    picture.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    card.addView(picture, new LinearLayout.LayoutParams(-1, 0, 1));
                    load(picture, t.getJSONArray("items").getJSONObject(0).getString("image"));
                    card.addView(text(t.getString("title"), 20));
                    card.addView(text(t.optString("say"), 12));
                    card.setContentDescription(t.getString("title"));
                    card.setOnClickListener(v -> {
                        theme = selected;
                        try {
                            String id = themes.getJSONObject(theme).getString("id");
                            index = getPreferences(0).getInt(id, 0);
                            int count = themes.getJSONObject(theme).getJSONArray("items").length();
                            if (index < 0 || index >= count) index = 0;
                            showPicture();
                        } catch (JSONException ignored) {}
                    });
                }
            }
        } catch (JSONException ignored) {}
        root.addView(text("⌂ назад — к играм", 14));
    }
    private void showPicture() {
        try {
            JSONObject t = themes.getJSONObject(theme), item = item();
            getPreferences(0).edit().putInt(t.getString("id"), index).apply();
            base();
            LinearLayout heading = new LinearLayout(this);
            Button home = new Button(this); home.setText("⌂"); home.setTextSize(28);
            home.setContentDescription("Выбрать коллекцию"); home.setOnClickListener(v -> showHome());
            heading.addView(home, new LinearLayout.LayoutParams(dp(80), dp(65)));
            LinearLayout names = new LinearLayout(this); names.setOrientation(LinearLayout.VERTICAL);
            names.addView(text(item.getString("title"), 28)); names.addView(text(item.optString("say"), 16));
            heading.addView(names, new LinearLayout.LayoutParams(0, -2, 1));
            TextView count = text((index + 1) + " / " + t.getJSONArray("items").length(), 18);
            heading.addView(count, new LinearLayout.LayoutParams(dp(100), dp(65))); root.addView(heading);
            FrameLayout stage = new FrameLayout(this);
            root.addView(stage, new LinearLayout.LayoutParams(-1, 0, 1));
            ImageView picture = new ImageView(this); picture.setScaleType(ImageView.ScaleType.FIT_CENTER);
            picture.setContentDescription(item.getString("title")); stage.addView(picture, new FrameLayout.LayoutParams(-1, -1));
            load(picture, item.getString("image"));
            picture.setOnTouchListener((v, e) -> {
                if (e.getAction() == MotionEvent.ACTION_DOWN) { downX = e.getX(); downY = e.getY(); return true; }
                if (e.getAction() == MotionEvent.ACTION_UP) {
                    float dx = e.getX() - downX, dy = e.getY() - downY;
                    if (Math.abs(dx) > dp(50) && Math.abs(dx) > Math.abs(dy) * 1.5f) move(dx < 0 ? 1 : -1);
                    else v.performClick();
                    return true;
                }
                return true;
            });
            for (int direction : new int[]{-1, 1}) {
                Button b = new Button(this); b.setText(direction < 0 ? "❮" : "❯"); b.setTextSize(34);
                b.setContentDescription(direction < 0 ? "Назад" : "Вперёд");
                FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(dp(80), dp(90), Gravity.CENTER_VERTICAL | (direction < 0 ? Gravity.LEFT : Gravity.RIGHT));
                stage.addView(b, p); b.setOnClickListener(v -> move(direction));
            }
        } catch (JSONException ignored) { showHome(); }
    }
    private void move(int delta) {
        try { int count = themes.getJSONObject(theme).getJSONArray("items").length(); index = (index + delta + count) % count; showPicture(); }
        catch (JSONException ignored) {}
    }
    private void immersive() {
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
    }
    @Override public void onWindowFocusChanged(boolean focus) { super.onWindowFocusChanged(focus); if (focus) immersive(); }
    @Override public void onBackPressed() { if (theme >= 0) showHome(); else finish(); }
    @Override protected void onDestroy() { generation++; images.shutdownNow(); super.onDestroy(); }
}
