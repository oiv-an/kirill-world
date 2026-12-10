#!/usr/bin/env node
// Mac downloader for KidTube offline cartoons.
// Polls the tablet download queue, downloads videos with yt-dlp (max 720p)
// and uploads mp4 + thumbnail to the tablet.
// Usage: node scripts/offline-worker.mjs [tablet IP]   (stop with Ctrl+C)

import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TABLET = process.argv[2] || "192.168.1.124";
const BASE = `http://${TABLET}:8080`;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = path.join(ROOT, "offline-cache");
const MAX_HEIGHT = 720;
const FORMAT = [
  `bv*[height<=${MAX_HEIGHT}][vcodec^=avc1]+ba[ext=m4a]`,
  `b[height<=${MAX_HEIGHT}][ext=mp4]`,
  `bv*[height<=${MAX_HEIGHT}]+ba`,
  `b[height<=${MAX_HEIGHT}]`,
  "b",
].join("/");
const YTDLP_COMMON = ["--no-warnings", "--js-runtimes", "node"];

fs.mkdirSync(CACHE, { recursive: true });
const log = (...a) => console.log(new Date().toLocaleTimeString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(p, options = {}) {
  const res = await fetch(BASE + p, {
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

const setStatus = (id, body) =>
  api(`/api/offline/queue/${encodeURIComponent(id)}`, {
    method: "POST",
    body: JSON.stringify(body),
  }).catch((e) => log("status update failed:", e.message));

/** Runs yt-dlp; onLine gets every stdout/stderr line. Resolves with stdout. */
function ytdlp(args, onLine) {
  return new Promise((resolve, reject) => {
    const p = spawn("yt-dlp", [...YTDLP_COMMON, ...args]);
    let out = "";
    let lastErr = "";
    const handle = (buf, isErr) => {
      const text = buf.toString();
      if (!isErr) out += text;
      for (const line of text.split(/\r?\n/)) {
        if (!line.trim()) continue;
        if (isErr) lastErr = line.trim();
        onLine?.(line);
      }
    };
    p.stdout.on("data", (b) => handle(b, false));
    p.stderr.on("data", (b) => handle(b, true));
    p.on("error", reject);
    p.on("close", (code) =>
      code === 0
        ? resolve(out)
        : reject(new Error(lastErr || `yt-dlp exited with ${code}`)),
    );
  });
}

/** Streams a file to the tablet with progress. */
function upload(url, file, onProgress) {
  return new Promise((resolve, reject) => {
    const size = fs.statSync(file).size;
    const req = http.request(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/octet-stream",
          "Content-Length": size,
        },
        timeout: 120000,
      },
      (res) => {
        let body = "";
        res.on("data", (d) => (body += d));
        res.on("end", () =>
          res.statusCode === 200
            ? resolve(body)
            : reject(
                new Error(
                  `Upload failed: HTTP ${res.statusCode} ${body.slice(0, 200)}`,
                ),
              ),
        );
      },
    );
    req.on("timeout", () =>
      req.destroy(new Error("Upload stalled (no data for 2 min)")),
    );
    req.on("error", reject);
    let sent = 0;
    const stream = fs.createReadStream(file, { highWaterMark: 1024 * 1024 });
    stream.on("data", (chunk) => {
      sent += chunk.length;
      onProgress(Math.floor((sent * 100) / size));
    });
    stream.on("error", reject);
    stream.pipe(req);
  });
}

async function processPlaylist(item) {
  await setStatus(item.id, {
    status: "downloading",
    progress: "0",
    title: "Reading playlist…",
  });
  const out = await ytdlp([
    "--flat-playlist",
    "--print",
    "%(id)s\t%(title)s",
    item.url,
  ]);
  const entries = out
    .split("\n")
    .map((l) => l.split("\t"))
    .filter(([id]) => /^[A-Za-z0-9_-]{11}$/.test(id || ""));
  for (const [id, title] of entries) {
    await api("/api/offline/queue", {
      method: "POST",
      body: JSON.stringify({
        url: `https://www.youtube.com/watch?v=${id}`,
        title,
      }),
    });
  }
  await setStatus(item.id, {
    status: "done",
    progress: "100",
    title: `Playlist: ${entries.length} videos added to the queue`,
  });
  log(`playlist expanded: ${entries.length} videos`);
}

async function processVideo(item) {
  await setStatus(item.id, { status: "downloading", progress: "0" });
  const meta = JSON.parse(await ytdlp(["-J", "--no-playlist", item.url]));
  const id = meta.id;
  const title = meta.title || item.title || id;
  const duration = Math.round(meta.duration || 0);
  log(`⬇ ${title} (${Math.round(duration / 60)} min)`);
  await setStatus(item.id, { status: "downloading", progress: "0", title });

  const file = path.join(CACHE, `${id}.mp4`);
  if (!fs.existsSync(file)) {
    let lastSent = 0;
    // Video and audio are separate streams: video counts 0-90%, audio 90-100%.
    let stream = 0;
    await ytdlp(
      [
        "-f",
        FORMAT,
        "--merge-output-format",
        "mp4",
        "--remux-video",
        "mp4",
        "--no-playlist",
        "--newline",
        "--no-part",
        "-o",
        path.join(CACHE, `${id}.%(ext)s`),
        item.url,
      ],
      (line) => {
        if (line.startsWith("[download] Destination:")) stream++;
        const m = line.match(/\[download\]\s+([\d.]+)%/);
        if (!m) return;
        const pct = Number(m[1]);
        const total = stream <= 1 ? pct * 0.9 : 90 + pct * 0.1;
        if (Date.now() - lastSent > 3000) {
          lastSent = Date.now();
          setStatus(item.id, { progress: String(Math.floor(total)) });
          process.stdout.write(`\r   ${total.toFixed(1)}%   `);
        }
      },
    );
    process.stdout.write("\n");
  } else log("   already in offline-cache, skipping download");
  if (!fs.existsSync(file))
    throw new Error("yt-dlp finished but the mp4 file is missing");

  await setStatus(item.id, { status: "uploading", progress: "0" });
  // Thumbnail first, so the video entry gets it immediately.
  try {
    const img = await fetch(`https://i.ytimg.com/vi/${id}/hqdefault.jpg`, {
      signal: AbortSignal.timeout(15000),
    });
    if (img.ok) {
      await fetch(`${BASE}/api/offline/${encodeURIComponent(id)}/thumb`, {
        method: "POST",
        body: Buffer.from(await img.arrayBuffer()),
        signal: AbortSignal.timeout(15000),
      });
    }
  } catch (e) {
    log("   thumbnail skipped:", e.message);
  }

  const size = fs.statSync(file).size;
  log(`📤 uploading ${(size / 1e6).toFixed(0)} MB to the tablet…`);
  let lastSent = 0;
  const q = new URLSearchParams({
    key: id,
    title,
    duration: String(duration),
    queueId: item.id,
  });
  await upload(`${BASE}/api/offline/upload?${q}`, file, (pct) => {
    if (Date.now() - lastSent > 2000) {
      lastSent = Date.now();
      setStatus(item.id, { progress: String(pct) });
    }
  });
  log(`✅ ${title} is on the tablet`);
}

// Heartbeat: the panel shows whether this downloader is running.
setInterval(() => {
  fetch(`${BASE}/api/offline/queue?worker=1`, {
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}, 10000);

log(`KidTube offline downloader → ${BASE} (cache: ${CACHE}). Ctrl+C to stop.`);
let offlineLogged = false;
for (;;) {
  let queue;
  try {
    queue = await api("/api/offline/queue?worker=1");
    offlineLogged = false;
  } catch (e) {
    if (!offlineLogged) log(`tablet unreachable (${e.message}), retrying…`);
    offlineLogged = true;
    await sleep(5000);
    continue;
  }
  const item = queue.find((i) => i.status === "queued");
  if (!item) {
    await sleep(3000);
    continue;
  }
  try {
    if (/[?&]list=/.test(item.url) && !/[?&]v=/.test(item.url))
      await processPlaylist(item);
    else await processVideo(item);
  } catch (e) {
    log(`❌ ${item.title || item.url}: ${e.message}`);
    await setStatus(item.id, {
      status: "error",
      error: e.message.slice(0, 300),
    });
  }
}
