// Генерация основных картинок для всех категорий из categories.js.
// Дочерние картинки этим скриптом НЕ создаются: их создаёт игра по касанию.
//
// Запуск:
//   OPENAI_API_KEY=... node generate-images.js            — всё недостающее
//   OPENAI_API_KEY=... node generate-images.js machines    — одна категория
//   OPENAI_API_KEY=... node generate-images.js machines 5  — только первые 5 (проба)
//
// Существующие JPEG пропускаются. Для перегенерации: FORCE=1.
// Результат сразу переводится в JPEG, тяжёлый PNG удаляется (KEEP_PNG=1 сохраняет).

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { CATEGORIES, ALL } = require("./categories.js");

const KEY = process.env.OPENAI_API_KEY;
const BASE = (process.env.API_BASE || "https://api.openai.com").replace(
  /\/$/,
  "",
);
const MODEL = process.env.IMAGE_MODEL || "gpt-image-2";
const SIZE = process.env.IMAGE_SIZE || "1536x1024";
const FORCE = process.env.FORCE === "1";
const KEEP_PNG = process.env.KEEP_PNG === "1";
const ONLY = process.argv[2] || "all";
const LIMIT = Number(process.argv[3] || 0);
const IMG = path.join(__dirname, "public", "img");

if (!KEY) {
  console.error(
    "Нет ключа. Запуск: OPENAI_API_KEY=... node generate-images.js",
  );
  process.exit(1);
}
if (ONLY !== "all" && !CATEGORIES.some((c) => c.id === ONLY)) {
  console.error(
    "Неизвестная категория: " +
      ONLY +
      ". Доступны: " +
      CATEGORIES.map((c) => c.id).join(", "),
  );
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Прокси периодически отвечает 5xx или 429; короткий повтор без смены модели.
async function request(item) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(BASE + "/images/generations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + KEY,
      },
      body: JSON.stringify({
        model: MODEL,
        prompt: item.prompt,
        size: SIZE,
        n: 1,
      }),
      signal: AbortSignal.timeout(180000),
    });
    if (response.ok) {
      const payload = await response.json();
      const data = payload.data && payload.data[0] && payload.data[0].b64_json;
      if (!data) throw Error("в ответе нет изображения");
      const bytes = Buffer.from(data, "base64");
      if (bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a")
        throw Error("ответ не является PNG");
      return bytes;
    }
    const repeatable = response.status >= 500 || response.status === 429;
    if (attempt >= 3 || !repeatable) {
      const body = await response.json().catch(() => ({}));
      const ref = String(body.error?.message || "").match(
        /Reference: ([A-Za-z0-9_-]+)/,
      )?.[1];
      throw Error("HTTP " + response.status + (ref ? ", код " + ref : ""));
    }
    await sleep(attempt * (response.status === 429 ? 15000 : 4000));
  }
}

// Уменьшение веса без потери разрешения штатным инструментом macOS.
function toJpeg(png, jpeg) {
  execFileSync("sips", [
    "-s",
    "format",
    "jpeg",
    "-s",
    "formatOptions",
    "85",
    png,
    "--out",
    jpeg,
  ]);
}

(async function main() {
  const jobs = ALL.filter((o) => ONLY === "all" || o.category === ONLY).filter(
    (o) => FORCE || !fs.existsSync(path.join(IMG, o.dir, o.id + ".jpg")),
  );
  const planned = LIMIT > 0 ? jobs.slice(0, LIMIT) : jobs;

  if (!planned.length) {
    console.log("Всё уже сгенерировано.");
    return;
  }
  console.log(
    "Модель " +
      MODEL +
      ", размер " +
      SIZE +
      ", к созданию: " +
      planned.length +
      "\n",
  );

  let done = 0;
  let failed = 0;
  const errors = [];
  let consecutiveFailures = 0;

  for (const [index, item] of planned.entries()) {
    const dir = path.join(IMG, item.dir);
    fs.mkdirSync(dir, { recursive: true });
    const png = path.join(dir, item.id + ".png");
    const jpeg = path.join(dir, item.id + ".jpg");
    const label = index + 1 + "/" + planned.length + " " + item.title;
    process.stdout.write(label.padEnd(42) + " ... ");
    try {
      const bytes = await request(item);
      fs.writeFileSync(png, bytes);
      toJpeg(png, jpeg);
      if (!KEEP_PNG) fs.unlinkSync(png);
      console.log(Math.round(fs.statSync(jpeg).size / 1024) + " КБ");
      done++;
      consecutiveFailures = 0;
    } catch (error) {
      console.log("ОШИБКА: " + error.message);
      errors.push(item.category + "/" + item.id + ": " + error.message);
      failed++;
      try {
        if (fs.existsSync(png)) fs.unlinkSync(png);
      } catch {}
      consecutiveFailures++;
      if (
        /HTTP (401|402|403)\b/.test(error.message) ||
        consecutiveFailures >= 3
      ) {
        console.log(
          "Очередь остановлена: проверьте доступ/оплату или восстановление провайдера.",
        );
        break;
      }
    }
  }

  console.log("\nСоздано: " + done + ", ошибок: " + failed);
  if (errors.length) {
    console.log("Повторный запуск создаст только недостающие.");
    for (const e of errors) console.log("  " + e);
    process.exitCode = 1;
  }
})();
