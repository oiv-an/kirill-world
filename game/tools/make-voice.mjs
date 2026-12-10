// Records Russian + English voice for the picture collection (web/games/pictures/voice/).
// 1) English names: voice/en-names.json (made once by an LLM via the proxy, editable by hand).
// 2) mp3 per language: voice/<lang>/<id>.mp3 via ElevenLabs TTS through the proxy. Existing files are skipped.
// Usage: node tools/make-voice.mjs names | node tools/make-voice.mjs tts [limit]
// Key: OPENAI_API_KEY (or IVOL_PROXY_API_KEY from local ~/.config/ivol/ivol-proxy.env), never printed.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const OUT = path.join(ROOT, "web/games/pictures/voice");
const envFile = path.join(os.homedir(), ".config/ivol/ivol-proxy.env");
const localEnv = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
const KEY =
  process.env.OPENAI_API_KEY ||
  process.env.IVOL_PROXY_API_KEY ||
  (localEnv.match(/^IVOL_PROXY_API_KEY=["']?([^"'\n]+)/m) || [])[1];
const BASE = (
  process.env.API_BASE ||
  (localEnv.match(/^IVOL_PROXY_BASE_URL=["']?([^"'\n]+)/m) || [])[1] ||
  "https://api.openai.com/v1"
).replace(/\/$/, "");
const VOICE_ID = process.env.VOICE_ID || "EXAVITQu4vr4xnSDxMaL"; // Sarah, warm female
const LANGS = ["ru", "en"];

const src = fs.readFileSync(path.join(ROOT, "public/catalog.js"), "utf8");
const catalog = JSON.parse(
  src.slice(src.indexOf("["), src.lastIndexOf("]") + 1),
);
const entries = [];
for (const t of catalog) {
  entries.push({ id: t.id, ru: t.title });
  for (const it of t.items)
    entries.push({ id: it.id, ru: it.title, hint: it.en });
}
// Extra words from the other games (English given explicitly, no LLM needed).
const readJson = (rel) => {
  const f = path.join(ROOT, rel);
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : null;
};
const ws = readJson("web/games/workshop/scenarios.json");
if (ws) {
  for (const [id, v] of Object.entries(ws.items))
    entries.push({ id: "ws-" + id, ru: v[1], en: v[2] });
  for (const w of ws.worlds)
    entries.push({ id: "ws-world-" + w.id, ru: w.name, en: w.en });
  for (const s of ws.stories)
    entries.push({ id: "ws-story-" + s.id, ru: s.name, en: s.en });
}
const pz = readJson("web/games/puzzle/config.json");
if (pz)
  for (const p of pz.pics)
    if (p.en) entries.push({ id: "pz-" + p.id, ru: p.say, en: p.en });
const mc = readJson("web/games/puzzle/machines.json");
if (mc)
  for (const m of mc.machines) {
    entries.push({ id: "mc-" + m.id, ru: m.name, en: m.en });
    for (const part of m.parts)
      entries.push({
        id: "mc-" + m.id + "-" + part.id,
        ru: part.name,
        en: part.en,
      });
  }
const hub = readJson("web/games.json");
if (hub)
  for (const g of hub)
    if (g.en)
      entries.push({ id: "hub-" + g.id, ru: g.say || g.title, en: g.en });
fs.mkdirSync(OUT, { recursive: true });
const namesFile = path.join(OUT, "en-names.json");

async function names() {
  const list = entries
    .filter((e) => !e.en)
    .map(
      (e) => e.id + " | " + e.ru + (e.hint ? " | " + e.hint.slice(0, 60) : ""),
    )
    .join("\n");
  const res = await fetch(BASE + "/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + KEY,
    },
    body: JSON.stringify({
      model: "gpt-5.4-mini",
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You translate picture-book words for a 2-year-old. Return JSON object {id: english}. English must be the simplest common name a parent says to a toddler, 1-3 words, lowercase except proper nouns, no articles. Translate the Russian word (column 2); column 3 is context only.",
        },
        { role: "user", content: list },
      ],
    }),
    signal: AbortSignal.timeout(280000),
  });
  if (!res.ok)
    throw Error("HTTP " + res.status + " " + (await res.text()).slice(0, 300));
  const map = JSON.parse((await res.json()).choices[0].message.content);
  const missing = entries.filter((e) => !map[e.id]);
  fs.writeFileSync(namesFile, JSON.stringify(map, null, 1) + "\n");
  console.log(
    "names:",
    Object.keys(map).length,
    "missing:",
    missing.map((e) => e.id).join(", ") || "none",
  );
}

async function tts(text, lang) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(
      BASE + "/text-to-speech/" + VOICE_ID + "?output_format=mp3_44100_64",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + KEY,
        },
        body: JSON.stringify({
          model_id: "eleven_v4",
          language_code: lang,
          text,
          voice_settings: { stability: 0.5, similarity_boost: 0.75 },
        }),
        signal: AbortSignal.timeout(120000),
      },
    );
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (attempt >= 6 || !(res.status >= 500 || res.status === 429))
      throw Error(
        "HTTP " +
          res.status +
          " " +
          (res.headers.get("x-ivol-request-id") || ""),
      );
    await new Promise((r) =>
      setTimeout(r, attempt * (res.status === 429 ? 8000 : 4000)),
    );
  }
}

async function record(limit) {
  const en = JSON.parse(fs.readFileSync(namesFile, "utf8"));
  const jobs = [];
  for (const lang of LANGS) {
    fs.mkdirSync(path.join(OUT, lang), { recursive: true });
    for (const e of entries) {
      const file = path.join(OUT, lang, e.id + ".mp3");
      if (fs.existsSync(file)) continue;
      const word = lang === "ru" ? e.ru : e.en || en[e.id];
      if (!word) continue;
      // Capitalised word + full stop: calm "naming" intonation.
      jobs.push({
        file,
        lang,
        text: word.charAt(0).toUpperCase() + word.slice(1) + ".",
      });
    }
  }
  const todo = limit ? jobs.slice(0, limit) : jobs;
  console.log("to record:", todo.length);
  let ok = 0,
    fail = 0,
    stop = false;
  // One request at a time with a pause between them (Ivan 2026-12-10: slow down).
  const PAUSE_MS = Number(process.env.VOICE_PAUSE_MS || 2500);
  while (todo.length && !stop) {
    const j = todo.shift();
    try {
      fs.writeFileSync(j.file, await tts(j.text, j.lang));
      ok++;
      if (ok % 25 === 0) console.log("  ok", ok, "left", todo.length);
    } catch (e) {
      fail++;
      console.log("FAIL", j.lang, path.basename(j.file), e.message);
      if (/HTTP 40[123]/.test(e.message) || fail > 25) stop = true;
    }
    if (todo.length) await new Promise((r) => setTimeout(r, PAUSE_MS));
  }
  fs.writeFileSync(
    path.join(OUT, "voice.json"),
    JSON.stringify({ langs: LANGS, gap: 350 }, null, 1) + "\n",
  );
  console.log("recorded", ok, "failed", fail);
  process.exitCode = fail ? 1 : 0;
}

if (!KEY) {
  console.error("no key");
  process.exit(1);
}
const [cmd, arg] = process.argv.slice(2);
if (cmd === "names") await names();
else if (cmd === "tts") await record(Number(arg || 0));
else console.log("usage: names | tts [limit]");
