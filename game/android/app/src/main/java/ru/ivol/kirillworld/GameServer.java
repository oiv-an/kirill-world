package ru.ivol.kirillworld;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.*;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Tiny HTTP server living on the tablet (port 8090).
 * Static files: filesDir/www (pushed over Wi-Fi) overrides assets/web (bundled
 * games),
 * then assets root (picture collection: catalog.js, img/**).
 * /api/* is the remote-control API used by tools/kw.mjs on the Mac (X-Token
 * header).
 */
public final class GameServer {
    public static final int PORT = 8090;
    private static final String TAG = "KirillWorld";

    /** Commands that need the visible WebView. Implemented by MainActivity. */
    public interface Ui {
        void reload();

        void open(String path);

        String eval(String js) throws Exception;

        byte[] shot(float scale) throws Exception;
    }

    static volatile Ui ui;
    static volatile int rev = 0;
    private static GameServer instance;
    private static final ArrayDeque<String> LOG = new ArrayDeque<>();

    private final Context ctx;
    private final File www;
    private final ExecutorService pool = Executors.newFixedThreadPool(6);

    private GameServer(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.www = new File(ctx.getFilesDir(), "www");
        www.mkdirs();
    }

    static synchronized void startOnce(Context ctx) {
        if (instance != null)
            return;
        instance = new GameServer(ctx);
        Thread t = new Thread(instance::acceptLoop, "game-server");
        t.setDaemon(true);
        t.start();
    }

    static void log(String line) {
        String stamp = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        synchronized (LOG) {
            LOG.addLast(stamp + " " + line);
            while (LOG.size() > 400)
                LOG.removeFirst();
        }
        Log.i(TAG, line);
    }

    private void acceptLoop() {
        while (true) {
            try (ServerSocket server = new ServerSocket()) {
                server.setReuseAddress(true);
                server.bind(new java.net.InetSocketAddress((InetAddress) null, PORT));
                log("server listening on " + PORT);
                while (true) {
                    Socket s = server.accept();
                    pool.submit(() -> handle(s));
                }
            } catch (Exception e) {
                log("server error, restarting: " + e);
                try {
                    Thread.sleep(2000);
                } catch (InterruptedException ignored) {
                    return;
                }
            }
        }
    }

    // ---------------------------------------------------------------- request
    // handling

    private void handle(Socket s) {
        try (Socket socket = s) {
            socket.setSoTimeout(120_000);
            InputStream in = new BufferedInputStream(socket.getInputStream());
            OutputStream out = new BufferedOutputStream(socket.getOutputStream(), 64 * 1024);
            String head = readHead(in);
            if (head == null)
                return;
            String[] lines = head.split("\r\n");
            String[] first = lines[0].split(" ");
            if (first.length < 2)
                return;
            String method = first[0];
            String target = first[1];
            Map<String, String> headers = new HashMap<>();
            for (int i = 1; i < lines.length; i++) {
                int c = lines[i].indexOf(':');
                if (c > 0)
                    headers.put(lines[i].substring(0, c).trim().toLowerCase(Locale.US),
                            lines[i].substring(c + 1).trim());
            }
            String path = target, query = "";
            int q = target.indexOf('?');
            if (q >= 0) {
                path = target.substring(0, q);
                query = target.substring(q + 1);
            }
            path = URLDecoder.decode(path.replace("+", "%2B"), "UTF-8");
            long length = 0;
            try {
                length = Long.parseLong(headers.getOrDefault("content-length", "0"));
            } catch (NumberFormatException ignored) {
            }

            if (path.startsWith("/api/")) {
                try {
                    api(method, path, query, headers, in, length, out);
                } catch (Exception e) {
                    log("api " + path + " failed: " + e);
                    send(out, 500, "application/json", "{\"error\":" + JSONObject.quote(String.valueOf(e.getMessage())) + "}");
                }
            }
            else if (method.equals("GET") || method.equals("HEAD"))
                serveStatic(path, method.equals("HEAD"), out);
            else
                send(out, 405, "text/plain", "method not allowed");
            out.flush();
        } catch (Exception e) {
            log("request failed: " + e);
        }
    }

    private static String readHead(InputStream in) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        int state = 0, b;
        while ((b = in.read()) != -1) {
            buf.write(b);
            if (buf.size() > 32 * 1024)
                return null;
            if ((state == 0 || state == 2) && b == '\r')
                state++;
            else if ((state == 1 || state == 3) && b == '\n')
                state++;
            else
                state = b == '\r' ? 1 : 0;
            if (state == 4)
                return buf.toString("UTF-8");
        }
        return null;
    }

    private void api(String method, String path, String query, Map<String, String> h,
            InputStream in, long length, OutputStream out) throws Exception {
        if (path.equals("/api/ping")) {
            JSONObject o = new JSONObject();
            o.put("app", "kirillworld");
            o.put("version", BuildConfig.VERSION_NAME);
            o.put("build", BuildConfig.VERSION_CODE);
            o.put("rev", rev);
            o.put("ui", ui != null);
            send(out, 200, "application/json", o.toString());
            return;
        }
        if (!BuildConfig.KW_TOKEN.equals(h.get("x-token"))) {
            send(out, 401, "application/json", "{\"error\":\"bad token\"}");
            return;
        }
        Ui view = ui;
        switch (method + " " + (path.startsWith("/api/files/") ? "/api/files/" : path)) {
            case "GET /api/files": {
                JSONObject list = new JSONObject();
                listFiles(www, "", list);
                send(out, 200, "application/json", list.toString());
                return;
            }
            case "PUT /api/files/": {
                String rel = safe(path.substring("/api/files/".length()));
                if (rel == null) {
                    send(out, 400, "text/plain", "bad path");
                    return;
                }
                File target = new File(www, rel);
                target.getParentFile().mkdirs();
                File tmp = new File(target.getParentFile(), "." + target.getName() + ".part");
                try (OutputStream o = new FileOutputStream(tmp)) {
                    copy(in, o, length);
                }
                if (!tmp.renameTo(target)) {
                    tmp.delete();
                    send(out, 500, "text/plain", "rename failed");
                    return;
                }
                rev++;
                send(out, 200, "application/json", "{\"ok\":true,\"size\":" + target.length() + "}");
                return;
            }
            case "DELETE /api/files/": {
                String rel = safe(path.substring("/api/files/".length()));
                if (rel == null) {
                    send(out, 400, "text/plain", "bad path");
                    return;
                }
                deleteTree(new File(www, rel));
                rev++;
                send(out, 200, "application/json", "{\"ok\":true}");
                return;
            }
            case "POST /api/reset": {
                deleteTree(www);
                www.mkdirs();
                rev++;
                send(out, 200, "application/json", "{\"ok\":true}");
                return;
            }
            case "POST /api/reload": {
                if (view == null) {
                    send(out, 409, "application/json", "{\"error\":\"app is not open\"}");
                    return;
                }
                view.reload();
                send(out, 200, "application/json", "{\"ok\":true}");
                return;
            }
            case "POST /api/open": {
                if (view == null) {
                    send(out, 409, "application/json", "{\"error\":\"app is not open\"}");
                    return;
                }
                view.open(new String(readBody(in, length), StandardCharsets.UTF_8).trim());
                send(out, 200, "application/json", "{\"ok\":true}");
                return;
            }
            case "POST /api/eval": {
                if (view == null) {
                    send(out, 409, "application/json", "{\"error\":\"app is not open\"}");
                    return;
                }
                String result = view.eval(new String(readBody(in, length), StandardCharsets.UTF_8));
                send(out, 200, "application/json", result == null ? "null" : result);
                return;
            }
            case "GET /api/shot": {
                if (view == null) {
                    send(out, 409, "application/json", "{\"error\":\"app is not open\"}");
                    return;
                }
                float scale = 0.5f;
                for (String p : query.split("&"))
                    if (p.startsWith("scale="))
                        scale = Float.parseFloat(p.substring(6));
                byte[] jpeg = view.shot(scale);
                head(out, 200, "image/jpeg", jpeg.length);
                out.write(jpeg);
                return;
            }
            case "GET /api/log": {
                StringBuilder sb = new StringBuilder();
                synchronized (LOG) {
                    for (String l : LOG)
                        sb.append(l).append('\n');
                }
                send(out, 200, "text/plain; charset=utf-8", sb.toString());
                return;
            }
            case "PUT /api/apk": {
                File apk = new File(ctx.getCacheDir(), "update.apk");
                try (OutputStream o = new FileOutputStream(apk)) {
                    copy(in, o, length);
                }
                log("apk received: " + apk.length() + " bytes");
                String status = Updater.install(ctx, apk);
                send(out, 200, "application/json", "{\"status\":\"" + status + "\"}");
                return;
            }
            default:
                send(out, 404, "application/json", "{\"error\":\"unknown api\"}");
        }
    }

    private void serveStatic(String path, boolean headOnly, OutputStream out) throws IOException {
        if (path.endsWith("/"))
            path += "index.html";
        String rel = safe(path.substring(1));
        if (rel == null) {
            send(out, 400, "text/plain", "bad path");
            return;
        }
        String type = mime(rel);
        File file = new File(www, rel);
        if (file.isFile()) {
            head(out, 200, type, file.length());
            if (!headOnly)
                try (InputStream in = new FileInputStream(file)) {
                    copy(in, out, -1);
                }
            return;
        }
        for (String asset : new String[] { "web/" + rel, rel }) {
            InputStream in;
            try {
                in = ctx.getAssets().open(asset);
            } catch (IOException e) {
                continue;
            }
            try (InputStream stream = in) {
                head(out, 200, type, -1);
                if (!headOnly)
                    copy(stream, out, -1);
            }
            return;
        }
        send(out, 404, "text/plain", "not found: " + rel);
    }

    // ---------------------------------------------------------------- helpers

    /** Normalised relative path or null when it tries to escape the root. */
    private static String safe(String rel) {
        rel = rel.replace('\\', '/');
        while (rel.startsWith("/"))
            rel = rel.substring(1);
        if (rel.isEmpty())
            return null;
        for (String part : rel.split("/"))
            if (part.equals("..") || part.isEmpty())
                return null;
        return rel;
    }

    private static String mime(String name) {
        String n = name.toLowerCase(Locale.US);
        if (n.endsWith(".html"))
            return "text/html; charset=utf-8";
        if (n.endsWith(".js") || n.endsWith(".mjs"))
            return "text/javascript; charset=utf-8";
        if (n.endsWith(".css"))
            return "text/css; charset=utf-8";
        if (n.endsWith(".json"))
            return "application/json; charset=utf-8";
        if (n.endsWith(".svg"))
            return "image/svg+xml";
        if (n.endsWith(".png"))
            return "image/png";
        if (n.endsWith(".jpg") || n.endsWith(".jpeg"))
            return "image/jpeg";
        if (n.endsWith(".webp"))
            return "image/webp";
        if (n.endsWith(".mp3"))
            return "audio/mpeg";
        if (n.endsWith(".ogg"))
            return "audio/ogg";
        if (n.endsWith(".wav"))
            return "audio/wav";
        if (n.endsWith(".woff2"))
            return "font/woff2";
        return "application/octet-stream";
    }

    private static void head(OutputStream out, int code, String type, long len) throws IOException {
        StringBuilder sb = new StringBuilder();
        sb.append("HTTP/1.1 ").append(code).append(code < 300 ? " OK" : " ERR").append("\r\n");
        sb.append("Content-Type: ").append(type).append("\r\n");
        if (len >= 0)
            sb.append("Content-Length: ").append(len).append("\r\n");
        sb.append("Cache-Control: no-cache\r\n");
        sb.append("Access-Control-Allow-Origin: *\r\n");
        sb.append("Connection: close\r\n\r\n");
        out.write(sb.toString().getBytes(StandardCharsets.UTF_8));
    }

    private static void send(OutputStream out, int code, String type, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        head(out, code, type, bytes.length);
        out.write(bytes);
    }

    private static byte[] readBody(InputStream in, long length) throws IOException {
        if (length > 4 * 1024 * 1024)
            throw new IOException("body too large");
        ByteArrayOutputStream buf = new ByteArrayOutputStream();
        copy(in, buf, length);
        return buf.toByteArray();
    }

    /**
     * Copies exactly {@code length} bytes, or everything when length is negative.
     */
    private static void copy(InputStream in, OutputStream out, long length) throws IOException {
        byte[] buf = new byte[64 * 1024];
        long left = length;
        while (length < 0 || left > 0) {
            int n = in.read(buf, 0, length < 0 ? buf.length : (int) Math.min(buf.length, left));
            if (n < 0)
                break;
            out.write(buf, 0, n);
            left -= n;
        }
        if (length >= 0 && left > 0)
            throw new IOException("body truncated");
    }

    private static void listFiles(File dir, String prefix, JSONObject into) throws Exception {
        File[] files = dir.listFiles();
        if (files == null)
            return;
        for (File f : files) {
            if (f.getName().startsWith("."))
                continue;
            if (f.isDirectory())
                listFiles(f, prefix + f.getName() + "/", into);
            else
                into.put(prefix + f.getName(), md5(f));
        }
    }

    private static String md5(File f) throws Exception {
        MessageDigest md = MessageDigest.getInstance("MD5");
        try (InputStream in = new FileInputStream(f)) {
            byte[] buf = new byte[64 * 1024];
            int n;
            while ((n = in.read(buf)) > 0)
                md.update(buf, 0, n);
        }
        StringBuilder sb = new StringBuilder();
        for (byte b : md.digest())
            sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }

    private static void deleteTree(File f) {
        File[] children = f.listFiles();
        if (children != null)
            for (File c : children)
                deleteTree(c);
        f.delete();
    }

    static JSONArray unused() {
        return new JSONArray();
    }
}
