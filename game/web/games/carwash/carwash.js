// Car wash + repair. A vehicle picture (from the puzzle set) gets covered with mud; the child
// works through steps: 🧽 scrub mud -> 🫧 foam -> 🚿 rinse -> 🌬️ dry, then repairs:
// 🛞 pump flat tires, 🔧 tighten bolts, ✨ polish. Each new vehicle adds a step (simple -> harder).
(function () {
  const $ = (id) => document.getElementById(id);
  const CARS = [
    ["firetruck", "Пожарная машина", "fire truck"],
    ["tractor", "Трактор", "tractor"],
    ["excavator", "Экскаватор", "excavator"],
    ["bus", "Автобус", "bus"],
    ["dumptruck", "Самосвал", "dump truck"],
    ["police", "Полицейская машина", "police car"],
    ["racecar", "Гоночная машина", "race car"],
    ["garbagetruck", "Мусоровоз", "garbage truck"],
    ["ambulance", "Скорая помощь", "ambulance"],
    ["bulldozer", "Бульдозер", "bulldozer"],
  ];
  // Step sets by level: wash is always first; repairs are added later.
  const PLAN = [
    ["mud", "rinse"],
    ["mud", "foam", "rinse"],
    ["mud", "foam", "rinse", "dry"],
    ["mud", "foam", "rinse", "dry", "tire"],
    ["mud", "foam", "rinse", "dry", "tire", "bolts"],
    ["mud", "foam", "rinse", "dry", "tire", "bolts", "shine"],
  ];
  const ICON = {
    mud: "🧽",
    foam: "🫧",
    rinse: "🚿",
    dry: "🌬️",
    tire: "🛞",
    bolts: "🔧",
    shine: "✨",
  };
  const S = 600; // layer canvas resolution
  let level = parseInt(localStorage.getItem("carwash.level") || "0", 10) || 0;
  let carIdx = parseInt(localStorage.getItem("carwash.car") || "0", 10) || 0;
  let steps = [],
    si = 0,
    g = null,
    idle = 0;

  function start() {
    level = Math.min(PLAN.length - 1, level);
    const car = CARS[carIdx % CARS.length];
    $("pic").src = "/games/puzzle/pics/" + car[0] + ".jpg";
    $("lvl").textContent = "⭐".repeat(level + 1);
    steps = PLAN[level];
    si = 0;
    const c = $("layer");
    c.width = c.height = S;
    g = c.getContext("2d");
    $("fixes").innerHTML = "";
    $("car").className = "";
    drawMud();
    renderSteps();
    beginStep();
    kw.speakWord("pz-" + car[0], car[1], car[2]);
  }

  function renderSteps() {
    const box = $("steps");
    box.innerHTML = "";
    steps.forEach((s, i) => {
      const d = document.createElement("div");
      d.className = "st" + (i < si ? " done" : i === si ? " on" : "");
      d.textContent = ICON[s];
      box.appendChild(d);
    });
  }

  // ---------------------------------------------------------------- layers
  function blobs(color, n, rmin, rmax, alpha) {
    for (let i = 0; i < n; i++) {
      const x = 60 + Math.random() * (S - 120),
        y = 80 + Math.random() * (S - 140),
        r = rmin + Math.random() * (rmax - rmin);
      g.fillStyle = color;
      g.globalAlpha = alpha;
      g.beginPath();
      for (let a = 0; a < 6.3; a += 0.5) {
        const rr = r * (0.75 + Math.random() * 0.4);
        g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.fill();
    }
    g.globalAlpha = 1;
  }
  function drawMud() {
    g.clearRect(0, 0, S, S);
    blobs("#7a5230", 16 + level * 3, 40, 90, 0.92);
    blobs("#5b3a1e", 10, 15, 35, 0.95);
  }
  function drawFoam() {
    g.clearRect(0, 0, S, S);
    for (let i = 0; i < 160; i++) {
      const x = Math.random() * S,
        y = 60 + Math.random() * (S - 100),
        r = 14 + Math.random() * 30;
      const gr = g.createRadialGradient(x - r / 3, y - r / 3, 2, x, y, r);
      gr.addColorStop(0, "#ffffff");
      gr.addColorStop(1, "#d8ecff");
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    }
  }
  function drawDrops() {
    g.clearRect(0, 0, S, S);
    g.fillStyle = "rgba(120,190,255,0.75)";
    for (let i = 0; i < 140; i++) {
      const x = Math.random() * S,
        y = 60 + Math.random() * (S - 100);
      g.beginPath();
      g.ellipse(x, y, 7, 11, 0, 0, 7);
      g.fill();
    }
  }
  // Fraction of the layer that is still covered (sampled).
  function covered() {
    const d = g.getImageData(0, 0, S, S).data;
    let n = 0,
      t = 0;
    for (let i = 3; i < d.length; i += 4 * 37) {
      t++;
      if (d[i] > 40) n++;
    }
    return n / t;
  }

  // ---------------------------------------------------------------- steps
  let start0 = 1;
  function beginStep() {
    renderSteps();
    const s = steps[si];
    $("tool").textContent = ICON[s];
    $("fixes").innerHTML = "";
    if (s === "foam") g.clearRect(0, 0, S, S);
    // Rinse washes off the foam the child applied; without a foam step, soap appears by itself.
    if (s === "rinse" && !steps.includes("foam")) drawFoam();
    if (s === "dry") drawDrops();
    if (s === "tire" || s === "bolts" || s === "shine") spots(s);
    start0 = s === "foam" ? 0 : Math.max(0.01, covered());
    armIdle();
  }

  // Repair targets placed over the vehicle.
  function spots(s) {
    const box = $("fixes");
    const pos =
      s === "tire"
        ? [
            [24, 78],
            [74, 78],
          ]
        : s === "bolts"
          ? [
              [30, 45],
              [50, 40],
              [70, 48],
            ]
          : [
              [30, 35],
              [60, 55],
              [45, 70],
              [75, 30],
            ];
    pos.forEach(([x, y]) => {
      const d = document.createElement("div");
      d.className = "fix " + s;
      d.style.left = x + "%";
      d.style.top = y + "%";
      d.dataset.n = s === "tire" ? 5 : s === "bolts" ? 4 : 3;
      d.textContent = s === "tire" ? "🛞" : s === "bolts" ? "🔩" : "✨";
      box.appendChild(d);
    });
  }

  function stepDone() {
    kw.sound.ding ? kw.sound.ding() : kw.sound.snap();
    kw.buzz(30);
    si++;
    if (si >= steps.length) return finish();
    setTimeout(beginStep, 500);
  }

  function finish() {
    clearTimeout(idle);
    g.clearRect(0, 0, S, S);
    renderSteps();
    $("tool").textContent = "";
    $("car").className = "shiny";
    kw.sound.win();
    kw.say("Как новенькая!");
    level = Math.min(PLAN.length - 1, level + 1);
    carIdx = (carIdx + 1) % CARS.length;
    localStorage.setItem("carwash.level", String(level));
    localStorage.setItem("carwash.car", String(carIdx));
    setTimeout(() => {
      $("car").classList.add("drive");
      kw.sound.engine && kw.sound.engine();
    }, 1600);
    setTimeout(start, 3800);
  }

  // ---------------------------------------------------------------- input
  function local(e) {
    const r = $("layer").getBoundingClientRect();
    return [
      ((e.clientX - r.left) / r.width) * S,
      ((e.clientY - r.top) / r.height) * S,
    ];
  }
  let id = null,
    last = 0;
  $("car").addEventListener("pointerdown", (e) => {
    id = e.pointerId;
    $("car").setPointerCapture(id);
    clearHand();
    act(e, true);
  });
  $("car").addEventListener(
    "pointermove",
    (e) => e.pointerId === id && act(e, false),
  );
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    $("tool").classList.remove("using");
    check();
  };
  $("car").addEventListener("pointerup", up);
  $("car").addEventListener("pointercancel", up);

  function moveTool(e) {
    const t = $("tool");
    t.style.left = e.clientX + "px";
    t.style.top = e.clientY + "px";
    t.classList.add("using");
  }

  function act(e, down) {
    const s = steps[si];
    if (!s) return;
    moveTool(e);
    armIdle();
    const [x, y] = local(e);
    if (s === "foam") {
      // Paint foam bubbles under the finger.
      for (let i = 0; i < 3; i++) {
        const r = 18 + Math.random() * 22;
        const xx = x + (Math.random() - 0.5) * 60,
          yy = y + (Math.random() - 0.5) * 60;
        const gr = g.createRadialGradient(xx - r / 3, yy - r / 3, 2, xx, yy, r);
        gr.addColorStop(0, "#fff");
        gr.addColorStop(1, "#d8ecff");
        g.fillStyle = gr;
        g.beginPath();
        g.arc(xx, yy, r, 0, 7);
        g.fill();
      }
      sound("foam");
      return;
    }
    if (s === "mud" || s === "rinse" || s === "dry" || s === "shine-layer") {
      g.globalCompositeOperation = "destination-out";
      g.beginPath();
      g.arc(x, y, s === "mud" ? 55 : 75, 0, 7);
      g.fill();
      g.globalCompositeOperation = "source-over";
      sound(s);
      return;
    }
    // Repairs: tap targets several times.
    if (!down) return;
    const t = e.target.closest(".fix");
    if (!t || t.classList.contains("ok")) return;
    t.dataset.n = +t.dataset.n - 1;
    t.classList.remove("bump");
    void t.offsetWidth;
    t.classList.add("bump");
    if (s === "tire") kw.slide(200, 320, 0.25, "sawtooth", 0.1);
    else if (s === "bolts") kw.sound.ratchet();
    else kw.tone(1200 + Math.random() * 600, 0, 0.2, "sine", 0.15);
    if (+t.dataset.n <= 0) {
      t.classList.add("ok");
      kw.sound.snap();
    }
    if ([...$("fixes").children].every((f) => f.classList.contains("ok")))
      setTimeout(stepDone, 400);
  }

  function sound(s) {
    const now = Date.now();
    if (now - last < 120) return;
    last = now;
    if (s === "mud") kw.sound.buzzTool ? kw.sound.buzzTool() : kw.sound.tick();
    else if (s === "rinse")
      kw.sound.splash ? kw.sound.splash() : kw.sound.tick();
    else kw.sound.tick();
  }

  function check() {
    const s = steps[si];
    if (!s) return;
    const c = covered();
    if (s === "foam") {
      if (c > 0.55) stepDone();
      return;
    }
    if (s === "mud" || s === "rinse" || s === "dry") if (c < 0.06) stepDone();
  }

  // ---------------------------------------------------------------- hints
  function clearHand() {
    $("hand").className = "";
  }
  function armIdle() {
    clearTimeout(idle);
    idle = setTimeout(() => {
      const h = $("hand"),
        r = $("car").getBoundingClientRect();
      h.style.left = r.left + r.width * 0.3 + "px";
      h.style.top = r.top + r.height * 0.5 + "px";
      h.className = "on swipe";
      setTimeout(clearHand, 2600);
    }, 7000);
  }

  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };
  $("pic").onload = () => {};
  start();

  window.carwash = {
    start,
    get state() {
      return { level, carIdx, steps, si, covered: g ? covered() : -1 };
    },
    clear: () => {
      g.clearRect(0, 0, S, S);
      check();
    },
    fillFoam: () => {
      drawFoam();
      check();
    },
    fixAll: () => {
      [...$("fixes").children].forEach((f) => f.classList.add("ok"));
      stepDone();
    },
    set level(v) {
      level = v;
      localStorage.setItem("carwash.level", String(v));
    },
  };
})();
