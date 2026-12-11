// Kids jigsaw (square pieces) for a 2.5-year-old.
// Settings come from config.json and can be changed remotely without reinstalling.
(function () {
  const $ = (id) => document.getElementById(id);
  const DEFAULTS = {
    grid: 3,
    hintDelay: 7,
    snap: 0.55,
    glowOnDrag: true,
    trayScale: 0.85,
    wrongHint: 2, // wrong drops of one piece before the finger shows its place
    // Adaptive difficulty: more pieces = fewer hints.
    // ghost = faded picture under the board, lines = cell outlines (1 full, 0.5 faint, 0 none),
    // hint = idle seconds before the finger hint (0 = never), snap = snap radius in piece sizes.
    levels: [
      {
        grid: 2,
        ghost: 0.3,
        lines: 1,
        glow: true,
        snap: 0.6,
        hint: 6,
        intro: 1,
      },
      {
        grid: 3,
        ghost: 0.22,
        lines: 1,
        glow: true,
        snap: 0.55,
        hint: 7,
        intro: 1,
      },
      {
        grid: 4,
        ghost: 0.12,
        lines: 1,
        glow: true,
        snap: 0.45,
        hint: 12,
        intro: 1,
      },
      {
        grid: 5,
        ghost: 0.06,
        lines: 0.5,
        glow: false,
        snap: 0.4,
        hint: 20,
        intro: 1,
      },
      {
        grid: 6,
        ghost: 0,
        lines: 0.5,
        glow: false,
        snap: 0.35,
        hint: 30,
        intro: 1,
      },
      {
        grid: 7,
        ghost: 0,
        lines: 0,
        glow: false,
        snap: 0.32,
        hint: 0,
        intro: 1,
      },
    ],
    pics: [],
  };
  let cfg = DEFAULTS;
  let lv = null; // current level settings
  let stats = { wrong: 0, hints: 0, t0: 0 }; // per-round counters (debug)
  // Level is per picture: every picture starts at level 1, each solve re-scatters
  // the same picture into more pieces until the last level.
  let level = 1;
  const getLevel = () => level;
  const setLevel = (v) => (level = Math.min(cfg.levels.length, Math.max(1, v)));
  let pic = null; // current picture {id, title, src}
  let pieces = []; // {el, r, c, placed, slot}
  let L = null; // layout numbers
  let idleTimer = 0,
    handTimer = 0;
  let stage = "picker"; // picker | intro | play | win
  let topZ = 10;

  const solved = () => {
    try {
      return JSON.parse(localStorage.getItem("puzzle.solved") || "{}");
    } catch (e) {
      return {};
    }
  };
  const markSolved = (id) => {
    const s = solved();
    s[id] = (s[id] || 0) + 1;
    localStorage.setItem("puzzle.solved", JSON.stringify(s));
  };

  // ---------------------------------------------------------------- picker
  function showPicker() {
    stage = "picker";
    clearHints();
    $("play").hidden = true;
    $("picker").hidden = false;
    const grid = $("pickGrid");
    grid.innerHTML = "";
    const done = solved();
    for (const p of cfg.pics) {
      const d = document.createElement("div");
      d.className = "pick";
      d.style.backgroundImage = "url('" + p.src + "')";
      // Hide pictures whose image is not generated yet.
      if (p.ok === false) continue;
      if (p.ok === undefined) {
        const probe = new Image();
        probe.onload = () => (p.ok = true);
        probe.onerror = () => {
          p.ok = false;
          d.remove();
        };
        probe.src = p.src;
      }
      if (done[p.id]) d.innerHTML = '<span class="star">⭐</span>';
      d.onclick = () => {
        kw.sound.tap();
        start(p);
      };
      grid.appendChild(d);
    }
    $("lvl").textContent = "";
  }

  function showLevel() {
    const n = getLevel(),
      max = cfg.levels.length;
    $("lvl").textContent = "⭐".repeat(n) + "☆".repeat(max - n);
  }
  let autoTimer = 0;

  // ---------------------------------------------------------------- layout
  function layout() {
    const W = innerWidth,
      H = innerHeight,
      n = lv.grid;
    const S = Math.floor(Math.min(H * 0.86, W * 0.46) / n) * n;
    const size = S / n;
    const bx = Math.round((W - S) / 2),
      by = Math.round((H - S) / 2);
    L = { W, H, n, S, size, bx, by, side: bx };
    const board = $("board");
    Object.assign(board.style, {
      left: bx + "px",
      top: by + "px",
      width: S + "px",
      height: S + "px",
    });
    $("ghost").style.backgroundImage = $("full").style.backgroundImage =
      "url('" + pic.src + "')";
    // Tray slots: columns left and right of the board; left one starts below the home button.
    const count = n * n,
      leftCount = Math.floor(count / 2),
      rightCount = count - leftCount;
    // Each side: a grid of non-overlapping slots; column count is chosen for the biggest pieces.
    const sideW = bx - H * 0.02;
    const areas = [
      { x0: H * 0.01, top: H * 0.17, k: leftCount },
      { x0: bx + S + H * 0.01, top: H * 0.03, k: rightCount },
    ];
    const fitFor = (cols) => {
      let fit = cfg.trayScale;
      for (const a of areas) {
        const rows = Math.ceil(a.k / cols);
        const cw = sideW / cols,
          ch = (H - a.top - H * 0.03) / rows;
        fit = Math.min(fit, (Math.min(cw, ch) * 0.9) / size);
      }
      return fit;
    };
    let cols = 1;
    for (let c = 2; c <= 5; c++) if (fitFor(c) > fitFor(cols) + 0.001) cols = c;
    for (const a of areas) {
      a.rows = Math.ceil(a.k / cols);
      a.cw = sideW / cols;
      a.ch = (H - a.top - H * 0.03) / a.rows;
    }
    L.tray = fitFor(cols);
    const slots = [];
    for (const a of areas)
      for (let i = 0; i < a.k; i++) {
        const row = Math.floor(i / cols),
          c = i % cols;
        const cx = a.x0 + a.cw * (c + 0.5);
        const cy = a.top + a.ch * (row + 0.5);
        slots.push({ x: cx - size / 2, y: cy - size / 2 });
      }
    L.slots = slots;
  }

  const cellPos = (p) => ({ x: L.bx + p.c * L.size, y: L.by + p.r * L.size });

  function place(p, x, y, scale, rot) {
    p.el.style.left = x + "px";
    p.el.style.top = y + "px";
    p.el.style.transform =
      "scale(" + (scale || 1) + ") rotate(" + (rot || 0) + "deg)";
  }

  function putInTray(p) {
    const s = L.slots[p.slot];
    // Stale timers from a previous round may still fire after a restart.
    if (!s || !pieces.includes(p)) return;
    place(p, s.x, s.y, L.tray, p.rot);
  }

  // ---------------------------------------------------------------- game
  function start(p, lvl) {
    pic = p;
    stage = "intro";
    setLevel(lvl || 1);
    lv = Object.assign({}, cfg.levels[getLevel() - 1]);
    stats = { wrong: 0, hints: 0, t0: Date.now() };
    $("picker").hidden = true;
    $("play").hidden = false;
    $("winBar").hidden = true;
    $("full").className = "";
    $("ghost").style.opacity = lv.ghost;
    $("board").dataset.lines = String(lv.lines);
    showLevel();
    layout();
    buildCells();
    $("pieces").innerHTML = "";
    pieces = [];
    // Intro: the whole picture is shown, a pulsing finger invites to tap it.
    $("full").classList.add("show");
    $("full").style.animation = "none";
    const th = $("tapHint");
    th.style.left = L.bx + L.S / 2 - L.H * 0.04 + "px";
    th.style.top = L.by + L.S / 2 - L.H * 0.04 + "px";
    th.classList.add("on");
    if (p.say) kw.speakWord("pz-" + p.id, p.say, p.en);
    $("board").onclick = () => {
      if (stage === "intro") scatter();
    };
  }

  function buildCells() {
    const cells = $("cells");
    cells.innerHTML = "";
    for (let r = 0; r < L.n; r++)
      for (let c = 0; c < L.n; c++) {
        const d = document.createElement("div");
        d.className = "cell";
        d.id = "cell-" + r + "-" + c;
        Object.assign(d.style, {
          left: c * L.size + "px",
          top: r * L.size + "px",
          width: L.size + "px",
          height: L.size + "px",
        });
        cells.appendChild(d);
      }
  }

  function scatter() {
    stage = "play";
    $("tapHint").classList.remove("on");
    $("board").onclick = null;
    $("full").className = "";
    $("full").style.animation = "";
    kw.sound.pop();
    kw.buzz(25);
    const order = shuffle([...Array(L.n * L.n).keys()]);
    const box = $("pieces");
    for (let r = 0; r < L.n; r++)
      for (let c = 0; c < L.n; c++) {
        const el = document.createElement("div");
        el.className = "piece";
        const p = {
          el,
          r,
          c,
          placed: false,
          slot: order.pop(),
          rot: Math.round(Math.random() * 14 - 7),
        };
        Object.assign(el.style, {
          width: L.size + "px",
          height: L.size + "px",
          backgroundImage: "url('" + pic.src + "')",
          backgroundSize: L.S + "px " + L.S + "px",
          backgroundPosition: -c * L.size + "px " + -r * L.size + "px",
          backgroundOrigin: "border-box",
          zIndex: ++topZ,
        });
        // Start from the correct place, then fly out to the tray: shows where things belong.
        const home = cellPos(p);
        place(p, home.x, home.y, 1, 0);
        box.appendChild(el);
        pieces.push(p);
        bindDrag(p);
      }
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        pieces.forEach((p, i) => setTimeout(() => putInTray(p), i * 60)),
      ),
    );
    armIdle();
  }

  function bindDrag(p) {
    let dx = 0,
      dy = 0,
      sx = 0,
      sy = 0,
      moved = false,
      id = null;
    p.el.addEventListener("pointerdown", (e) => {
      if (p.placed || stage !== "play" || id !== null) return;
      id = e.pointerId;
      p.el.setPointerCapture(id);
      const rect = p.el.getBoundingClientRect();
      // Grab the piece at full size, centered under the finger.
      dx = L.size / 2;
      dy = L.size / 2;
      sx = e.clientX;
      sy = e.clientY;
      moved = false;
      p.el.classList.add("drag");
      p.el.style.zIndex = ++topZ;
      place(p, e.clientX - dx, e.clientY - dy, 1.06, 0);
      kw.sound.pick();
      clearHints();
      if (lv.glow) glow(p, true);
      void rect;
    });
    p.el.addEventListener("pointermove", (e) => {
      if (e.pointerId !== id) return;
      if (Math.hypot(e.clientX - sx, e.clientY - sy) > 8) moved = true;
      place(p, e.clientX - dx, e.clientY - dy, 1.06, 0);
    });
    const up = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      p.el.classList.remove("drag");
      glow(p, false);
      const x = parseFloat(p.el.style.left),
        y = parseFloat(p.el.style.top);
      const home = cellPos(p);
      if (Math.hypot(x - home.x, y - home.y) < L.size * lv.snap) snap(p);
      else {
        putInTray(p);
        if (moved) {
          stats.wrong++;
          p.wrong = (p.wrong || 0) + 1;
        }
        // Two wrong drops of the same piece -> show where it goes (all levels).
        if (moved && p.wrong >= cfg.wrongHint) {
          kw.sound.back();
          p.wrong = 0;
          setTimeout(() => showHand(p), 300);
        } else if (!moved) {
          // A tap without dragging: show where this piece goes.
          p.el.classList.remove("wiggle");
          void p.el.offsetWidth;
          p.el.classList.add("wiggle");
          showHand(p);
        } else kw.sound.back();
      }
      armIdle();
    };
    p.el.addEventListener("pointerup", up);
    p.el.addEventListener("pointercancel", up);
  }

  function snap(p) {
    p.placed = true;
    const home = cellPos(p);
    p.el.classList.add("placed");
    place(p, home.x, home.y, 1, 0);
    kw.sound.snap();
    kw.buzz(30);
    sparks(home.x + L.size / 2, home.y + L.size / 2, 4);
    if (pieces.every((q) => q.placed)) setTimeout(win, 350);
  }

  function win() {
    stage = "win";
    clearHints();
    markSolved(pic.id);
    $("full").classList.add("show");
    kw.sound.win();
    setTimeout(
      () =>
        pic.say
          ? kw.speakWord("pz-" + pic.id, pic.say, pic.en)
          : kw.say("Молодец!"),
      700,
    );
    for (let i = 0; i < 3; i++)
      setTimeout(() => sparks(L.W / 2, L.H / 2, 12), i * 450);
    setTimeout(() => {
      $("winBar").hidden = false;
    }, 1200);
    // Same picture falls apart into more pieces by itself.
    clearTimeout(autoTimer);
    if (level < cfg.levels.length) {
      const same = pic;
      autoTimer = setTimeout(() => {
        if (stage === "win" && pic === same) start(pic, level + 1);
      }, 4500);
    }
  }

  // ▶ after a win: same picture, more pieces; after the last level, a new picture.
  function next() {
    clearTimeout(autoTimer);
    if (pic && level < cfg.levels.length) return start(pic, level + 1);
    const done = solved();
    const list = cfg.pics.filter((p) => p.id !== pic.id);
    const fresh = list.filter((p) => !done[p.id]);
    const pool = fresh.length ? fresh : list;
    start(pool[Math.floor(Math.random() * pool.length)]);
  }

  // ---------------------------------------------------------------- hints
  function glow(p, on) {
    const cell = $("cell-" + p.r + "-" + p.c);
    if (cell) cell.classList.toggle("glow", on);
  }

  function clearHints() {
    clearTimeout(idleTimer);
    clearTimeout(handTimer);
    document
      .querySelectorAll(".cell.glow")
      .forEach((c) => c.classList.remove("glow"));
    $("hand").className = "";
  }

  function armIdle() {
    clearTimeout(idleTimer);
    if (stage !== "play" || !lv.hint) return;
    idleTimer = setTimeout(() => {
      const left = pieces.filter((p) => !p.placed);
      if (left.length) showHand(left[Math.floor(Math.random() * left.length)]);
    }, lv.hint * 1000);
  }

  // Finger travels from the piece to its place, the place glows.
  function showHand(p) {
    clearHints();
    stats.hints++;
    const hand = $("hand");
    const from = L.slots[p.slot],
      to = cellPos(p);
    const off = L.size * 0.3;
    hand.className = "";
    hand.style.transition = "none";
    hand.style.left = from.x + off + "px";
    hand.style.top = from.y + off + "px";
    void hand.offsetWidth;
    hand.style.transition = "";
    hand.className = "on";
    glow(p, true);
    p.el.classList.remove("wiggle");
    void p.el.offsetWidth;
    p.el.classList.add("wiggle");
    handTimer = setTimeout(() => {
      hand.style.left = to.x + off + "px";
      hand.style.top = to.y + off + "px";
      handTimer = setTimeout(() => {
        hand.className = "";
        glow(p, false);
        armIdle();
      }, 2600);
    }, 350);
  }

  function sparks(x, y, k) {
    const icons = ["⭐", "✨", "🌟", "💛", "🎈"];
    for (let i = 0; i < k; i++) {
      const s = document.createElement("div");
      s.className = "spark";
      s.textContent = icons[i % icons.length];
      const a = Math.random() * Math.PI * 2,
        d = L.H * (0.15 + Math.random() * 0.3);
      s.style.left = x - L.H * 0.035 + "px";
      s.style.top = y - L.H * 0.035 + "px";
      s.style.setProperty("--dx", Math.cos(a) * d + "px");
      s.style.setProperty("--dy", Math.sin(a) * d + "px");
      s.style.setProperty(
        "--rot",
        Math.round(Math.random() * 360 - 180) + "deg",
      );
      document.body.appendChild(s);
      setTimeout(() => s.remove(), 1700);
    }
  }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------------------------------------------------------------- wiring
  addEventListener("resize", () => {
    if (stage === "picker" || !pic) return;
    layout();
    buildCells();
    for (const p of pieces) {
      Object.assign(p.el.style, {
        width: L.size + "px",
        height: L.size + "px",
        backgroundSize: L.S + "px " + L.S + "px",
        backgroundPosition: -p.c * L.size + "px " + -p.r * L.size + "px",
      });
      if (p.placed) {
        const h = cellPos(p);
        place(p, h.x, h.y, 1, 0);
      } else putInTray(p);
    }
  });

  $("homeBtn").onclick = () => {
    kw.sound.tap();
    if (!kw.onBack()) location.href = "/";
  };
  $("nextBtn").onclick = () => {
    kw.sound.tap();
    next();
  };
  $("listBtn").onclick = () => {
    kw.sound.tap();
    showPicker();
  };
  kw.onBack = () => {
    if (stage !== "picker") {
      showPicker();
      return true;
    }
    location.href = "/";
    return true;
  };

  fetch("config.json", { cache: "no-store" })
    .then((r) => r.json())
    .then((c) => {
      cfg = Object.assign({}, DEFAULTS, c);
      cfg.pics = cfg.pics.map((p) =>
        Object.assign({ src: "pics/" + p.id + ".jpg" }, p),
      );
      const want = new URLSearchParams(location.search).get("pic");
      const direct = want && cfg.pics.find((p) => p.id === want);
      if (direct) start(direct);
      else showPicker();
    });

  // Remote debugging handle (tools/kw.mjs eval).
  window.puzzle = {
    get stage() {
      return stage;
    },
    get cfg() {
      return cfg;
    },
    get stats() {
      return stats;
    },
    get level() {
      return getLevel();
    },
    set level(v) {
      setLevel(v);
      showLevel();
    },
    start: (id, lvl) =>
      start(cfg.pics.find((p) => p.id === id) || cfg.pics[0], lvl),
    next: () => next(),
    wrong: () => {
      // Simulate a wrong drop of the first free piece (debug).
      const p = pieces.find((q) => !q.placed);
      if (!p) return 0;
      stats.wrong++;
      p.wrong = (p.wrong || 0) + 1;
      if (p.wrong >= cfg.wrongHint) {
        p.wrong = 0;
        showHand(p);
      }
      return p.wrong;
    },
    tapIntro: () => stage === "intro" && scatter(),
    solveOne: () => {
      const p = pieces.find((q) => !q.placed);
      if (p) snap(p);
      return pieces.filter((q) => !q.placed).length;
    },
    solveAll: () => pieces.filter((q) => !q.placed).forEach(snap),
  };
})();
