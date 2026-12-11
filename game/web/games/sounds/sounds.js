// «Звуки»: tabs animals / birds / things. Tap a big card -> real recording (/sounds/<group>/<id>.mp3),
// then Mariia names it (voice id snd-<id>, RU then EN). Cards whose mp3 is missing are hidden.
(function () {
  const $ = (id) => document.getElementById(id);
  // [id, emoji, ru, en, bg]
  const GROUPS = {
    animals: {
      icon: "🐶",
      items: [
        ["dog", "🐶", "Собака", "Dog", "#ffe2c2"],
        ["cat", "🐱", "Кошка", "Cat", "#ffd6e7"],
        ["cow", "🐮", "Корова", "Cow", "#e6f4d7"],
        ["pig", "🐷", "Свинка", "Pig", "#ffd9e0"],
        ["sheep", "🐑", "Овечка", "Sheep", "#eef0f5"],
        ["frog", "🐸", "Лягушка", "Frog", "#d9f5d0"],
        ["duck", "🦆", "Утка", "Duck", "#dff1ff"],
        ["hen", "🐔", "Курица", "Hen", "#fff1c9"],
        ["rooster", "🐓", "Петушок", "Rooster", "#ffe0cc"],
        ["horse", "🐴", "Лошадка", "Horse", "#f1e2d3"],
        ["goat", "🐐", "Козочка", "Goat", "#eef5e1"],
        ["donkey", "🫏", "Ослик", "Donkey", "#e9e4f2"],
        ["lion", "🦁", "Лев", "Lion", "#ffe9b8"],
        ["elephant", "🐘", "Слон", "Elephant", "#e3e9f0"],
        ["wolf", "🐺", "Волк", "Wolf", "#e2e6ea"],
        ["monkey", "🐵", "Обезьянка", "Monkey", "#f3e3cf"],
        ["turkey", "🦃", "Индюк", "Turkey", "#f6e0d4"],
        ["goose", "🪿", "Гусь", "Goose", "#eef6ff"],
        ["tiger", "🐯", "Тигр", "Tiger", "#ffe4c4"],
        ["bear", "🐻", "Медведь", "Bear", "#ecdccb"],
        ["mouse", "🐭", "Мышка", "Mouse", "#ececec"],
        ["bee", "🐝", "Пчёлка", "Bee", "#fff3b0"],
      ],
    },
    birds: {
      icon: "🐦",
      items: [
        ["sparrow", "🐦", "Воробей", "Sparrow", "#f2e6d8"],
        ["crow", "🐦‍⬛", "Ворона", "Crow", "#e4e6ea"],
        ["owl", "🦉", "Сова", "Owl", "#efe2cf"],
        ["cuckoo", "🐦", "Кукушка", "Cuckoo", "#e7efe0"],
        ["pigeon", "🕊️", "Голубь", "Pigeon", "#eaf0f7"],
        ["seagull", "🐦", "Чайка", "Seagull", "#dff1ff"],
        ["woodpecker", "🐦", "Дятел", "Woodpecker", "#ffe0dc"],
        ["parrot", "🦜", "Попугай", "Parrot", "#d9f5d0"],
        ["nightingale", "🐦", "Соловей", "Nightingale", "#f3ead9"],
        ["magpie", "🐦", "Сорока", "Magpie", "#ececf2"],
        ["tit", "🐤", "Синичка", "Tit", "#fff3c4"],
        ["swan", "🦢", "Лебедь", "Swan", "#eef6ff"],
      ],
    },
    things: {
      icon: "🚗",
      items: [
        ["carhorn", "🚗", "Машина", "Car", "#ffe0dc"],
        ["train", "🚂", "Поезд", "Train", "#e6e9f0"],
        ["phone", "☎️", "Телефон", "Phone", "#ffd6e7"],
        ["clock", "⏰", "Часы", "Clock", "#fff1c9"],
        ["doorbell", "🔔", "Звонок", "Doorbell", "#fff3b0"],
        ["water", "🚰", "Вода", "Water", "#dff1ff"],
        ["vacuum", "🧹", "Пылесос", "Vacuum cleaner", "#ece4f5"],
        ["siren", "🚑", "Скорая помощь", "Ambulance", "#ffe2e2"],
        ["airplane", "✈️", "Самолёт", "Airplane", "#e3f0ff"],
        ["bicyclebell", "🚲", "Велосипед", "Bicycle", "#e6f4d7"],
        ["motorcycle", "🏍️", "Мотоцикл", "Motorcycle", "#ffe4c4"],
        ["rain", "🌧️", "Дождик", "Rain", "#e2ecf5"],
        ["thunder", "⛈️", "Гром", "Thunder", "#e1e3ea"],
        ["kettle", "🫖", "Чайник", "Kettle", "#f6e8da"],
        ["knock", "🚪", "Стук в дверь", "Knock", "#efe2cf"],
        ["helicopter", "🚁", "Вертолёт", "Helicopter", "#e3f6f0"],
      ],
    },
  };
  const ORDER = ["animals", "birds", "things"];
  let tab = localStorage.getItem("sounds.tab") || "animals";
  if (!GROUPS[tab]) tab = "animals";
  let cur = null,
    seq = 0;
  const exists = {};

  function stop() {
    seq++;
    if (cur) {
      try {
        cur.pause();
      } catch (e) {}
      cur = null;
    }
    kw.stopVoice();
  }

  function play(group, it, card) {
    stop();
    const my = seq;
    card.classList.remove("play");
    void card.offsetWidth;
    card.classList.add("play");
    const a = new Audio("/sounds/" + group + "/" + it[0] + ".mp3");
    cur = a;
    let named = false;
    const name = () => {
      if (named || my !== seq) return;
      named = true;
      kw.speakWord("snd-" + it[0], it[2], it[3]);
    };
    a.onended = () => setTimeout(name, 250);
    a.onerror = name;
    // Long recordings (rain, train): name it after 4 s anyway.
    setTimeout(() => {
      if (my === seq && !named) {
        a.pause();
        name();
      }
    }, 4000);
    a.play().catch(name);
  }

  function show(g) {
    tab = g;
    localStorage.setItem("sounds.tab", g);
    stop();
    [...$("tabs").children].forEach((d) =>
      d.classList.toggle("on", d.dataset.g === g),
    );
    const grid = $("grid");
    grid.innerHTML = "";
    grid.scrollTop = 0;
    for (const it of GROUPS[g].items) {
      const key = g + "/" + it[0];
      if (exists[key] === false) continue;
      const c = document.createElement("div");
      c.className = "snd";
      c.style.setProperty("--c", it[4]);
      c.textContent = it[1];
      c.onclick = () => {
        kw.buzz(10);
        play(g, it, c);
      };
      grid.appendChild(c);
      if (exists[key] === undefined)
        fetch("/sounds/" + key + ".mp3", { method: "HEAD" })
          .then((r) => {
            exists[key] = r.ok;
            if (!r.ok) c.remove();
          })
          .catch(() => {});
    }
  }

  for (const g of ORDER) {
    const d = document.createElement("div");
    d.className = "tab";
    d.dataset.g = g;
    d.textContent = GROUPS[g].icon;
    d.onclick = () => {
      kw.sound.tap();
      show(g);
    };
    $("tabs").appendChild(d);
  }
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    stop();
    location.href = "/";
  };
  kw.onBack = () => {
    stop();
    location.href = "/";
    return true;
  };
  show(tab);

  window.soundsGame = { GROUPS, show, stop, exists };
})();
