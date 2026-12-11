import fs from "fs";
const list = {dog:"Barking of a dog.ogg", cat:"Meow.ogg", cow:"Single Cow Moo.ogg", frog:"Single Frog Croak.oga", pig:"Mudchute pig 1.ogg", hen:"Hen announcing shes lain an egg.ogg", duck:"Pekin duck & mallard.ogg", sheep:"Sheep bleat.ogg"};
const UA = {"User-Agent":"KidTube/1.0"};
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function get(u) {
  for (let a = 0; a < 5; a++) {
    const r = await fetch(u, {headers: UA});
    if (r.ok) return r;
    console.log("  retry", r.status); await sleep(8000 * (a + 1));
  }
  throw new Error("failed " + u);
}
const lic = fs.existsSync("licenses.txt") ? fs.readFileSync("licenses.txt", "utf8") : "";
for (const [k, t] of Object.entries(list)) {
  const ext = t.split(".").pop();
  if (fs.existsSync(k + "." + ext) && lic.includes(k + " |")) { console.log(k, "skip"); continue; }
  const j = await (await get("https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&titles=" + encodeURIComponent("File:" + t))).json();
  const ii = Object.values(j.query.pages)[0].imageinfo?.[0];
  if (!ii) { console.log(k, "MISSING"); continue; }
  await sleep(3000);
  const buf = Buffer.from(await (await get(ii.url)).arrayBuffer());
  fs.writeFileSync(k + "." + ext, buf);
  const m = ii.extmetadata || {};
  const line = [k, t, m.LicenseShortName?.value, (m.Artist?.value || "").replace(/<[^>]+>/g, "").trim().slice(0, 80), "https://commons.wikimedia.org/wiki/" + encodeURIComponent("File:" + t)].join(" | ");
  fs.appendFileSync("licenses.txt", line + "\n");
  console.log(line, buf.length);
  await sleep(4000);
}
