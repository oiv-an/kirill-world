// Generates black-and-white coloring pages for the coloring game (web/games/coloring/pics/*.png).
// Key: IVOL_PROXY_API_KEY from local ~/.config/ivol/ivol-proxy.env (never printed).
// Usage: node tools/make-coloring-art.mjs [id ...]   — existing files are skipped (FORCE=1 to redo).
// One request at a time with a pause (ART_PAUSE_MS, default 4000).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const OUT = path.join(ROOT, "web/games/coloring/pics");
const envFile = path.join(os.homedir(), ".config/ivol/ivol-proxy.env");
const localEnv = fs.existsSync(envFile) ? fs.readFileSync(envFile, "utf8") : "";
const KEY =
  process.env.IVOL_PROXY_API_KEY ||
  (localEnv.match(/^IVOL_PROXY_API_KEY=["']?([^"'\n]+)/m) || [])[1];
const BASE = (
  (localEnv.match(/^IVOL_PROXY_BASE_URL=["']?([^"'\n]+)/m) || [])[1] ||
  "https://api.openai.com/v1"
).replace(/\/$/, "");

const STYLE =
  "Coloring book page for a 2-year-old toddler. Pure black thick bold outlines on a pure white background, " +
  "NO color, NO gray, NO shading, NO hatching, NO texture. Very simple shapes, few LARGE closed areas that are easy " +
  "to fill with one tap, every outline fully closed with no gaps. One big friendly subject centered, filling most of " +
  "the square frame, simple ground line. No text, no letters, no numbers, no frame border.";

// [id, subject, category]
export const PAGES = [
  ["excavator", "a cute excavator with a big bucket", "tech"],
  ["firetruck", "a fire truck with a ladder", "tech"],
  ["tractor", "a farm tractor with big wheels", "tech"],
  ["dumptruck", "a dump truck", "tech"],
  ["bus", "a city bus with big windows", "tech"],
  ["car", "a small round car", "tech"],
  ["train", "a steam locomotive with one wagon", "tech"],
  ["airplane", "an airplane with a smiling face", "tech"],
  ["helicopter", "a helicopter", "tech"],
  ["rocket", "a rocket with round windows", "tech"],
  ["ship", "a boat on simple waves", "tech"],
  ["crane", "a mobile crane truck", "tech"],
  ["cat", "a sitting kitten", "animals"],
  ["dog", "a happy puppy", "animals"],
  ["bear", "a teddy bear", "animals"],
  ["bunny", "a bunny with long ears", "animals"],
  ["elephant", "a baby elephant", "animals"],
  ["lion", "a lion with a round mane", "animals"],
  ["fish", "a big round fish with bubbles", "animals"],
  ["turtle", "a turtle with a big shell", "animals"],
  ["duck", "a duckling", "animals"],
  ["owl", "a round owl on a branch", "animals"],
  ["butterfly", "a butterfly with big wings", "animals"],
  ["dino", "a friendly dinosaur", "animals"],
  ["apple", "an apple with a leaf", "things"],
  ["house", "a small house with a door, window and roof", "things"],
  ["sun", "a smiling sun with clouds", "things"],
  ["flower", "a big flower with round petals", "things"],
  ["balloons", "three balloons", "things"],
  ["icecream", "an ice cream cone with two scoops", "things"],
  ["cake", "a birthday cake with candles", "things"],
  ["tree", "a round tree with apples", "things"],
  ["ball", "a big beach ball", "things"],
  ["star", "a big smiling star", "things"],
  ["umbrella", "an umbrella with rain drops", "things"],
  ["castle", "a simple castle with two towers and flags", "things"],
];

async function generate(prompt) {
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(BASE + "/images/generations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + KEY,
      },
      body: JSON.stringify({
        model: "gpt-image-2",
        prompt,
        size: "1024x1024",
        n: 1,
      }),
      signal: AbortSignal.timeout(240000),
    });
    if (res.ok) {
      const data = (await res.json()).data?.[0]?.b64_json;
      if (!data) throw Error("no image in response");
      return Buffer.from(data, "base64");
    }
    if (attempt >= 3 || !(res.status >= 500 || res.status === 429))
      throw Error(
        "HTTP " +
          res.status +
          " " +
          (res.headers.get("x-ivol-request-id") || ""),
      );
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
}

if (!KEY) {
  console.error("no IVOL_PROXY_API_KEY");
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const jobs = PAGES.filter(([id]) => !only.length || only.includes(id)).filter(
  ([id]) =>
    process.env.FORCE === "1" || !fs.existsSync(path.join(OUT, id + ".png")),
);
const PAUSE_MS = Number(process.env.ART_PAUSE_MS || 4000);
let fails = 0;
console.log("to generate:", jobs.length);
for (let i = 0; i < jobs.length; i++) {
  if (i) await new Promise((r) => setTimeout(r, PAUSE_MS));
  const [id, subject] = jobs[i];
  const raw = path.join(OUT, id + ".raw.png"),
    out = path.join(OUT, id + ".png");
  try {
    fs.writeFileSync(raw, await generate(subject + ". " + STYLE));
    // 800px grayscale PNG keeps files small; the game thresholds it to pure black/white.
    execFileSync(
      "sips",
      [
        "-Z",
        "800",
        "-m",
        "/System/Library/ColorSync/Profiles/Generic Gray Profile.icc",
        raw,
        "--out",
        out,
      ],
      { stdio: "ignore" },
    );
    fs.unlinkSync(raw);
    console.log("ok", id, Math.round(fs.statSync(out).size / 1024) + " KB");
  } catch (e) {
    fails++;
    console.log("FAIL", id, e.message);
    try {
      fs.unlinkSync(raw);
    } catch {}
    if (/HTTP 40[123]/.test(e.message)) break;
  }
}
console.log("done, failures:", fails);
process.exitCode = fails ? 1 : 0;
