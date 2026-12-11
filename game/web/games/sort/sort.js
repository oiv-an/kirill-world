// Color sorting: drag each item into the basket of the same color.
// Level grows each round: 2 colors -> 3 -> 4 -> 5, more items; 2 wrong drops of an item -> finger hint.
(function () {
  const $ = (id) => document.getElementById(id);
  // Colored items are drawn as colored blobs with an emoji on top, so the color is always clear.
  const COLORS = [
    {
      id: "red",
      ru: "Красный",
      en: "red",
      hex: "#ff3b30",
      items: ["🍎", "🍓", "🚒", "🎈", "❤️", "🍒"],
    },
    {
      id: "yellow",
      ru: "Жёлтый",
      en: "yellow",
      hex: "#ffcc00",
      items: ["🍌", "🌻", "⭐", "🐥", "🍋", "🚕"],
    },
    {
      id: "green",
      ru: "Зелёный",
      en: "green",
      hex: "#34c759",
      items: ["🍏", "🐸", "🥦", "🌲", "🐢", "🥒"],
    },
    {
      id: "blue",
      ru: "Синий",
      en: "blue",
      hex: "#007aff",
      items: ["🐳", "🫐", "🚙", "💧", "🧢", "🦋"],
    },
    {
      id: "orange",
      ru: "Оранжевый",
      en: "orange",
      hex: "#ff9500",
      items: ["🍊", "🥕", "🎃", "🦊", "🏀", "🐯"],
    },
    {
      id: "purple",
      ru: "Фиолетовый",
      en: "purple",
      hex: "#af52de",
      items: ["🍇", "🍆", "☂️", "🔮", "🦄", "👾"],
    },
  ];
  // [colors, items per color]
  const LEVELS = [
    [2, 2],
    [2, 3],
    [3, 2],
    [3, 3],
    [4, 2],
    [4, 3],
    [5, 3],
    [6, 3],
  ];
  let level = Math.min(
    LEVELS.length - 1,
    parseInt(localStorage.getItem("sort.level") || "0", 10) || 0,
  );
  let items = [],
    bins = [],
    idleTimer = 0,
    topZ = 10;

  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };

  function round() {
    const [nc, per] = LEVELS[level];
    $("lvl").textContent = "⭐".repeat(level + 1);
    const cols = shuffle(COLORS.slice()).slice(0, nc);
    // Bins along the bottom.
    const bx = $("bins");
    bx.innerHTML = "";
    bins = cols.map((c) => {
      const b = document.createElement("div");
      b.className = "bin";
      b.style.setProperty("--c", c.hex);
      b.innerHTML = '<div class="basket"></div><div class="got"></div>';
      bx.appendChild(b);
      return { c, el: b, n: 0 };
    });
    // Items scattered over the field without overlap (jittered grid).
    const f = $("field");
    f.innerHTML = "";
    const pool = [];
    for (const c of cols)
      shuffle(c.items.slice())
        .slice(0, per)
        .forEach((e) => pool.push({ c, e }));
    shuffle(pool);
    const R = f.getBoundingClientRect();
    const n = pool.length,
      gc = Math.ceil(Math.sqrt(n * 2.2)),
      gr = Math.ceil(n / gc);
    const cw = R.width / gc,
      ch = R.height / gr;
    const size = Math.min(cw, ch) * 0.78;
    const cells = shuffle([...Array(gc * gr).keys()]).slice(0, n);
    items = pool.map((p, i) => {
      const el = document.createElement("div");
      el.className = "item";
      el.textContent = p.e;
      el.style.setProperty("--c", p.c.hex);
      el.style.width = el.style.height = size + "px";
      el.style.fontSize = size * 0.55 + "px";
      const k = cells[i],
        x = (k % gc) * cw + (cw - size) / 2 + (Math.random() - 0.5) * cw * 0.15,
        y =
          Math.floor(k / gc) * ch +
          (ch - size) / 2 +
          (Math.random() - 0.5) * ch * 0.15;
      const it = { ...p, el, x, y, wrong: 0, done: false };
      place(it, x, y);
      f.appendChild(el);
      bind(it);
      return it;
    });
    armIdle();
  }

  function place(it, x, y) {
    it.el.style.left = x + "px";
    it.el.style.top = y + "px";
  }

  function binAt(cx, cy) {
    for (const b of bins) {
      const r = b.el.getBoundingClientRect();
      if (
        cx > r.left - 20 &&
        cx < r.right + 20 &&
        cy > r.top - 60 &&
        cy < r.bottom + 20
      )
        return b;
    }
    return null;
  }

  function bind(it) {
    let id = null,
      dx = 0,
      dy = 0;
    it.el.addEventListener("pointerdown", (e) => {
      if (it.done || id !== null) return;
      id = e.pointerId;
      it.el.setPointerCapture(id);
      const r = it.el.getBoundingClientRect();
      dx = e.clientX - r.left;
      dy = e.clientY - r.top;
      it.el.classList.add("drag");
      it.el.style.zIndex = ++topZ;
      kw.sound.pick();
      clearHand();
    });
    it.el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      const F = $("field").getBoundingClientRect();
      place(it, e.clientX - dx - F.left, e.clientY - dy - F.top);
      bins.forEach((b) =>
        b.el.classList.toggle("over", b === binAt(e.clientX, e.clientY)),
      );
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      it.el.classList.remove("drag");
      bins.forEach((b) => b.el.classList.remove("over"));
      const b = binAt(e.clientX, e.clientY);
      if (b && b.c === it.c) return drop(it, b);
      place(it, it.x, it.y);
      if (b) {
        kw.sound.back();
        it.wrong++;
        b.el.classList.remove("no");
        void b.el.offsetWidth;
        b.el.classList.add("no");
        if (it.wrong >= 2) {
          it.wrong = 0;
          setTimeout(() => showHand(it), 300);
        }
      }
      armIdle();
    };
    it.el.addEventListener("pointerup", up);
    it.el.addEventListener("pointercancel", up);
  }

  function drop(it, b) {
    it.done = true;
    it.el.remove();
    b.n++;
    const g = document.createElement("span");
    g.textContent = it.e;
    b.el.querySelector(".got").appendChild(g);
    b.el.classList.remove("yes");
    void b.el.offsetWidth;
    b.el.classList.add("yes");
    kw.sound.snap();
    kw.buzz(25);
    if (b.n === 1) kw.speakWord("color-" + b.c.id, b.c.ru, b.c.en);
    if (items.every((q) => q.done)) win();
    else armIdle();
  }

  function win() {
    clearTimeout(idleTimer);
    kw.sound.win();
    kw.say("Молодец!");
    level = Math.min(LEVELS.length - 1, level + 1);
    localStorage.setItem("sort.level", String(level));
    for (let i = 0; i < 10; i++) {
      const s = document.createElement("div");
      s.className = "spark";
      s.textContent = ["⭐", "✨", "🌟", "🎈"][i % 4];
      s.style.left = 10 + Math.random() * 80 + "vw";
      s.style.top = 20 + Math.random() * 40 + "vh";
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1500);
    }
    setTimeout(round, 2200);
  }

  // ---------------------------------------------------------------- hints
  function showHand(it) {
    const h = $("hand");
    const a = it.el.getBoundingClientRect();
    const b = bins.find((q) => q.c === it.c).el.getBoundingClientRect();
    h.className = "";
    h.style.transition = "none";
    h.style.left = a.left + a.width / 2 + "px";
    h.style.top = a.top + a.height / 2 + "px";
    void h.offsetWidth;
    h.style.transition = "";
    h.className = "on";
    it.el.classList.add("wiggle");
    setTimeout(() => {
      h.style.left = b.left + b.width / 2 + "px";
      h.style.top = b.top + b.height / 3 + "px";
    }, 350);
    setTimeout(() => {
      h.className = "";
      it.el.classList.remove("wiggle");
    }, 2600);
  }
  function clearHand() {
    $("hand").className = "";
  }
  function armIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => {
      const left = items.filter((q) => !q.done);
      if (left.length) showHand(left[0]);
    }, 9000);
  }

  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };
  addEventListener("load", round);

  window.sort = {
    round,
    get level() {
      return level;
    },
    set level(v) {
      level = Math.max(0, Math.min(LEVELS.length - 1, v));
      localStorage.setItem("sort.level", String(level));
    },
    solveOne: () => {
      const it = items.find((q) => !q.done);
      if (it)
        drop(
          it,
          bins.find((b) => b.c === it.c),
        );
      return items.filter((q) => !q.done).length;
    },
    get state() {
      return {
        level,
        items: items.length,
        left: items.filter((q) => !q.done).length,
        bins: bins.length,
      };
    },
  };
})();
