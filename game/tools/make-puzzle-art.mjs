// Generates square cartoon pictures for the puzzle game (web/games/puzzle/pics/*.jpg).
// Key: OPENAI_API_KEY (or IVOL_PROXY_API_KEY from local ~/.config/ivol/ivol-proxy.env), never printed.
// Usage: node tools/make-puzzle-art.mjs [id ...]   — existing files are skipped (FORCE=1 to redo).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const OUT = path.join(ROOT, "web/games/puzzle/pics");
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

const STYLE =
  "Children's picture book illustration for a 2-year-old, square composition. " +
  "One big friendly subject filling most of the frame, centered, thick soft outlines, flat bright cheerful colors, " +
  "gentle smiling face where it fits, simple colorful background (sky, grass, hills) with clearly different colors " +
  "in the top, middle and bottom so puzzle pieces are easy to tell apart. No text, no letters, no numbers, no frame, " +
  "no scary details, no small clutter.";

export const PICS = [
  ["excavator", "a yellow excavator digging sand on a sunny construction site"],
  ["firetruck", "a red fire truck with a ladder on a sunny street"],
  ["train", "a colorful steam train with three wagons on green hills"],
  ["rocket", "a red and white rocket flying among stars and a smiling moon"],
  ["airplane", "a blue airplane flying above white clouds over a green field"],
  ["bear", "a cute brown teddy bear sitting in a meadow with flowers"],
  ["cat", "a fluffy orange kitten playing with a ball of yarn on a rug"],
  ["puppy", "a happy spotted puppy with a red collar on green grass"],
  ["dino", "a friendly green dinosaur with a long neck near a palm tree"],
  [
    "fish",
    "a big colorful smiling fish under the sea with bubbles and seaweed",
  ],
  ["tractor", "a green farm tractor in a field with a red barn behind"],
  ["bus", "a yellow school bus on a road with trees and blue sky"],
  // Batch 2 (2026-12-10): more variety so the child does not repeat the same set.
  ["helicopter", "a red rescue helicopter flying over green hills and a lake"],
  [
    "dumptruck",
    "an orange dump truck carrying a pile of sand on a construction road",
  ],
  [
    "crane",
    "a tall yellow tower crane lifting a blue block next to a building",
  ],
  [
    "police",
    "a friendly blue and white police car on a city street with trees",
  ],
  ["ambulance", "a white ambulance car with red stripes on a sunny street"],
  ["ship", "a big red and white ship sailing on blue sea waves with seagulls"],
  ["submarine", "a yellow submarine under the sea with fish and coral"],
  ["motorbike", "a shiny red motorbike on a country road with sunflowers"],
  ["racecar", "a green race car on a racetrack with checkered flags"],
  ["balloon", "a striped hot air balloon floating above fields and a river"],
  ["garbagetruck", "a green garbage truck on a clean street with houses"],
  [
    "bulldozer",
    "a yellow bulldozer pushing a pile of dirt on a construction site",
  ],
  ["lion", "a friendly smiling lion with a big golden mane on the savanna"],
  ["elephant", "a cute gray baby elephant splashing water near a pond"],
  [
    "giraffe",
    "a tall spotted giraffe eating leaves from a tree under blue sky",
  ],
  ["monkey", "a playful brown monkey hanging on a jungle vine with bananas"],
  ["penguin", "a cute penguin standing on ice with snowy mountains behind"],
  ["owl", "a round friendly owl sitting on a tree branch under the moon"],
  ["cow", "a black and white cow on a green farm meadow with a red barn"],
  ["horse", "a brown horse running across a green meadow with flowers"],
  ["duck", "a yellow duckling swimming in a blue pond with water lilies"],
  ["rabbit", "a fluffy white bunny with a carrot in a flower garden"],
  ["turtle", "a smiling green sea turtle swimming in clear blue water"],
  ["butterfly", "a big colorful butterfly on a pink flower in a garden"],
  ["ladybug", "a red ladybug with black spots on a big green leaf"],
  ["octopus", "a friendly purple octopus waving on the sandy sea floor"],
  [
    "unicorn",
    "a white unicorn with a rainbow mane on a green hill with a rainbow",
  ],
  ["castle", "a colorful fairy-tale castle with flags on a green hill"],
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
    if (attempt >= 3 || !(res.status >= 500 || res.status === 429)) {
      throw Error(
        "HTTP " +
          res.status +
          " " +
          (res.headers.get("x-ivol-request-id") || ""),
      );
    }
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
}

if (!KEY) {
  console.error("no IVOL_PROXY_API_KEY");
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv.slice(2);
const jobs = PICS.filter(([id]) => !only.length || only.includes(id)).filter(
  ([id]) =>
    process.env.FORCE === "1" || !fs.existsSync(path.join(OUT, id + ".jpg")),
);
let fails = 0;
// One request at a time with a pause between them (Ivan 2026-12-10: do not go fast).
const PAUSE_MS = Number(process.env.ART_PAUSE_MS || 4000);
const queue = [...jobs];
console.log("to generate:", queue.length);
await Promise.all(
  [0].map(async () => {
    while (queue.length) {
      if (queue.length < jobs.length)
        await new Promise((r) => setTimeout(r, PAUSE_MS));
      const [id, subject] = queue.shift();
      const png = path.join(OUT, id + ".png"),
        jpg = path.join(OUT, id + ".jpg");
      try {
        fs.writeFileSync(png, await generate(subject + ". " + STYLE));
        execFileSync(
          "sips",
          [
            "-Z",
            "900",
            "-s",
            "format",
            "jpeg",
            "-s",
            "formatOptions",
            "82",
            png,
            "--out",
            jpg,
          ],
          { stdio: "ignore" },
        );
        fs.unlinkSync(png);
        console.log("ok", id, Math.round(fs.statSync(jpg).size / 1024) + " KB");
      } catch (e) {
        fails++;
        console.log("FAIL", id, e.message);
        try {
          fs.unlinkSync(png);
        } catch {}
        if (/HTTP 40[123]/.test(e.message)) queue.length = 0;
      }
    }
  }),
);
console.log("done, failures:", fails);
process.exitCode = fails ? 1 : 0;
