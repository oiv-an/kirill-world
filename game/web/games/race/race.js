// Simple kids race: road seen from behind. Hold finger = drive, move finger = steer.
// Bumps are soft (no game over). Stars are collected. Tunable via config.json.
(function () {
  const cv = document.getElementById("c");
  const g = cv.getContext("2d");
  const DEF = {
    maxSpeed: 14,
    accel: 7,
    brake: 5,
    traffic: 0.55,
    cones: 0.35,
    stars: 0.6,
    laneCount: 3,
  };
  let cfg = DEF;
  let W, H, DPR, HOR, HALF;
  const D0 = 4,
    ZFAR = 70,
    PZ = 1.6; // camera constant, draw distance, player distance
  const player = { x: 0, tx: 0, v: 0, wob: 0, color: "#e8413c" };
  let objs = [],
    dist = 0,
    touching = false,
    starCount = 0,
    last = 0,
    idle = 0,
    spawnZ = 0;
  const COLORS = [
    "#3b7ddd",
    "#f2c230",
    "#4cb860",
    "#9b59d0",
    "#ff8c2a",
    "#20b2aa",
  ];

  function resize() {
    DPR = Math.min(devicePixelRatio || 1, 2);
    W = innerWidth;
    H = innerHeight;
    cv.width = W * DPR;
    cv.height = H * DPR;
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    HOR = H * 0.36;
    HALF = W * 0.62;
  }
  // Projection: z=0 → bottom of screen, z→∞ → horizon.
  const sc = (z) => D0 / (D0 + Math.max(z, -D0 * 0.9));
  const sy = (z) => HOR + (H - HOR) * sc(z);
  const sx = (x, z) => W / 2 + x * HALF * sc(z);

  // ---------------------------------------------------------------- audio (engine + horn + boing)
  let ac = null,
    eng = null,
    engGain = null;
  function audio() {
    if (ac) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      eng = ac.createOscillator();
      eng.type = "sawtooth";
      const lp = ac.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 420;
      engGain = ac.createGain();
      engGain.gain.value = 0;
      eng.connect(lp).connect(engGain).connect(ac.destination);
      eng.start();
    } catch (e) {
      ac = null;
    }
  }
  function beep(f, t0, dur, type, vol) {
    if (!ac) return;
    const t = ac.currentTime + t0,
      o = ac.createOscillator(),
      gg = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    gg.gain.setValueAtTime(0.0001, t);
    gg.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    gg.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(gg).connect(ac.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  const horn = () => {
    beep(392, 0, 0.35, "square", 0.12);
    beep(494, 0, 0.35, "square", 0.1);
    beep(392, 0.42, 0.3, "square", 0.12);
    beep(494, 0.42, 0.3, "square", 0.1);
  };
  const boing = () => {
    if (!ac) return;
    const t = ac.currentTime,
      o = ac.createOscillator(),
      gg = ac.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(500, t);
    o.frequency.exponentialRampToValueAtTime(140, t + 0.35);
    gg.gain.setValueAtTime(0.25, t);
    gg.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(gg).connect(ac.destination);
    o.start(t);
    o.stop(t + 0.45);
  };
  const ding = () => {
    beep(988, 0, 0.12, "triangle", 0.2);
    beep(1319, 0.08, 0.2, "triangle", 0.18);
  };

  // ---------------------------------------------------------------- world
  const lanes = () => {
    const n = cfg.laneCount,
      r = [];
    for (let i = 0; i < n; i++) r.push(-0.72 + (1.44 * (i + 0.5)) / n);
    return r;
  };
  function spawn(z) {
    const L = lanes(),
      lane = L[Math.floor(Math.random() * L.length)];
    const r = Math.random();
    if (r < cfg.traffic)
      objs.push({
        t: "car",
        x: lane,
        z,
        v: 3 + Math.random() * 4,
        color: COLORS[Math.floor(Math.random() * COLORS.length)],
        truck: Math.random() < 0.25,
      });
    else if (r < cfg.traffic + cfg.cones)
      objs.push({ t: "cone", x: lane + (Math.random() - 0.5) * 0.15, z, v: 0 });
    if (Math.random() < cfg.stars)
      objs.push({
        t: "star",
        x: L[Math.floor(Math.random() * L.length)],
        z: z + 4,
        v: 0,
      });
  }
  function init() {
    objs = [];
    for (let z = 12; z < ZFAR; z += 9) spawn(z);
    for (let z = 0; z < ZFAR; z += 5) {
      objs.push({
        t: "tree",
        x: -1.45 - Math.random() * 0.6,
        z,
        v: 0,
        k: Math.random(),
      });
      objs.push({
        t: "tree",
        x: 1.45 + Math.random() * 0.6,
        z: z + 2.5,
        v: 0,
        k: Math.random(),
      });
    }
    spawnZ = 0;
  }

  // ---------------------------------------------------------------- input
  const toRoadX = (px) =>
    Math.max(-0.82, Math.min(0.82, (px - W / 2) / (HALF * sc(PZ))));
  cv.addEventListener("pointerdown", (e) => {
    audio();
    if (ac && ac.state === "suspended") ac.resume();
    touching = true;
    player.tx = toRoadX(e.clientX);
    cv.setPointerCapture(e.pointerId);
  });
  cv.addEventListener("pointermove", (e) => {
    if (touching) player.tx = toRoadX(e.clientX);
  });
  const up = () => {
    touching = false;
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  document.getElementById("horn").addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    audio();
    horn();
    kw.buzz(20);
  });
  document.getElementById("homeBtn").onclick = () => {
    location.href = "/";
  };

  // ---------------------------------------------------------------- update
  function update(dt) {
    const p = player;
    if (touching) p.v = Math.min(cfg.maxSpeed, p.v + cfg.accel * dt);
    else p.v = Math.max(0, p.v - cfg.brake * dt);
    p.x += (p.tx - p.x) * Math.min(1, dt * 5);
    p.wob = Math.max(0, p.wob - dt * 2);
    dist += p.v * dt;
    idle = p.v < 0.3 && !touching ? idle + dt : 0;
    if (engGain) {
      engGain.gain.setTargetAtTime(p.v > 0.2 ? 0.05 : 0.0, ac.currentTime, 0.1);
      eng.frequency.setTargetAtTime(45 + p.v * 9, ac.currentTime, 0.1);
    }

    spawnZ += p.v * dt;
    if (spawnZ > 9) {
      spawnZ = 0;
      spawn(ZFAR - 2);
    }
    for (const o of objs) {
      o.z -= (p.v - o.v) * dt;
      if (o.t === "tree") {
        if (o.z < -2) o.z += ZFAR;
        continue;
      }
      if (o.vx) {
        o.x += o.vx * dt;
        o.vx *= 0.92;
      }
      if (o.done) continue;
      if (
        Math.abs(o.z - PZ) < (o.t === "star" ? 0.9 : 0.7) &&
        Math.abs(o.x - p.x) < (o.t === "star" ? 0.3 : 0.34)
      ) {
        if (o.t === "star") {
          o.done = true;
          o.gone = true;
          starCount++;
          document.getElementById("stars").textContent = "⭐ " + starCount;
          ding();
          kw.buzz(15);
        } else {
          o.done = true;
          o.vx = (o.x >= p.x ? 1 : -1) * 3; // the other thing gently slides away
          if (o.t === "car") o.v = Math.max(o.v, p.v + 2);
          p.v *= 0.35;
          p.wob = 1;
          boing();
          kw.buzz(60);
        }
      }
    }
    objs = objs.filter((o) => !o.gone && o.z > -3 && o.z < ZFAR + 25);
  }

  // ---------------------------------------------------------------- draw
  function rrect(x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  function drawSky(t) {
    const sk = g.createLinearGradient(0, 0, 0, HOR);
    sk.addColorStop(0, "#7cc7ff");
    sk.addColorStop(1, "#d8f0ff");
    g.fillStyle = sk;
    g.fillRect(0, 0, W, HOR + 2);
    g.fillStyle = "#ffe066";
    g.beginPath();
    g.arc(W * 0.85, HOR * 0.35, H * 0.07, 0, 7);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.95)";
    for (let i = 0; i < 4; i++) {
      const cx =
          ((((i * W * 0.31 + t * 12 - dist * 0.5) % (W * 1.3)) + W * 1.3) %
            (W * 1.3)) -
          W * 0.15,
        cy = HOR * (0.2 + 0.15 * (i % 3));
      for (const [dx, dy, r] of [
        [0, 0, 1],
        [0.9, 0.15, 0.8],
        [-0.9, 0.2, 0.7],
        [0.3, -0.4, 0.75],
      ]) {
        g.beginPath();
        g.arc(cx + dx * H * 0.045, cy + dy * H * 0.045, r * H * 0.045, 0, 7);
        g.fill();
      }
    }
    g.fillStyle = "#7ccf6b";
    for (let i = -1; i < 6; i++) {
      g.beginPath();
      g.ellipse(
        ((((i * W * 0.28 - dist * 0.8) % (W * 1.4)) + W * 1.4) % (W * 1.4)) -
          W * 0.2,
        HOR + 4,
        W * 0.18,
        H * 0.09,
        0,
        Math.PI,
        0,
      );
      g.fill();
    }
  }

  function drawRoad() {
    const SEG = 2.5,
      off = dist % SEG,
      base = Math.floor(dist / SEG);
    for (let i = Math.ceil(ZFAR / SEG); i >= 0; i--) {
      const z1 = i * SEG - off,
        z2 = z1 + SEG;
      const y1 = sy(z1),
        y2 = sy(z2),
        s1 = sc(z1),
        s2 = sc(z2);
      const odd = (i + base) % 2 === 0;
      g.fillStyle = odd ? "#8fd97a" : "#84cf70";
      g.fillRect(0, y2, W, y1 - y2 + 1);
      const quad = (a, b, col) => {
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(W / 2 + a * HALF * s1, y1);
        g.lineTo(W / 2 + b * HALF * s1, y1);
        g.lineTo(W / 2 + b * HALF * s2, y2);
        g.lineTo(W / 2 + a * HALF * s2, y2);
        g.fill();
      };
      quad(-1.08, 1.08, odd ? "#e84a4a" : "#ffffff"); // curbs
      quad(-1, 1, "#7d8796"); // asphalt
      if (odd) {
        const L = cfg.laneCount;
        for (let k = 1; k < L; k++) {
          const lx = -0.72 + (1.44 * k) / L;
          quad(lx - 0.018, lx + 0.018, "#ffffff");
        }
      }
    }
  }

  function drawCarBack(cx, by, w, color, truck, wob) {
    const h = w * (truck ? 1.0 : 0.72);
    g.save();
    g.translate(cx, by);
    g.rotate(Math.sin(wob * 18) * wob * 0.12);
    g.fillStyle = "rgba(0,0,0,.18)";
    g.beginPath();
    g.ellipse(0, 0, w * 0.58, w * 0.08, 0, 0, 7);
    g.fill();
    g.fillStyle = "#222";
    rrect(-w * 0.48, -w * 0.16, w * 0.2, w * 0.18, w * 0.04);
    g.fill();
    rrect(w * 0.28, -w * 0.16, w * 0.2, w * 0.18, w * 0.04);
    g.fill();
    g.fillStyle = color;
    rrect(-w / 2, -h, w, h * 0.92, w * 0.12);
    g.fill();
    if (truck) {
      g.fillStyle = "rgba(255,255,255,.25)";
      g.fillRect(-w * 0.42, -h * 0.9, w * 0.84, h * 0.04);
      g.fillRect(-w * 0.42, -h * 0.7, w * 0.84, h * 0.04);
    } else {
      g.fillStyle = "#bfe6ff";
      rrect(-w * 0.36, -h * 0.9, w * 0.72, h * 0.36, w * 0.08);
      g.fill();
      g.fillStyle = "rgba(255,255,255,.6)";
      g.fillRect(-w * 0.28, -h * 0.85, w * 0.08, h * 0.26);
    }
    g.fillStyle = "#ff3b30";
    rrect(-w * 0.46, -h * 0.42, w * 0.16, h * 0.14, w * 0.03);
    g.fill();
    rrect(w * 0.3, -h * 0.42, w * 0.16, h * 0.14, w * 0.03);
    g.fill();
    g.fillStyle = "#fff";
    rrect(-w * 0.14, -h * 0.34, w * 0.28, h * 0.12, w * 0.02);
    g.fill();
    g.fillStyle = "rgba(0,0,0,.15)";
    g.fillRect(-w * 0.5, -h * 0.2, w, h * 0.08);
    g.restore();
  }

  function drawTree(x, y, s, k) {
    g.fillStyle = "#8b5a2b";
    g.fillRect(x - s * 0.06, y - s * 0.4, s * 0.12, s * 0.4);
    g.fillStyle = k > 0.5 ? "#3fa34d" : "#2f8f43";
    g.beginPath();
    g.arc(x, y - s * 0.6, s * 0.3, 0, 7);
    g.arc(x - s * 0.18, y - s * 0.45, s * 0.2, 0, 7);
    g.arc(x + s * 0.18, y - s * 0.45, s * 0.2, 0, 7);
    g.fill();
  }
  function drawCone(x, y, s) {
    g.fillStyle = "#ff7a1a";
    g.beginPath();
    g.moveTo(x, y - s);
    g.lineTo(x + s * 0.35, y);
    g.lineTo(x - s * 0.35, y);
    g.fill();
    g.fillStyle = "#fff";
    g.fillRect(x - s * 0.2, y - s * 0.55, s * 0.4, s * 0.12);
    g.fillStyle = "#ff7a1a";
    rrect(x - s * 0.45, y - s * 0.08, s * 0.9, s * 0.1, s * 0.03);
    g.fill();
  }
  function drawStar(x, y, s, t) {
    g.save();
    g.translate(x, y - s * 0.7 - Math.sin(t * 5) * s * 0.1);
    g.rotate(Math.sin(t * 3) * 0.2);
    g.fillStyle = "#ffd700";
    g.strokeStyle = "#f0a500";
    g.lineWidth = s * 0.06;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5,
        r = i % 2 ? s * 0.22 : s * 0.5;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }

  function draw(t) {
    drawSky(t);
    drawRoad();
    const list = objs
      .filter((o) => o.z > -1.5 && o.z < ZFAR)
      .sort((a, b) => b.z - a.z);
    let playerDrawn = false;
    const drawPlayer = () => {
      drawCarBack(
        sx(player.x, PZ),
        sy(PZ),
        HALF * sc(PZ) * 0.42,
        player.color,
        false,
        player.wob,
      );
      playerDrawn = true;
    };
    for (const o of list) {
      if (!playerDrawn && o.z < PZ) drawPlayer();
      const s = HALF * sc(o.z),
        x = sx(o.x, o.z),
        y = sy(o.z);
      if (o.t === "car") drawCarBack(x, y, s * 0.42, o.color, o.truck, 0);
      else if (o.t === "cone") drawCone(x, y, s * 0.22);
      else if (o.t === "star") drawStar(x, y, s * 0.3, t);
      else if (o.t === "tree") drawTree(x, y, s * 0.9, o.k);
    }
    if (!playerDrawn) drawPlayer();
    if (idle > 3) {
      // hint: pulsing finger on the car
      const px = sx(player.x, PZ),
        py = sy(PZ) - HALF * sc(PZ) * 0.2,
        k = 1 + Math.sin(t * 6) * 0.08;
      g.font = Math.round(H * 0.14 * k) + "px sans-serif";
      g.textAlign = "center";
      g.fillText("👆", px, py + H * 0.12);
    }
  }

  function frame(ts) {
    const t = ts / 1000,
      dt = Math.min(0.05, last ? t - last : 0.016);
    last = t;
    update(dt);
    draw(t);
    requestAnimationFrame(frame);
  }

  addEventListener("resize", resize);
  resize();
  fetch("config.json", { cache: "no-store" })
    .then((r) => r.json())
    .catch(() => ({}))
    .then((c) => {
      cfg = Object.assign({}, DEF, c);
      init();
      requestAnimationFrame(frame);
    });
  window.race = {
    get player() {
      return player;
    },
    get objs() {
      return objs.length;
    },
    get stars() {
      return starCount;
    },
    hold: (on) => {
      touching = on;
    },
  };
})();
