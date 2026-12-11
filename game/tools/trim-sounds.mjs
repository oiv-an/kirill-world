// Converts raw downloads (from fetch-sounds.mjs) into short game clips:
// node tools/trim-sounds.mjs <srcDir>  -> web/sounds/<group>/<id>.mp3 (+ web/sounds/LICENSES.txt)
// Cuts leading silence, keeps at most MAX seconds (per-id overrides below), fades, loudnorm, mono mp3.
// Already converted clips are skipped unless the raw file is newer. Requires ffmpeg.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const SRC = process.argv[2];
if (!SRC) throw Error("usage: node tools/trim-sounds.mjs <srcDir>");
const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  "..",
);
const OUT = path.join(ROOT, "web/sounds");
const MAX = 3;
// id -> [startSeconds, maxSeconds] when the default (skip silence, 3 s) is not right.
const CUT = {
  goat: [0, 2.5],
  wolf: [0, 4],
  rooster: [0, 4],
  bee: [0, 2.5],
  rain: [2, 3],
  thunder: [0, 4],
  train: [0, 3.5],
  siren: [0, 3.5],
};

for (const group of fs.readdirSync(SRC)) {
  const dir = path.join(SRC, group);
  if (!fs.statSync(dir).isDirectory()) continue;
  fs.mkdirSync(path.join(OUT, group), { recursive: true });
  for (const f of fs.readdirSync(dir)) {
    const id = f.replace(/\.[^.]+$/, "");
    const src = path.join(dir, f);
    const dst = path.join(OUT, group, id + ".mp3");
    if (
      fs.existsSync(dst) &&
      fs.statSync(dst).mtimeMs > fs.statSync(src).mtimeMs
    )
      continue;
    const [ss, max] = CUT[id] || [0, MAX];
    const af = [
      "silenceremove=start_periods=1:start_threshold=-38dB:start_silence=0.05",
      `atrim=0:${max}`,
      "afade=t=in:d=0.02",
      "areverse",
      "afade=t=in:d=0.25",
      "areverse",
      "loudnorm=I=-16:TP=-1.5",
    ].join(",");
    try {
      execFileSync(
        "ffmpeg",
        [
          "-hide_banner",
          "-loglevel",
          "error",
          "-y",
          "-ss",
          String(ss),
          "-i",
          src,
          "-af",
          af,
          "-ac",
          "1",
          "-ar",
          "44100",
          "-b:a",
          "96k",
          dst,
        ],
        { timeout: 60000 },
      );
      const dur = execFileSync("ffprobe", [
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "csv=p=0",
        dst,
      ])
        .toString()
        .trim();
      console.log(group + "/" + id, dur);
    } catch (e) {
      console.log("FAIL", group + "/" + id, e.message.slice(0, 200));
    }
  }
}
// Credits: piano/animal originals + everything fetched.
const lic = [
  path.join(ROOT, "web/games/piano/sounds/LICENSES.txt"),
  path.join(SRC, "licenses.txt"),
]
  .filter((p) => fs.existsSync(p))
  .map((p) => fs.readFileSync(p, "utf8").trim())
  .join("\n");
fs.writeFileSync(
  path.join(OUT, "LICENSES.txt"),
  "Sound recordings from Wikimedia Commons (group/id | file | license | author | source):\n" +
    lic +
    "\n",
);
