// Перенос существующих задач на новые идентификаторы каталога.
// Запускать один раз после перехода на categories.js, при остановленном сервере.
//
// Запуск: node migrate-jobs.js

const fs = require("fs");
const path = require("path");

const DB = path.join(__dirname, "storage", "jobs.json");
if (!fs.existsSync(DB)) {
  console.log("Задач нет, перенос не нужен.");
  process.exit(0);
}
if (fs.existsSync(path.join(__dirname, "storage", "server.lock"))) {
  console.error("Сервер запущен. Остановите его перед переносом.");
  process.exit(1);
}

// Старые идентификаторы: животные с префиксом animal-, техника без префикса.
function convert(id) {
  if (/^(animals|machines|transport)-/.test(id)) return id;
  if (id.startsWith("animal-")) return "animals-" + id.slice(7);
  return "machines-" + id;
}

const jobs = JSON.parse(fs.readFileSync(DB, "utf8"));
let changed = 0;
for (const job of jobs) {
  const next = convert(job.parent);
  if (next !== job.parent) {
    console.log("  " + job.parent + " → " + next);
    job.parent = next;
    changed++;
  }
}

if (!changed) {
  console.log("Все задачи уже используют новые идентификаторы.");
  process.exit(0);
}

fs.copyFileSync(DB, DB + ".backup");
fs.writeFileSync(DB + ".tmp", JSON.stringify(jobs), { mode: 0o600 });
fs.renameSync(DB + ".tmp", DB);
console.log(
  "Перенесено задач: " + changed + ". Копия: storage/jobs.json.backup",
);
