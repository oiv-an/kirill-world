// Сборка каталога для браузера из categories.js.
// В игру попадают только объекты с готовой картинкой, поэтому
// незавершённая генерация не ломает листание.
//
// Запуск: node build-catalog.js

const fs = require("fs");
const path = require("path");
const { CATEGORIES } = require("./categories.js");
const { phonetic } = require("./phonetic.js");

const IMG = path.join(__dirname, "public", "img");
const OUT = path.join(__dirname, "public", "catalog.js");

// Живое внутрь не разбираем: у этих тем погружение выключено целиком.
// Решение родителя: ребёнку 2,5 года не показываем устройство живых существ.
const LIVING = ["animals", "birds", "sea", "insects", "dinosaurs"];

const themes = [];
for (const c of CATEGORIES) {
  const items = c.items
    .filter(([id]) => fs.existsSync(path.join(IMG, c.dir, id + ".jpg")))
    .map(([id, title, subject]) => ({
      id: (c.itemPrefix || c.id) + "-" + id,
      title,
      // Как прочитать название: латиница, ударный слог заглавными.
      say: phonetic(title),
      image: "img/" + c.dir + "/" + id + ".jpg",
      // Английское описание нужно серверу для запросов к модели.
      en: subject,
    }));
  if (items.length)
    themes.push({
      id: c.id,
      title: c.title,
      say: phonetic(c.title),
      living: LIVING.includes(c.id),
      items,
    });
}

const header =
  "// Создан автоматически: node build-catalog.js. Не редактировать вручную.\n" +
  "// Источник тем и описаний — categories.js в корне проекта.\n";
fs.writeFileSync(
  OUT,
  header + "window.CATALOG = " + JSON.stringify(themes, null, 1) + ";\n",
);

console.log("Тем: " + themes.length);
for (const t of themes)
  console.log(
    "  " +
      t.title +
      ": " +
      t.items.length +
      (t.living ? " (живое, погружение выключено)" : ""),
  );
console.log("Файл: " + path.relative(__dirname, OUT));
