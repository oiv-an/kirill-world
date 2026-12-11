// Downloads real sound recordings from Wikimedia Commons (free licenses only) for the «Звуки» game.
// Usage: node tools/fetch-sounds.mjs <outDir>   (outDir = scratch folder for raw downloads)
// For each id: search Commons audio by query, skip pronunciation/speech files, take the first
// result with a free license and a reasonable duration. Sequential with pauses (Commons rate-limits).
// Writes <outDir>/<group>/<id>.<ext> and appends to <outDir>/licenses.txt. Existing files are skipped.
import fs from "node:fs";
import path from "node:path";

const OUT = process.argv[2];
if (!OUT) throw Error("usage: node tools/fetch-sounds.mjs <outDir>");
const UA = { "User-Agent": "KidTube/1.0" };
const API = "https://commons.wikimedia.org/w/api.php?format=json&action=query&";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [group, id, query, optional exact title]
const ONLY = process.argv[3] ? new Set(process.argv[3].split(",")) : null;
const LIST_ALL = [
  ["animals", "horse", "horse neigh"],
  ["animals", "goat", "goat bleat"],
  ["animals", "donkey", "Equus asinus braying"],
  ["animals", "rooster", "rooster crowing", "Medium rooster crowing.ogg"],
  ["animals", "lion", "Panthera leo roaring"],
  ["animals", "elephant", "elephant trumpet"],
  ["animals", "wolf", "wolf howl"],
  ["animals", "monkey", "monkey call"],
  ["animals", "turkey", "turkey gobble"],
  ["animals", "goose", "Anser anser call"],
  ["animals", "tiger", "Panthera tigris roar"],
  ["animals", "bear", "bear growl"],
  ["animals", "mouse", "mouse squeaking"],
  ["animals", "bee", "bee buzzing"],
  ["birds", "sparrow", "Passer domesticus song"],
  ["birds", "crow", "Corvus corone call"],
  ["birds", "owl", "Bubo bubo call"],
  ["birds", "cuckoo", "Cuculus canorus call"],
  ["birds", "pigeon", "pigeon cooing"],
  ["birds", "seagull", "Larus argentatus call"],
  ["birds", "woodpecker", "woodpecker drumming"],
  ["birds", "parrot", "Ara macao call"],
  ["birds", "nightingale", "Luscinia megarhynchos song"],
  ["birds", "magpie", "Pica pica call"],
  ["birds", "tit", "Parus major song"],
  ["birds", "swan", "Cygnus olor call"],
  ["things", "carhorn", "car horn"],
  ["things", "train", "steam train whistle"],
  ["things", "phone", "telephone ringing"],
  ["things", "clock", "clock ticking"],
  ["things", "doorbell", "doorbell"],
  ["things", "water", "water tap running"],
  ["things", "vacuum", "vacuum cleaner"],
  ["things", "siren", "ambulance siren"],
  ["things", "airplane", "airplane jet flyover"],
  ["things", "bicyclebell", "bicycle bell"],
  ["things", "motorcycle", "motorcycle engine"],
  ["things", "rain", "rain sound"],
  ["things", "thunder", "thunder"],
  ["things", "kettle", "kettle whistle"],
  ["things", "knock", "knocking on door"],
  ["things", "helicopter", "helicopter"],
  // Second pass with exact titles (search picks failed on 429 or were wrong).
  ["things", "knock", "", "Knock on door.wav"],
  ["things", "knock", "", "Knocking on wood or door.ogg"],
  ["things", "helicopter", "", "Helicopter flying overhead.wav"],
];
// Optional 2nd arg: comma list of ids to fetch only those (e.g. knock,helicopter).
const LIST = ONLY ? LIST_ALL.filter((r) => ONLY.has(r[1])) : LIST_ALL;

const BAD =
  /^(File:)?([A-Z][a-z]{1,2}(-[a-z]{2})?-|LL-|Q\d)|pronunc|word|article|speech|song by|interview|fox ?trot|\(1[89]\d\d\)|noxville|\.mid$|\.webm$|\.mpg$/i;
const FREE =
  /^(CC0|Public domain|CC BY(-SA)? [1-4]\.0|CC BY(-SA)? 2\.5|PD|Attribution$)/i;

async function get(url) {
  for (let a = 0; a < 6; a++) {
    const r = await fetch(url, { headers: UA }).catch(() => null);
    if (r && r.ok) return r;
    console.log("  retry", r ? r.status : "net");
    await sleep(15000 * (a + 1));
  }
  throw Error("failed " + url);
}
const tryGet = (url) =>
  get(url).catch((e) => (console.log("  " + e.message), null));

async function info(title) {
  const j = await (
    await get(
      API +
        "prop=imageinfo&iiprop=url|extmetadata|size|mime&titles=" +
        encodeURIComponent(title),
    )
  ).json();
  return Object.values(j.query.pages)[0].imageinfo?.[0];
}

const licFile = path.join(OUT, "licenses.txt");
for (const [group, id, q, exact] of LIST) {
  fs.mkdirSync(path.join(OUT, group), { recursive: true });
  const have = fs
    .readdirSync(path.join(OUT, group))
    .find((f) => f.startsWith(id + "."));
  if (have) {
    console.log(group, id, "skip");
    continue;
  }
  let titles = [];
  if (exact) titles = ["File:" + exact];
  else {
    const r = await tryGet(
      API +
        "list=search&srnamespace=6&srlimit=15&srsearch=" +
        encodeURIComponent(q + " filetype:audio"),
    );
    if (!r) continue;
    const j = await r.json().catch(() => ({}));
    titles = (j.query?.search || [])
      .map((r) => r.title)
      .filter((t) => !BAD.test(t));
    await sleep(2500);
  }
  let done = false;
  for (const t of titles.slice(0, 4)) {
    const ii = await info(t).catch(() => null);
    await sleep(2500);
    if (!ii) continue;
    const m = ii.extmetadata || {};
    const lic = m.LicenseShortName?.value || "";
    const dur = Number(ii.duration || 0);
    if (!FREE.test(lic)) {
      console.log("  skip license", t, lic);
      continue;
    }
    if (ii.size > 6e6) {
      console.log("  skip size", t, ii.size);
      continue;
    }
    const ext = t.split(".").pop().toLowerCase();
    const res = await tryGet(ii.url);
    if (!res) break;
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(path.join(OUT, group, id + "." + ext), buf);
    const artist = (m.Artist?.value || "")
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);
    const line = [
      group + "/" + id,
      t.replace(/^File:/, ""),
      lic,
      artist,
      "https://commons.wikimedia.org/wiki/" + encodeURI(t.replace(/ /g, "_")),
    ].join(" | ");
    fs.appendFileSync(licFile, line + "\n");
    console.log(line, buf.length, dur || "");
    done = true;
    await sleep(3500);
    break;
  }
  if (!done)
    console.log(group, id, "NOT FOUND", titles.slice(0, 4).join(" ; "));
}
