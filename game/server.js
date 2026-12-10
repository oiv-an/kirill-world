// Локальный сервер Node 20. Ключ только в окружении процесса.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const vm = require("node:vm");
const { phonetic } = require("./phonetic.js");
const ROOT = path.join(__dirname, "public");
const STORE = path.resolve(
  process.env.STORAGE_DIR || path.join(__dirname, "storage"),
);
fs.mkdirSync(STORE, { recursive: true });
// Один процесс на хранилище: второй экземпляр не должен перезаписывать задачи.
const LOCK = path.join(STORE, "server.lock");
function acquireLock() {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const fd = fs.openSync(LOCK, "wx", 0o600);
      fs.writeFileSync(fd, String(process.pid));
      fs.closeSync(fd);
      return;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
      const pid = Number(fs.readFileSync(LOCK, "utf8"));
      if (!Number.isInteger(pid) || pid <= 0)
        throw Error("Некорректный lock хранилища; проверьте вручную.");
      try {
        process.kill(pid, 0);
      } catch (err) {
        if (err.code === "ESRCH") {
          fs.unlinkSync(LOCK);
          continue;
        }
        throw err;
      }
      throw Error("Это хранилище уже открыто другим процессом сервера.");
    }
  }
  throw Error("Не удалось заблокировать хранилище.");
}
acquireLock();
process.on("exit", () => {
  try {
    if (fs.readFileSync(LOCK, "utf8") === String(process.pid))
      fs.unlinkSync(LOCK);
  } catch {}
});
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => process.exit(0));
const DB = path.join(STORE, "jobs.json");
const PORT = Number(process.env.PORT || 8081);
const KEY = process.env.OPENAI_API_KEY;
const BASE = process.env.API_BASE || "https://api.openai.com";
// Погружение расходует до шести генераций за один маршрут, поэтому
// суточный запас рассчитан примерно на десять полных спусков вглубь.
const LIMIT = Number(process.env.DAILY_LIMIT || 60);
if (!Number.isInteger(LIMIT) || LIMIT < 1 || LIMIT > 200)
  throw Error("DAILY_LIMIT должен быть целым от 1 до 200");
// Доступ с планшета по домашней Wi-Fi сети включается явно; по умолчанию только этот компьютер.
const LAN = process.env.LAN === "1";
const LAN_IP = LAN
  ? Object.values(require("node:os").networkInterfaces())
      .flat()
      .find(
        (i) =>
          i &&
          i.family === "IPv4" &&
          !i.internal &&
          /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address),
      )?.address
  : null;
if (LAN && !LAN_IP)
  throw Error("Не найден адрес домашней сети. Проверьте подключение Wi-Fi.");
const HOSTS = ["localhost:" + PORT, "127.0.0.1:" + PORT];
if (LAN_IP) HOSTS.push(LAN_IP + ":" + PORT);
const context = { window: {} };
vm.createContext(context);
vm.runInContext(
  fs.readFileSync(path.join(ROOT, "catalog.js"), "utf8"),
  context,
);
const THEMES = context.window.CATALOG;
const catalog = THEMES.flatMap((t) =>
  t.items.map((i) => ({ ...i, living: !!t.living })),
);
if (!catalog.length)
  throw Error("Пустой каталог. Выполните: node build-catalog.js");
let jobs = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, "utf8")) : [];
function usedToday() {
  const today = new Date().toISOString().slice(0, 10);
  return jobs.reduce(
    (sum, j) =>
      sum + (j.attempts || [j.date]).filter((d) => d === today).length,
    0,
  );
}
function save() {
  fs.writeFileSync(DB + ".tmp", JSON.stringify(jobs), { mode: 0o600 });
  fs.renameSync(DB + ".tmp", DB);
}
for (const j of jobs) {
  if (["running", "queued"].includes(j.status)) {
    j.status = "error";
    j.error = "Сервер перезапущен. Автоматический платный повтор отключён.";
  }
  // Задачи, созданные до появления уровней: это первый шаг вглубь от картинки каталога.
  if (!j.depth) {
    j.depth = 2;
    j.root = j.parent;
  }
}
save();
let busy = false;
const pending = (j) => ["queued", "running"].includes(j.status);
function view(j) {
  return {
    id: j.id,
    parent: j.parent,
    x: j.x,
    y: j.y,
    depth: j.depth || 1,
    title: j.title,
    // Как прочитать подпись вслух: латиница с ударением.
    say: j.title ? phonetic(j.title) : "",
    last: (j.depth || 1) >= LEVELS.length,
    status: j.status,
    error: j.error,
    image: j.status === "ready" ? "/results/" + j.id + ".png" : null,
  };
}
const API = BASE.replace(/\/$/, "");
// Провайдер пока отвечает 500 на передачу исходника; текстовый путь подтверждён.
let editsLeft = process.env.USE_EDITS === "0" ? 0 : 2;
const SAFE =
  "No text, letters, numbers, watermarks, arrows, markers, people, violence, injury, internal anatomy or disassembly of living creatures. Calm natural daylight, simple clean background, single subject, realistic illustrative style for a toddler picture book.";
// Лестница погружения: нажатие показывает не увеличенный фрагмент,
// а устройство предмета — из чего сделан и как работает.
// Уровень 1 — исходная картинка каталога, поэтому ступени начинаются со второго.
const LEVELS = [
  { name: "предмет", ru: "", en: "" },
  {
    name: "разрез",
    ru: "в разрезе",
    en: "A clean cutaway cross-section view of the WHOLE subject, cut open so a child can see what is inside: the main parts and how they fit together. Keep the outer shape recognizable. The subject is {subject}.",
  },
  {
    name: "главная часть",
    ru: "главная часть",
    en: "The single most important working part found inside the subject, shown alone, large and clear, as a simple technical study: its own smaller pieces are visible and it is clear how it moves or works. The subject is {subject}.",
  },
  {
    name: "материал",
    ru: "материал",
    en: "A close study of the material that such an inner part is made of: a plain piece of that material, showing its surface, colour and texture. The part belongs to {subject}.",
  },
  {
    name: "строение",
    ru: "строение",
    en: "The inner structure of that material, as a clean educational illustration: tiny repeating grains, fibres or crystals packed together, magnified far beyond the eye.",
  },
  {
    name: "атомы",
    ru: "атомы",
    en: "A simple friendly diagram of atoms arranged in a regular lattice: soft glowing spheres joined by gentle links on a calm dark background.",
  },
  {
    name: "энергия",
    ru: "энергия",
    en: "A single atom dissolving into pure energy: a soft glowing core with gentle waves and sparks of light spreading around it on a calm dark background. Beautiful and peaceful, not an explosion.",
  },
];
// Модель надёжнее понимает английское описание из каталога.
// Для дочерней картинки предок — исходный объект каталога, он задаёт тему погружения.
function root(j) {
  const p = catalog.find((x) => x.id === j.root || x.id === j.parent);
  if (!p) return { en: j.title, title: j.title };
  return {
    en: p.en || p.image.match(/([a-z]+)\.(?:jpg|png)$/)?.[1] || p.id,
    title: p.title,
  };
}
function subject(j) {
  return root(j).en;
}
// Подпись для ребёнка: «Экскаватор — в разрезе».
function caption(j) {
  const level = LEVELS[Math.min(j.depth || 1, LEVELS.length) - 1];
  return root(j).title + (level.ru ? " — " + level.ru : "");
}
function levelPrompt(j) {
  const level = LEVELS[Math.min(j.depth || 1, LEVELS.length) - 1];
  return level.en.replace("{subject}", subject(j));
}
function decodeImage(payload) {
  const data = payload.data?.[0]?.b64_json;
  if (!data) throw Error("Сервис не вернул изображение в ожидаемом формате.");
  const bytes = Buffer.from(data, "base64");
  if (
    bytes.length > 25000000 ||
    bytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a"
  )
    throw Error("Некорректный PNG в ответе.");
  return bytes;
}
function diagnose(status, error) {
  // Храним только ограниченные диагностические поля, не весь ответ провайдера.
  const reference = String(error.error?.message || "").match(
    /Reference: ([A-Za-z0-9_-]+)/,
  )?.[1];
  const e = Error(
    "Сервис генерации: HTTP " +
      status +
      (reference ? ". Код обращения: " + reference : ""),
  );
  e.http = status;
  e.reference = reference || null;
  return e;
}
async function callEdits(j) {
  const form = new FormData();
  form.set("model", "gpt-image-2");
  form.set("size", "1536x1024");
  form.set("n", "1");
  form.set(
    "image",
    new Blob([fs.readFileSync(path.join(STORE, j.id + ".jpg"))], {
      type: "image/jpeg",
    }),
    "source.jpg",
  );
  form.set(
    "prompt",
    `${levelPrompt(j)} The supplied image shows the previous step of the same object (${subject(j)}); use it as visual reference and keep the same colours and materials. ${SAFE}`,
  );
  const response = await fetch(API + "/images/edits", {
    method: "POST",
    headers: { Authorization: "Bearer " + KEY },
    body: form,
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok)
    throw diagnose(response.status, await response.json().catch(() => ({})));
  return decodeImage(await response.json());
}
// Прокси периодически отвечает 5xx или 429 на корректные запросы; короткий повтор без смены модели.
async function withRetry(fn) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await fn();
    } catch (e) {
      const repeatable = e.http >= 500 || e.http === 429;
      if (attempt >= 3 || !repeatable) throw e;
      await new Promise((r) =>
        setTimeout(r, attempt * (e.http === 429 ? 15000 : 4000)),
      );
    }
  }
}
async function callText(j) {
  const response = await fetch(API + "/images/generations", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-image-2",
      size: "1536x1024",
      n: 1,
      prompt: `${levelPrompt(j)} ${SAFE}`,
    }),
    signal: AbortSignal.timeout(180000),
  });
  if (!response.ok)
    throw diagnose(response.status, await response.json().catch(() => ({})));
  return decodeImage(await response.json());
}
async function work() {
  if (busy) return;
  const j = jobs.find((x) => x.status === "queued");
  if (!j) return;
  busy = true;
  j.status = "running";
  save();
  try {
    let bytes;
    if (editsLeft > 0) {
      try {
        bytes = await callEdits(j);
        j.mode = "edits";
        editsLeft = 2;
      } catch (e) {
        // Отказ провайдера по исходнику: один переход к подтверждённому текстовому запросу.
        if (!e.http) throw e;
        j.provider = { http: e.http, reference: e.reference };
        // Пока прокси не отвечает по исходнику, не тратим время на него каждый раз.
        editsLeft--;
        bytes = await withRetry(() => callText(j));
        j.mode = "text";
      }
    } else {
      bytes = await withRetry(() => callText(j));
      j.mode = "text";
    }
    const file = path.join(STORE, j.id + ".png");
    fs.writeFileSync(file + ".tmp", bytes);
    fs.renameSync(file + ".tmp", file);
    j.status = "ready";
    delete j.error;
  } catch (e) {
    j.status = "error";
    j.error =
      e.name === "TimeoutError"
        ? "Время ожидания истекло. Результат запроса неизвестен; повтор может быть платным."
        : e.message.startsWith("Сервис") || e.message.startsWith("Некорректный")
          ? e.message
          : "Ошибка соединения. Автоматический повтор отключён.";
  } finally {
    save();
    busy = false;
    void work();
  }
}
function json(res, code, data) {
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let bytes = 0;
  const chunks = [];
  for await (const c of req) {
    bytes += c.length;
    if (bytes > 1500000) throw Error("Слишком большой запрос");
    chunks.push(c);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}
const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};
http
  .createServer(async (req, res) => {
    try {
      const host = req.headers.host;
      if (!HOSTS.includes(host))
        return json(res, 403, { error: "Недопустимый адрес" });
      if (req.headers.origin && req.headers.origin !== "http://" + host)
        return json(res, 403, { error: "Другой источник запроса" });
      const url = new URL(req.url, "http://" + host);
      if (url.pathname === "/api/jobs" && req.method === "GET")
        return json(res, 200, {
          enabled: !!KEY,
          jobs: jobs.map(view),
          remaining: Math.max(0, LIMIT - usedToday()),
          limit: LIMIT,
          pending: jobs.filter(pending).length,
        });
      if (url.pathname === "/api/retry" && req.method === "POST") {
        if (!KEY)
          return json(res, 503, { error: "На сервере не настроен ключ." });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "Ожидается JSON" });
        const data = await body(req);
        const j = jobs.find((x) => x.id === data.id);
        if (!j || j.status !== "error" || data.confirm !== true)
          return json(res, 409, { error: "Повтор недоступен" });
        if (usedToday() >= LIMIT || jobs.filter(pending).length >= 3)
          return json(res, 429, {
            error: "Достигнут лимит или очередь заполнена.",
          });
        j.attempts = [
          ...(j.attempts || [j.date]),
          new Date().toISOString().slice(0, 10),
        ];
        j.status = "queued";
        delete j.error;
        save();
        json(res, 202, view(j));
        void work();
        return;
      }
      if (url.pathname === "/api/jobs" && req.method === "POST") {
        if (!KEY)
          return json(res, 503, {
            error: "На сервере не настроен ключ генерации.",
          });
        if (!req.headers["content-type"]?.startsWith("application/json"))
          return json(res, 415, { error: "Ожидается JSON" });
        const data = await body(req);
        // Погружаться можно и от картинки каталога, и от уже созданной дочерней.
        const source = catalog.find((x) => x.id === data.parent);
        const parentJob = source
          ? null
          : jobs.find((j) => j.id === data.parent && j.status === "ready");
        if (
          (!source && !parentJob) ||
          !Number.isFinite(data.x) ||
          !Number.isFinite(data.y) ||
          data.x < 0 ||
          data.x > 1 ||
          data.y < 0 ||
          data.y > 1
        )
          return json(res, 400, {
            error: "Некорректная картинка или координаты",
          });
        // Живое внутрь не разбираем: запрет на сервере, а не только в интерфейсе.
        const rootId = source ? source.id : parentJob.root;
        const rootItem = catalog.find((x) => x.id === rootId);
        if (!rootItem || rootItem.living)
          return json(res, 403, {
            error: "Внутрь живых существ не заглядываем.",
          });
        const depth = (source ? 1 : parentJob.depth || 1) + 1;
        if (depth > LEVELS.length)
          return json(res, 409, {
            error: "Глубже некуда: это самый последний шаг.",
          });
        const parentId = source ? source.id : parentJob.id;
        // Одна картинка — один следующий шаг: повторные касания открывают его же.
        const duplicate = jobs.find((j) => j.parent === parentId);
        if (duplicate) return json(res, 200, view(duplicate));
        const date = new Date().toISOString().slice(0, 10);
        if (usedToday() >= LIMIT || jobs.filter(pending).length >= 3)
          return json(res, 429, {
            error: "Достигнут лимит генераций или очередь заполнена.",
          });
        if (
          typeof data.image !== "string" ||
          !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(data.image)
        )
          return json(res, 400, { error: "Ожидается JPEG" });
        const image = Buffer.from(data.image.split(",")[1], "base64");
        if (
          image.length < 100 ||
          image.length > 1000000 ||
          image[0] !== 255 ||
          image[1] !== 216
        )
          return json(res, 400, { error: "Некорректное изображение" });
        const j = {
          id: crypto.randomUUID(),
          parent: parentId,
          root: rootId,
          depth,
          title: rootItem.title,
          x: data.x,
          y: data.y,
          date,
          status: "queued",
        };
        j.title = caption(j);
        fs.writeFileSync(path.join(STORE, j.id + ".jpg"), image, {
          mode: 0o600,
        });
        jobs.push(j);
        save();
        json(res, 202, view(j));
        void work();
        return;
      }
      if (!["GET", "HEAD"].includes(req.method))
        return json(res, 405, { error: "Метод не поддерживается" });
      let file;
      if (url.pathname.startsWith("/results/")) {
        const id = url.pathname.slice(9).replace(/\.png$/, "");
        if (!jobs.some((j) => j.id === id && j.status === "ready"))
          return json(res, 404, { error: "Нет результата" });
        file = path.join(STORE, id + ".png");
      } else {
        file = path.resolve(
          ROOT,
          "." +
            decodeURIComponent(
              url.pathname === "/" ? "/index.html" : url.pathname,
            ),
        );
        if (!file.startsWith(ROOT + path.sep))
          return json(res, 403, { error: "Запрещено" });
      }
      if (!fs.existsSync(file) || !fs.statSync(file).isFile())
        return json(res, 404, { error: "Файл не найден" });
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-cache",
        "X-Content-Type-Options": "nosniff",
      });
      if (req.method === "HEAD") res.end();
      else fs.createReadStream(file).pipe(res);
    } catch {
      if (!res.headersSent) json(res, 400, { error: "Некорректный запрос" });
      else res.end();
    }
  })
  .listen(PORT, LAN ? "0.0.0.0" : "127.0.0.1", () =>
    console.log(
      `Мир Кирилла: http://localhost:${PORT}${LAN_IP ? ` и http://${LAN_IP}:${PORT} (для планшета)` : ""}; генерация ${KEY ? "включена" : "выключена (нет ключа)"}`,
    ),
  );
