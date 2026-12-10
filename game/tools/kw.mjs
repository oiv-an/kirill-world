#!/usr/bin/env node
// Remote control for the "Мир Кирилла" app on the tablet (built-in server, port 8090).
//
//   node tools/kw.mjs ping                 is the app alive, which build
//   node tools/kw.mjs push                 sync web/ to the tablet (only changed files) + reload page
//   node tools/kw.mjs watch                push automatically on every save in web/
//   node tools/kw.mjs reload               reload the current page
//   node tools/kw.mjs open games/puzzle/   open a page
//   node tools/kw.mjs eval "puzzle.stage"  run JS in the page, print the result
//   node tools/kw.mjs shot [file.jpg]      screenshot of the tablet screen (default .tools/shot.jpg)
//   node tools/kw.mjs log                  server + JS console log
//   node tools/kw.mjs reset                drop all pushed files (back to the APK version)
//   node tools/kw.mjs apk [file.apk]       self-update the app (parent confirms on tablet)
//   node tools/kw.mjs serve [port]         local preview on the Mac: web/ + public/ (default 8095)
//
// Host: KW_HOST env (default 192.168.1.124). Token: .kw-token in the project root.
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const WEB = path.join(ROOT, "web");
const HOST = process.env.KW_HOST || "192.168.1.124";
const PORT = process.env.KW_PORT || "8080";
const BASE =
  "http://" + HOST + ":" + PORT + (PORT === "8080" ? "/api/kw" : "/api");
const TOKEN = fs.readFileSync(path.join(ROOT, ".kw-token"), "utf8").trim();
const [cmd = "ping", ...args] = process.argv.slice(2);

async function api(method, p, body, timeout = 20000) {
  const suffix = p.startsWith("/api") ? p.slice(4) : p;
  const res = await fetch(BASE + suffix, {
    method,
    headers: { "X-Token": TOKEN },
    body,
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok)
    throw Error(
      method +
        " " +
        p +
        " → HTTP " +
        res.status +
        " " +
        (await res.text()).slice(0, 200),
    );
  return res;
}

function walk(dir, prefix = "", out = {}) {
  for (const name of fs.readdirSync(dir)) {
    if (name.startsWith(".")) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) walk(full, prefix + name + "/", out);
    else out[prefix + name] = full;
  }
  return out;
}
const md5 = (file) =>
  crypto.createHash("md5").update(fs.readFileSync(file)).digest("hex");

async function push({ reload = true } = {}) {
  const remote = await (await api("GET", "/api/files")).json();
  const local = walk(WEB);
  let sent = 0,
    removed = 0;
  for (const [rel, file] of Object.entries(local)) {
    if (remote[rel] === md5(file)) continue;
    await api(
      "PUT",
      "/api/files/" + encodeURI(rel),
      fs.readFileSync(file),
      120000,
    );
    console.log("  ↑ " + rel);
    sent++;
  }
  for (const rel of Object.keys(remote)) {
    if (local[rel]) continue;
    await api("DELETE", "/api/files/" + encodeURI(rel));
    console.log("  ✕ " + rel);
    removed++;
  }
  console.log(
    "pushed " +
      sent +
      ", removed " +
      removed +
      ", unchanged " +
      (Object.keys(local).length - sent),
  );
  if (reload && (sent || removed)) {
    try {
      await api("POST", "/api/reload");
      console.log("page reloaded");
    } catch (e) {
      console.log("reload skipped: " + e.message);
    }
  }
}

function serve(port) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript",
    ".css": "text/css",
    ".json": "application/json",
    ".jpg": "image/jpeg",
    ".png": "image/png",
    ".svg": "image/svg+xml",
  };
  http
    .createServer((req, res) => {
      let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      if (p === "/kw.apk") {
        // First install without USB: open http://<mac-ip>:<port>/kw.apk in the tablet browser.
        const apk = path.join(
          ROOT,
          "../android/app/build/outputs/apk/debug/app-debug.apk",
        );
        res.writeHead(200, {
          "Content-Type": "application/vnd.android.package-archive",
          "Content-Length": fs.statSync(apk).size,
          "Content-Disposition": 'attachment; filename="kirillworld.apk"',
        });
        fs.createReadStream(apk).pipe(res);
        return;
      }
      if (p.endsWith("/")) p += "index.html";
      if (p.includes("..")) {
        res.writeHead(400).end();
        return;
      }
      for (const base of [WEB, path.join(ROOT, "public")]) {
        const f = path.join(base, p);
        if (fs.existsSync(f) && fs.statSync(f).isFile()) {
          res.writeHead(200, {
            "Content-Type":
              types[path.extname(f)] || "application/octet-stream",
            "Cache-Control": "no-cache",
          });
          fs.createReadStream(f).pipe(res);
          return;
        }
      }
      res.writeHead(404).end("not found");
    })
    .listen(port, process.env.LAN === "1" ? "0.0.0.0" : "127.0.0.1", () =>
      console.log("preview: http://127.0.0.1:" + port + "/"),
    );
}

try {
  switch (cmd) {
    case "ping":
      console.log(
        await (await api("GET", "/api/ping", undefined, 5000)).text(),
      );
      break;
    case "push":
      await push({ reload: !args.includes("--no-reload") });
      break;
    case "watch": {
      await push();
      let timer = null;
      fs.watch(WEB, { recursive: true }, () => {
        clearTimeout(timer);
        timer = setTimeout(
          () => push().catch((e) => console.log("push failed: " + e.message)),
          400,
        );
      });
      console.log("watching web/ …");
      break;
    }
    case "reload":
      await api("POST", "/api/reload");
      console.log("ok");
      break;
    case "open":
      await api("POST", "/api/open", args[0] || "index.html");
      console.log("ok");
      break;
    case "eval":
      console.log(
        await (await api("POST", "/api/eval", args.join(" "))).text(),
      );
      break;
    case "shot": {
      const file = args[0] || path.join(ROOT, ".tools/shot.jpg");
      const scale = process.env.SCALE || "0.5";
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        Buffer.from(
          await (await api("GET", "/api/shot?scale=" + scale)).arrayBuffer(),
        ),
      );
      console.log(file);
      break;
    }
    case "log":
      process.stdout.write(await (await api("GET", "/api/log")).text());
      break;
    case "reset":
      await api("POST", "/api/reset");
      await api("POST", "/api/reload").catch(() => {});
      console.log("ok");
      break;
    case "apk": {
      const file =
        args[0] ||
        path.join(ROOT, "../android/app/build/outputs/apk/debug/app-debug.apk");
      console.log(
        "uploading " + Math.round(fs.statSync(file).size / 1048576) + " MB …",
      );
      console.log(
        await (
          await api("PUT", "/api/apk", fs.readFileSync(file), 280000)
        ).text(),
      );
      break;
    }
    case "serve":
      serve(Number(args[0] || 8095));
      break;
    default:
      console.log("unknown command: " + cmd);
      process.exitCode = 2;
  }
} catch (e) {
  console.error("error: " + e.message);
  process.exitCode = 1;
}
