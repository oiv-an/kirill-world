// Coloring book for a 2.5-year-old: tap-to-fill, region-clipped brush, stickers, patterns.
// Pages are black-and-white PNGs in pics/ (tools/make-coloring-art.mjs), list in config.json.
(function () {
  const $ = (id) => document.getElementById(id);
  const SIZE = 800; // internal canvas resolution
  const LINE = 170; // gray below this = outline (barrier)
  const GROW = 3; // fill spreads this many px under the outline to hide white halos

  const COLORS = [
    "#ff3b30",
    "#ff9500",
    "#ffcc00",
    "#4cd964",
    "#2ecc71",
    "#5ac8fa",
    "#007aff",
    "#5856d6",
    "#af52de",
    "#ff2d92",
    "#ff9ad5",
    "#a0522d",
    "#8e8e93",
    "#1c1c1e",
    "#ffffff",
    "#ffe0b2",
  ];
  // Special swatches: rainbow = new bright color on each tap; patterns = tiled textures.
  const SPECIAL = ["rainbow", "dots", "stripes", "stars", "hearts"];
  const STICKERS = [
    "⭐",
    "❤️",
    "🌸",
    "🌈",
    "☀️",
    "🎈",
    "🍎",
    "🚗",
    "🚜",
    "🐶",
    "🐱",
    "🐟",
    "🦋",
    "🐞",
    "🍓",
    "🎁",
    "⚽",
    "✨",
    "🌙",
    "☁️",
  ];

  let cfg = { cats: [], pages: [] };
  let page = null,
    mode = "fill",
    color = COLORS[0],
    sticker = STICKERS[0],
    cat = null,
    hue = 0;
  let labels = null; // Int32Array region id per pixel, 0 = outline
  let ctx = null,
    img = null, // ImageData of the color layer
    undo = [];
  const tiles = {};

  // ---------------------------------------------------------------- picker
  function showPicker() {
    $("paint").hidden = true;
    $("picker").hidden = false;
    const tabs = $("tabs");
    tabs.innerHTML = "";
    for (const c of cfg.cats) {
      const t = document.createElement("div");
      t.className = "tab" + (c.id === cat ? " on" : "");
      t.textContent = c.icon;
      t.onclick = () => {
        kw.sound.tap();
        cat = c.id;
        showPicker();
      };
      tabs.appendChild(t);
    }
    const grid = $("pickGrid");
    grid.innerHTML = "";
    for (const p of cfg.pages.filter((p) => p.cat === cat && p.ok !== false)) {
      const d = document.createElement("div");
      d.className = "pick";
      d.style.backgroundImage = "url('pics/" + p.id + ".png')";
      const saved = localStorage.getItem("coloring.done." + p.id);
      if (saved) {
        const im = document.createElement("img");
        im.className = "done";
        im.src = saved;
        d.appendChild(im);
        d.insertAdjacentHTML("beforeend", '<span class="star">⭐</span>');
      }
      d.onclick = () => {
        kw.sound.tap();
        open(p);
      };
      grid.appendChild(d);
    }
  }

  // ---------------------------------------------------------------- page setup
  function open(p) {
    page = p;
    $("picker").hidden = true;
    $("paint").hidden = false;
    const im = new Image();
    im.onload = () => {
      const lines = $("lines"),
        col = $("color");
      lines.width = lines.height = col.width = col.height = SIZE;
      const lc = lines.getContext("2d");
      lc.fillStyle = "#fff";
      lc.fillRect(0, 0, SIZE, SIZE);
      lc.drawImage(im, 0, 0, SIZE, SIZE);
      const lineData = lc.getImageData(0, 0, SIZE, SIZE);
      buildLabels(lineData.data);
      // Top layer = black outlines only, white made transparent so colors show through.
      const d = lineData.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = Math.min(255, Math.max(0, (235 - d[i]) * 1.4));
        d[i] = d[i + 1] = d[i + 2] = 20;
        d[i + 3] = a;
      }
      lc.putImageData(lineData, 0, 0);
      ctx = col.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, SIZE, SIZE);
      img = ctx.getImageData(0, 0, SIZE, SIZE);
      undo = [];
      setMode("fill");
      if (p.say) kw.speakWord("cl-" + p.id, p.say, p.en);
    };
    im.onerror = () => {
      p.ok = false;
      showPicker();
    };
    im.src = "pics/" + p.id + ".png";
  }

  // Connected regions of non-outline pixels (iterative flood, 4-neighbour).
  function buildLabels(px) {
    const n = SIZE * SIZE;
    labels = new Int32Array(n);
    for (let i = 0; i < n; i++)
      if (px[i * 4] < LINE) labels[i] = 0;
      else labels[i] = -1;
    let id = 0;
    const stack = new Int32Array(n);
    for (let s = 0; s < n; s++) {
      if (labels[s] !== -1) continue;
      id++;
      let top = 0;
      stack[top++] = s;
      labels[s] = id;
      while (top) {
        const i = stack[--top],
          x = i % SIZE;
        const nb = [
          x > 0 ? i - 1 : -1,
          x < SIZE - 1 ? i + 1 : -1,
          i - SIZE,
          i + SIZE,
        ];
        for (const j of nb)
          if (j >= 0 && j < n && labels[j] === -1) {
            labels[j] = id;
            stack[top++] = j;
          }
      }
    }
  }

  // ---------------------------------------------------------------- painting
  function pos(e) {
    const r = $("color").getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(SIZE - 1, Math.round(((e.clientX - r.left) / r.width) * SIZE)),
      ),
      y: Math.max(
        0,
        Math.min(SIZE - 1, Math.round(((e.clientY - r.top) / r.height) * SIZE)),
      ),
    };
  }

  // Region under the finger; a tap on an outline picks the nearest region.
  function regionAt(x, y) {
    let l = labels[y * SIZE + x];
    if (l > 0) return l;
    for (let r = 1; r <= 14; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const xx = x + dx,
            yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= SIZE || yy >= SIZE) continue;
          l = labels[yy * SIZE + xx];
          if (l > 0) return l;
        }
    return 0;
  }

  function hexRgb(h) {
    const v = parseInt(h.slice(1), 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function hsl(h, s, l) {
    const c = document.createElement("canvas").getContext("2d");
    c.fillStyle = "hsl(" + h + "," + s + "%," + l + "%)";
    return hexRgb(c.fillStyle);
  }

  // Pattern tiles (48x48) drawn with the last plain color as base.
  function tile(kind) {
    const key = kind + color;
    if (tiles[key]) return tiles[key];
    const c = document.createElement("canvas");
    c.width = c.height = 48;
    const g = c.getContext("2d");
    g.fillStyle = color === "#ffffff" ? "#ffe0f0" : color;
    g.fillRect(0, 0, 48, 48);
    g.fillStyle = "rgba(255,255,255,0.85)";
    if (kind === "dots")
      for (const [x, y] of [
        [12, 12],
        [36, 36],
      ]) {
        g.beginPath();
        g.arc(x, y, 7, 0, 7);
        g.fill();
      }
    if (kind === "stripes") {
      g.fillRect(0, 0, 48, 12);
      g.fillRect(0, 24, 48, 12);
    }
    if (kind === "stars" || kind === "hearts") {
      g.font = "22px sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(kind === "stars" ? "⭐" : "💗", 12, 12);
      g.fillText(kind === "stars" ? "⭐" : "💗", 36, 36);
    }
    return (tiles[key] = g.getImageData(0, 0, 48, 48).data);
  }

  // Returns (x,y) -> [r,g,b] for the current swatch.
  function painter() {
    if (color === "rainbow") {
      hue = (hue + 47) % 360;
      const rgb = hsl(hue, 90, 58);
      return () => rgb;
    }
    if (SPECIAL.includes(color)) {
      const t = tile(color);
      return (x, y) => {
        const k = ((y % 48) * 48 + (x % 48)) * 4;
        return [t[k], t[k + 1], t[k + 2]];
      };
    }
    const rgb = hexRgb(color);
    return () => rgb;
  }

  function setPx(i, rgb) {
    const d = img.data,
      k = i * 4;
    d[k] = rgb[0];
    d[k + 1] = rgb[1];
    d[k + 2] = rgb[2];
    d[k + 3] = 255;
  }

  function fill(x, y) {
    const l = regionAt(x, y);
    if (!l) return;
    pushUndo();
    const paint = painter();
    const n = SIZE * SIZE;
    const mark = new Uint8Array(n);
    for (let i = 0; i < n; i++)
      if (labels[i] === l) {
        setPx(i, paint(i % SIZE, (i / SIZE) | 0));
        mark[i] = 1;
      }
    // Grow under the outline so no white seam stays between fill and line.
    for (let g = 0; g < GROW; g++) {
      const add = [];
      for (let i = 0; i < n; i++) {
        if (mark[i] || labels[i] !== 0) continue;
        const x0 = i % SIZE;
        if (
          (x0 > 0 && mark[i - 1]) ||
          (x0 < SIZE - 1 && mark[i + 1]) ||
          mark[i - SIZE] ||
          mark[i + SIZE]
        )
          add.push(i);
      }
      for (const i of add) {
        setPx(i, paint(i % SIZE, (i / SIZE) | 0));
        mark[i] = 1;
      }
    }
    ctx.putImageData(img, 0, 0);
    kw.sound.pop();
    kw.buzz(15);
  }

  // Brush stays inside the region where the stroke started.
  let brush = null;
  function dab(x, y) {
    const R = 22,
      paint = brush.paint;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        if (dx * dx + dy * dy > R * R) continue;
        const xx = x + dx,
          yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= SIZE || yy >= SIZE) continue;
        const i = yy * SIZE + xx,
          l = labels[i];
        if (l === brush.l || l === 0) setPx(i, paint(xx, yy));
      }
  }
  function strokeTo(p) {
    const a = brush.last,
      steps = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / 6));
    for (let s = 1; s <= steps; s++)
      dab(
        Math.round(a.x + ((p.x - a.x) * s) / steps),
        Math.round(a.y + ((p.y - a.y) * s) / steps),
      );
    brush.last = p;
    ctx.putImageData(img, 0, 0);
  }

  function stamp(x, y) {
    pushUndo();
    ctx.font = "110px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(sticker, x, y);
    img = ctx.getImageData(0, 0, SIZE, SIZE);
    kw.sound.snap();
  }

  function pushUndo() {
    undo.push(new ImageData(new Uint8ClampedArray(img.data), SIZE, SIZE));
    if (undo.length > 15) undo.shift();
  }

  const box = $("canvasBox");
  box.addEventListener("pointerdown", (e) => {
    if (!labels) return;
    const p = pos(e);
    if (mode === "fill") fill(p.x, p.y);
    else if (mode === "sticker") stamp(p.x, p.y);
    else {
      const l = regionAt(p.x, p.y);
      if (!l) return;
      pushUndo();
      box.setPointerCapture(e.pointerId);
      brush = { l, last: p, id: e.pointerId, paint: painter() };
      dab(p.x, p.y);
      ctx.putImageData(img, 0, 0);
    }
  });
  box.addEventListener("pointermove", (e) => {
    if (brush && e.pointerId === brush.id) strokeTo(pos(e));
  });
  const end = (e) => {
    if (brush && e.pointerId === brush.id) brush = null;
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);

  // ---------------------------------------------------------------- tools & palette
  function setMode(m) {
    mode = m;
    document
      .querySelectorAll(".tool[data-mode]")
      .forEach((t) => t.classList.toggle("on", t.dataset.mode === m));
    buildPalette();
  }

  function buildPalette() {
    const pal = $("palette");
    pal.innerHTML = "";
    if (mode === "sticker") {
      for (const s of STICKERS) {
        const d = document.createElement("div");
        d.className = "sw" + (s === sticker ? " on" : "");
        d.textContent = s;
        d.onclick = () => {
          kw.sound.tap();
          sticker = s;
          buildPalette();
        };
        pal.appendChild(d);
      }
      return;
    }
    for (const c of [...COLORS, ...SPECIAL]) {
      const d = document.createElement("div");
      d.className = "sw" + (c === color ? " on" : "");
      if (c[0] === "#") d.style.background = c;
      else if (c === "rainbow") d.classList.add("rainbow");
      else {
        d.style.background = "url(" + tileUrl(c) + ")";
      }
      d.onclick = () => {
        kw.sound.tap();
        // Patterns keep the last plain color as their base.
        if (c[0] === "#") lastPlain = c;
        color = c;
        if (!SPECIAL.includes(c) || c === "rainbow") {
          /* nothing */
        }
        buildPalette();
      };
      pal.appendChild(d);
    }
  }
  let lastPlain = COLORS[0];
  function tileUrl(kind) {
    const saved = color;
    color = lastPlain;
    const t = tile(kind);
    color = saved;
    const c = document.createElement("canvas");
    c.width = c.height = 48;
    c.getContext("2d").putImageData(
      new ImageData(new Uint8ClampedArray(t), 48, 48),
      0,
      0,
    );
    return c.toDataURL();
  }
  // Pattern fills use lastPlain as base color.
  const origTile = tile;
  tile = function (kind) {
    const saved = color;
    color = lastPlain;
    const t = origTile(kind);
    color = saved;
    return t;
  };

  document.querySelectorAll(".tool[data-mode]").forEach((t) => {
    t.onclick = () => {
      kw.sound.tap();
      setMode(t.dataset.mode);
    };
  });
  $("undoBtn").onclick = () => {
    if (!undo.length) return;
    kw.sound.back();
    img = undo.pop();
    ctx.putImageData(img, 0, 0);
  };
  $("doneBtn").onclick = () => {
    kw.sound.win();
    saveThumb();
    const r = $("doneBtn").getBoundingClientRect();
    for (let i = 0; i < 6; i++) {
      const s = document.createElement("div");
      s.className = "burst";
      s.textContent = ["⭐", "✨", "🌟", "💛"][i % 4];
      s.style.left = r.left + Math.random() * 300 + "px";
      s.style.top = r.top - Math.random() * 300 + "px";
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1000);
    }
    if (page.say) kw.speakWord("cl-" + page.id, page.say, page.en);
    setTimeout(showPicker, 1600);
  };

  function saveThumb() {
    const c = document.createElement("canvas");
    c.width = c.height = 300;
    const g = c.getContext("2d");
    g.drawImage($("color"), 0, 0, 300, 300);
    g.drawImage($("lines"), 0, 0, 300, 300);
    try {
      localStorage.setItem(
        "coloring.done." + page.id,
        c.toDataURL("image/jpeg", 0.8),
      );
    } catch (e) {}
  }

  // ---------------------------------------------------------------- wiring
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    if (!kw.onBack()) location.href = "/";
  };
  kw.onBack = () => {
    if (!$("paint").hidden) {
      saveThumb();
      showPicker();
      return true;
    }
    location.href = "/";
    return true;
  };

  fetch("config.json", { cache: "no-store" })
    .then((r) => r.json())
    .then((c) => {
      cfg = c;
      cat = cfg.cats[0].id;
      const want = new URLSearchParams(location.search).get("page");
      const direct = want && cfg.pages.find((p) => p.id === want);
      if (direct) open(direct);
      else showPicker();
    });

  // Remote debugging handle (tools/kw.mjs eval).
  window.coloring = {
    open: (id) => open(cfg.pages.find((p) => p.id === id)),
    fill: (x, y, c) => {
      if (c) color = c;
      fill(x, y);
      return labels ? labels[y * SIZE + x] : -1;
    },
    get regions() {
      let m = 0;
      if (labels)
        for (let i = 0; i < labels.length; i++)
          if (labels[i] > m) m = labels[i];
      return m;
    },
    setMode,
  };
})();
