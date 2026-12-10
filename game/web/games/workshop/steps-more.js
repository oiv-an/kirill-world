// Remaining steps: cook (oven/stove/dry/fuel/grow), flip, juice, screw (bolt, nut, flashlight cap), tap, trace, rub.
(() => {
  "use strict";
  const WS = window.WS;
  const S = (WS.steps = WS.steps || {});
  const { el, put, move } = WS;
  const rnd = (a, b) => a + Math.random() * (b - a);

  // ---------- COOK: timed scene, the child can tap to "help" (speeds it up)
  S.cook = (ctx, s) => {
    const L = ctx.layer();
    const mode = s.mode || "oven";
    let glow, food, extra;
    if (mode === "oven") {
      L.innerHTML = `<rect x="150" y="30" width="300" height="270" rx="22" fill="#eceff1" stroke="#90a4ae" stroke-width="6"/>
        <rect x="175" y="55" width="250" height="34" rx="8" fill="#cfd8dc"/>${[215, 265, 335, 385].map((x) => `<circle cx="${x}" cy="72" r="11" fill="#607d8b"/>`).join("")}
        <rect x="178" y="108" width="244" height="170" rx="16" fill="#37474f"/><rect x="230" y="100" width="140" height="10" rx="5" fill="#90a4ae"/>`;
      glow = el(
        "rect",
        {
          x: 192,
          y: 122,
          width: 216,
          height: 142,
          rx: 12,
          fill: "#ff8f00",
          opacity: 0.15,
        },
        L,
      );
      food = put(L, WS.dish(s.dish) || WS.dish("pizza"), 300, 215, 0.95);
      food.setAttribute("opacity", 0.55);
      put(
        L,
        `<rect x="-108" y="-71" width="216" height="142" rx="12" fill="#bbdefb" opacity=".18"/>`,
        300,
        193,
      );
    } else if (mode === "stove") {
      L.innerHTML = `<rect x="80" y="230" width="440" height="70" rx="14" fill="#eceff1" stroke="#90a4ae" stroke-width="5"/><ellipse cx="300" cy="238" rx="120" ry="18" fill="#455a64"/>`;
      glow = el(
        "ellipse",
        { cx: 300, cy: 238, rx: 100, ry: 14, fill: "#ff5722", opacity: 0.2 },
        L,
      );
      food = put(L, WS.dish(s.dish) || WS.dish("omelet"), 300, 190, 1.6);
      food.setAttribute("opacity", 0.6);
    } else if (mode === "car-dry") {
      L.innerHTML = `<rect x="40" y="275" width="520" height="14" rx="7" fill="#90a4ae"/>`;
      food = put(L, WS.carSide(false), 0, 0, 1);
      extra = ctx.layer();
      glow = el("rect", { x: 0, y: 0, width: 0, height: 0 }, L);
    } else if (mode === "fuel") {
      L.innerHTML = `<rect x="430" y="80" width="120" height="200" rx="14" fill="#43a047" stroke="#1b5e20" stroke-width="5"/><rect x="450" y="105" width="80" height="50" rx="8" fill="#e8f5e9"/>
        <path d="M430 170 q-60 10 -80 50" stroke="#263238" stroke-width="8" fill="none"/>`;
      food = put(L, WS.carSide(false), -70, 10, 0.9);
      L.append(food);
      el(
        "rect",
        {
          x: 230,
          y: 40,
          width: 140,
          height: 26,
          rx: 13,
          fill: "#fff",
          stroke: "#1b5e20",
          "stroke-width": 4,
        },
        L,
      );
      glow = el(
        "rect",
        { x: 234, y: 44, width: 0, height: 18, rx: 9, fill: "#66bb6a" },
        L,
      );
    } else {
      L.innerHTML = `<rect x="40" y="270" width="520" height="40" rx="14" fill="#8bc34a"/><circle cx="520" cy="60" r="38" fill="#ffd54f"/>${WS.vessels["flower-pot"].front}`;
      food = ctx.layer(L);
      glow = el("rect", { x: 0, y: 0, width: 0, height: 0 }, L);
    }
    const ms = s.ms || 2000;
    let t = 0,
      boost = 0;
    ctx.on.down = () => {
      boost += 0.12;
      kw.sound[mode === "grow" ? "pop" : mode === "fuel" ? "tick" : "sizzle"]();
    };
    ctx.loop((dt) => {
      t = Math.min(1, t + dt / ms + boost);
      boost = 0;
      if (mode === "oven" || mode === "stove") {
        glow.setAttribute("opacity", 0.15 + 0.35 * Math.abs(Math.sin(t * 9)));
        food.setAttribute("opacity", 0.55 + 0.45 * t);
        if (Math.random() < 0.05) ctx.chirp("sizzle", 300);
      } else if (mode === "car-dry") {
        if (Math.random() < 0.3) {
          const w = put(
            extra,
            `<path d="M0 0 q20 -10 40 0 t40 0" stroke="#90caf9" stroke-width="6" fill="none" stroke-linecap="round"/>`,
            20,
            rnd(120, 230),
          );
          WS.tween(
            600,
            (k) => {
              move(w, 20 + k * 300, w._y);
              w.setAttribute("opacity", 1 - k);
            },
            () => w.remove(),
          );
        }
        if (Math.random() < 0.06)
          WS.sparkle(extra, rnd(150, 470), rnd(120, 220));
      } else if (mode === "fuel") {
        glow.setAttribute("width", 132 * t);
        ctx.chirp("tick", 260);
      } else {
        const h = 150 * t;
        food.innerHTML = `<path d="M300 150 V${150 - h}" stroke="#43a047" stroke-width="8"/><path d="M300 ${150 - h * 0.5} q-40 -16 -46 6 q24 12 46 -6z M300 ${150 - h * 0.6} q40 -16 46 6 q-24 12 -46 -6z" fill="#66bb6a"/>
          ${t > 0.5 ? `<g transform="translate(300 ${150 - h}) scale(${(t - 0.5) * 2})">${[...Array(12)].map((_, i) => `<ellipse cx="0" cy="-34" rx="9" ry="20" fill="#ffca28" transform="rotate(${i * 30})"/>`).join("")}<circle r="22" fill="#6d4c41"/></g>` : ""}`;
      }
      ctx.progress(t);
    });
    ctx.demo(() => [[300, 190]]);
  };

  // ---------- FLIP: tap the pan, the pancake flies and lands on the plate stack
  S.flip = (ctx, s) => {
    const L = ctx.layer();
    L.innerHTML = `<rect x="40" y="250" width="300" height="60" rx="14" fill="#eceff1" stroke="#90a4ae" stroke-width="5"/><ellipse cx="190" cy="258" rx="110" ry="16" fill="#455a64"/>
      <ellipse cx="460" cy="275" rx="100" ry="22" fill="#fff" stroke="#b0bec5" stroke-width="5"/>`;
    const pan = put(
      L,
      `<rect x="110" y="-8" width="110" height="16" rx="8" fill="#263238"/><ellipse rx="115" ry="28" fill="#37474f"/><ellipse rx="100" ry="22" fill="#546e7a"/>`,
      190,
      225,
    );
    const stack = ctx.layer();
    const n = s.count || 3;
    let made = 0,
      busy = false;
    const cake = `<ellipse rx="80" ry="18" fill="#e9a94f" stroke="#b9792a" stroke-width="3"/><ellipse cx="-20" cy="-4" rx="18" ry="5" fill="#f4c57a"/>`;
    let cur = put(pan, cake, 0, -6, 1);
    cur.setAttribute("opacity", 0.75);
    ctx.on.down = () => {
      if (busy || ctx.done) return;
      busy = true;
      kw.sound.pop();
      kw.buzz(20);
      WS.tween(160, (t) =>
        move(
          pan,
          190,
          225 - Math.sin(t * Math.PI) * 18,
          1,
          -Math.sin(t * Math.PI) * 10,
        ),
      );
      const fly = put(L, cake, 190, 219);
      cur.remove();
      const ty = 262 - made * 14;
      WS.tween(
        700,
        (t) =>
          move(
            fly,
            190 + 270 * t,
            219 + (ty - 219) * t - Math.sin(t * Math.PI) * 170,
            1.1 - t * 0.2,
            t * 360,
          ),
        () => {
          fly.remove();
          put(stack, cake, 460, ty, 0.9);
          kw.sound.snap();
          made++;
          ctx.progress(made / n);
          if (made < n) {
            cur = put(pan, cake, 0, -6, 1);
            cur.setAttribute("opacity", 0.75);
          }
          busy = false;
        },
      );
    };
    ctx.demo(() => [[190, 220]]);
  };

  // ---------- JUICE: twist the orange half on the juicer dome, the glass fills
  S.juice = (ctx) => {
    const L = ctx.layer();
    L.innerHTML = `<ellipse cx="220" cy="240" rx="150" ry="36" fill="#e3f2fd" stroke="#90caf9" stroke-width="5"/><path d="M80 225 Q220 300 360 225 L350 205 Q220 270 90 205z" fill="#bbdefb"/>
      <path d="M160 205 Q220 120 280 205z" fill="#e3f2fd" stroke="#90caf9" stroke-width="5"/><path d="M180 200 L220 140 M200 205 L220 140 M240 205 L220 140 M260 200 L220 140" stroke="#90caf9" stroke-width="3"/>
      <path d="M410 120 H520 L508 290 H422z" fill="#fff" stroke="#90a4ae" stroke-width="5"/>`;
    const juice = el("path", {}, L);
    const half = put(L, WS.sliced("orange"), 220, 150, 1.4);
    const level = (t) => {
      const y = 286 - 155 * t;
      juice.setAttribute(
        "d",
        `M${425 + (1 - (y - 120) / 170) * 0} ${y} H${505} L${508 - 0} 286 H422z`,
      );
      juice.setAttribute("fill", "#ffa726");
    };
    level(0);
    let rot = 0;
    ctx.spin(220, 160, 70, 50, (d) => {
      rot += d * 57;
      move(half, 220, 152 + Math.sin(rot / 30) * 3, 1.4, rot);
      ctx.chirp("splash", 200);
      if (Math.random() < 0.3) {
        const drop = put(
          L,
          `<path d="M0 -8 Q6 2 0 8 Q-6 2 0 -8z" fill="#ffa726"/>`,
          rnd(120, 320),
          225,
        );
        WS.tween(
          400,
          (t) =>
            move(
              drop,
              drop._x + (465 - drop._x) * t,
              225 - Math.sin(t * Math.PI) * 80,
            ),
          () => drop.remove(),
        );
      }
      const v = Math.min(1, ctx.value + Math.abs(d) / (Math.PI * 2 * 2.5));
      level(v);
      ctx.progress(v);
    });
  };

  // ---------- SCREW: twist a real bolt / wheel nut / flashlight CAP by circling the finger
  S.screw = (ctx, s) => {
    const L = ctx.layer();
    const scene = s.scene || "house-bolt";
    let cx = 300,
      cy = 165,
      R = 90,
      spinner,
      slide = null;
    if (scene === "flashlight-cap") {
      // Flashlight body lying horizontally; the cap sits loose on the right and screws on.
      L.innerHTML = `<rect x="60" y="120" width="300" height="90" rx="20" fill="#455a64" stroke="#263238" stroke-width="5"/>
        <rect x="90" y="135" width="40" height="60" rx="8" fill="#ffca28" stroke="#263238" stroke-width="4"/><rect x="100" y="150" width="20" height="30" rx="4" fill="#e53935"/>
        <g stroke="#90a4ae" stroke-width="5">${[0, 1, 2, 3].map((i) => `<path d="M${352 + i * 9} 125 v80"/>`).join("")}</g>`;
      const cap = ctx.layer();
      cap.innerHTML = `<path d="M0 -58 L120 -90 V90 L0 58z" fill="#607d8b" stroke="#263238" stroke-width="5" stroke-linejoin="round"/>
        <ellipse cx="120" cy="0" rx="22" ry="90" fill="#fff59d" stroke="#263238" stroke-width="5"/><ellipse cx="120" cy="0" rx="12" ry="55" fill="#fffde7"/>
        <g class="grip" stroke="#37474f" stroke-width="6">${[0, 1, 2, 3, 4].map((i) => `<path d="M${14 + i * 18} ${-62 - i * 5} V${62 + i * 5}"/>`).join("")}</g>`;
      slide = { g: cap, from: 470, to: 385 };
      move(cap, slide.from, 165);
      spinner = put(
        L,
        `<circle r="26" fill="#fff" stroke="#90a4ae" stroke-width="4"/><path d="M-12 -4 a14 14 0 1 1 6 14" stroke="#1e88e5" stroke-width="5" fill="none"/><path d="M-6 10 l-8 0 l2 -9" fill="#1e88e5"/>`,
        480,
        70,
      );
      cx = 470;
      cy = 165;
      R = 95;
    } else if (scene === "wheel-nut") {
      L.innerHTML = `<rect x="40" y="275" width="520" height="14" rx="7" fill="#90a4ae"/>`;
      put(L, WS.carSide(false), -95, -60, 1);
      put(
        L,
        `<circle r="110" fill="#263238"/><circle r="66" fill="#b0bec5" stroke="#78909c" stroke-width="5"/>`,
        300,
        170,
      );
      spinner = put(
        L,
        `<polygon points="0,-24 21,-12 21,12 0,24 -21,12 -21,-12" fill="#90a4ae" stroke="#455a64" stroke-width="4"/><circle r="8" fill="#455a64"/>`,
        300,
        170,
      );
      put(
        L,
        `<rect x="-12" y="0" width="24" height="150" rx="10" fill="#78909c" stroke="#455a64" stroke-width="3"/><path d="M-30 -10 a30 30 0 1 1 60 0 l-12 4 a18 18 0 1 0 -36 0z" fill="#90a4ae" stroke="#455a64" stroke-width="3"/>`,
        300,
        170,
        0.9,
      ).classList.add("wrench");
      cy = 170;
    } else {
      // Bolt into a wooden plank (house light or bookshelf bracket).
      L.innerHTML =
        scene === "shelf-bolt"
          ? `<rect x="80" y="30" width="440" height="270" rx="12" fill="#d9825b"/><g transform="translate(300 235) scale(3.6 1.2)">${WS.item("board")}</g><path d="M260 250 v40 h22z M340 250 v40 h-22z" fill="#6d4c41"/><g transform="translate(300 175) scale(.9)">${WS.item("book")}</g>`
          : `<rect x="100" y="40" width="400" height="260" rx="20" fill="#ffe0b2" stroke="#a1887f" stroke-width="6"/><g transform="translate(300 85) scale(.7)">${WS.item("star")}</g>`;
      cy = scene === "shelf-bolt" ? 235 : 190;
      put(L, `<circle r="34" fill="#8d5a2b" opacity=".35"/>`, 300, cy);
      spinner = put(
        L,
        `<circle r="26" fill="#b0bec5" stroke="#607d8b" stroke-width="4"/><path d="M-16 0 H16 M0 -16 V16" stroke="#455a64" stroke-width="6" stroke-linecap="round"/>`,
        300,
        cy - 40,
      );
      put(
        L,
        `<rect x="-8" y="-150" width="16" height="110" rx="6" fill="#e53935"/><rect x="-4" y="-44" width="8" height="34" fill="#90a4ae"/>`,
        300,
        cy - 40,
      ).classList.add("driver");
      slide = { g: spinner, from: cy - 40, to: cy, y: true };
    }
    const wrench = L.querySelector(".wrench, .driver");
    let turns = 0;
    const need = Math.PI * 2 * 2.5;
    ctx.spin(cx, cy, R, R * 0.9, (d) => {
      turns += Math.abs(d);
      const t = Math.min(1, turns / need);
      const deg = (turns * 180) / Math.PI;
      if (scene === "flashlight-cap") {
        const x = slide.from + (slide.to - slide.from) * t;
        move(slide.g, x, 165);
        slide.g
          .querySelector(".grip")
          .setAttribute("transform", `translate(0 ${(deg % 18) - 9})`);
        move(spinner, 480, 70, 1, deg);
      } else if (scene === "wheel-nut") {
        move(spinner, 300, 170, 1, deg);
        move(wrench, 300, 170, 0.9, deg);
      } else {
        const y = slide.from + (slide.to - slide.from) * t;
        move(spinner, 300, y, 1, deg);
        move(wrench, 300, y, 1, 0);
      }
      ctx.chirp("ratchet", 120);
      if (t >= 1) {
        kw.sound.ding();
        WS.sparkle(ctx.svg, cx, cy - 40);
      }
      ctx.progress(t);
    });
  };

  // ---------- TAP: hammer tiles, press the flashlight button, honk, shake a tree
  S.tap = (ctx, s) => {
    const L = ctx.layer(),
      fx = ctx.layer();
    const scene = s.scene || "tiles";
    const n = s.count || 3;
    let count = 0,
      target = [300, 170],
      tool,
      light,
      fruits = [];
    if (scene === "tiles") {
      L.innerHTML = WS.vessels["sand-path"].back;
      for (const [x, y, sc] of WS.vessels["sand-path"].slots)
        put(L, WS.item("tile"), x, y - 6, sc);
      tool = put(
        L,
        `<rect x="-8" y="0" width="16" height="100" rx="6" fill="#8d5a2b"/><rect x="-40" y="-22" width="80" height="34" rx="10" fill="#607d8b"/>`,
        190,
        120,
        1,
        -20,
      );
      target = [190, 195];
    } else if (scene === "flashlight") {
      L.innerHTML = `<rect x="80" y="130" width="300" height="80" rx="18" fill="#455a64" stroke="#263238" stroke-width="5"/><path d="M380 120 L450 95 V245 L380 220z" fill="#607d8b" stroke="#263238" stroke-width="5"/><ellipse cx="450" cy="170" rx="14" ry="75" fill="#fff59d" stroke="#263238" stroke-width="4"/>`;
      light = el(
        "path",
        { d: "M455 100 L600 30 V310 L455 240z", fill: "#fff59d", opacity: 0 },
        L,
      );
      tool = put(
        L,
        `<rect x="-26" y="-16" width="52" height="32" rx="10" fill="#e53935" stroke="#b71c1c" stroke-width="4"/>`,
        230,
        128,
      );
      target = [230, 128];
    } else if (scene === "car-ready") {
      L.innerHTML = `<rect x="40" y="275" width="520" height="14" rx="7" fill="#90a4ae"/>`;
      tool = put(L, WS.carSide(false), 0, 0);
      target = [300, 170];
    } else {
      L.innerHTML = WS.vessels["fruit-tree"].back;
      tool = L;
      fruits = [
        [250, 90],
        [340, 80],
        [210, 150],
        [380, 150],
        [300, 130],
      ].map(([x, y], i) => put(L, WS.item(i % 2 ? "pear" : "apple"), x, y, 0));
      target = [300, 120];
    }
    ctx.on.down = ([x, y]) => {
      if (Math.hypot(x - target[0], y - target[1]) > 160) return;
      count++;
      kw.sound[s.sound || "tap"]();
      kw.buzz(20);
      if (scene === "tiles") {
        const tx = [190, 300, 410][Math.min(2, count - 1)];
        WS.tween(200, (t) =>
          move(
            tool,
            tx,
            120 + Math.sin(t * Math.PI) * 50,
            1,
            -20 + Math.sin(t * Math.PI) * 30,
          ),
        );
        target = [[190, 300, 410][Math.min(2, count)], 195];
        WS.sparkle(fx, tx, 195);
      } else if (scene === "flashlight") {
        WS.tween(150, (t) => move(tool, 230, 128 + Math.sin(t * Math.PI) * 6));
        light.setAttribute("opacity", 0.75);
      } else if (scene === "car-ready") {
        WS.tween(300, (t) =>
          move(
            tool,
            Math.sin(t * Math.PI * 4) * 6,
            -Math.abs(Math.sin(t * Math.PI * 2)) * 10,
          ),
        );
        const note = put(
          fx,
          `<text font-size="44" text-anchor="middle">🎵</text>`,
          rnd(430, 520),
          110,
        );
        WS.tween(
          700,
          (t) => {
            move(note, note._x + t * 30, 110 - t * 60);
            note.setAttribute("opacity", 1 - t);
          },
          () => note.remove(),
        );
      } else {
        WS.tween(300, (t) =>
          L.setAttribute(
            "transform",
            `rotate(${Math.sin(t * Math.PI * 4) * 2} 300 300)`,
          ),
        );
        fruits.forEach((f, i) => {
          const sc = Math.min(0.6, (count / n) * 0.6);
          WS.tween(300, (t) => move(f, f._x, f._y, f._s + (sc - f._s) * t));
        });
      }
      ctx.progress(count / n);
    };
    ctx.demo(() => [target]);
  };

  // ---------- TRACE: follow the dotted path (rainbow arcs in the painting story)
  S.trace = (ctx, s) => {
    const L = ctx.layer();
    const route = s.path;
    L.innerHTML = s.rainbow
      ? `<rect x="28" y="30" width="544" height="260" rx="28" fill="#e3f2fd"/><rect x="28" y="230" width="544" height="60" rx="20" fill="#a5d6a7"/>`
      : `<rect x="28" y="30" width="544" height="260" rx="28" fill="#fffbf2" stroke="#c99e68" stroke-width="5"/>`;
    const line = route.map((p) => p.join(",")).join(" ");
    el(
      "polyline",
      {
        points: line,
        fill: "none",
        stroke: "#cfc6bc",
        "stroke-width": 22,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      },
      L,
    );
    el(
      "polyline",
      {
        points: line,
        fill: "none",
        stroke: "#fff",
        "stroke-dasharray": "6 10",
        "stroke-width": 5,
      },
      L,
    );
    const pts = [route[0]];
    for (let i = 1; i < route.length; i++) {
      const [x, y] = route[i - 1],
        [u, v] = route[i],
        n = Math.ceil(Math.hypot(u - x, v - y) / 14);
      for (let j = 1; j <= n; j++)
        pts.push([x + ((u - x) * j) / n, y + ((v - y) * j) / n]);
    }
    const colors = [
      "#e53935",
      "#fb8c00",
      "#fdd835",
      "#43a047",
      "#1e88e5",
      "#8e24aa",
    ];
    const paint = ctx.layer();
    put(
      L,
      `<text font-size="52" text-anchor="middle" dominant-baseline="central">${s.object}</text>`,
      route.at(-1)[0],
      route.at(-1)[1] - 42,
    );
    const tool = put(
      ctx.layer(),
      `<text font-size="54" text-anchor="middle" dominant-baseline="central">${s.tool}</text>`,
      ...pts[0],
    );
    let next = 0;
    ctx.on.down = ctx.on.move = ([x, y]) => {
      while (
        next < pts.length &&
        Math.hypot(x - pts[next][0], y - pts[next][1]) < 34
      ) {
        const [u, v] = pts[next];
        if (next > 0) {
          const [pu, pv] = pts[next - 1];
          if (s.rainbow)
            colors.forEach((c, i) =>
              el(
                "line",
                {
                  x1: pu,
                  y1: pv + (i - 2.5) * 9,
                  x2: u,
                  y2: v + (i - 2.5) * 9,
                  stroke: c,
                  "stroke-width": 10,
                  "stroke-linecap": "round",
                },
                paint,
              ),
            );
          else
            el(
              "line",
              {
                x1: pu,
                y1: pv,
                x2: u,
                y2: v,
                stroke: s.color || "#e6ad48",
                "stroke-width": 16,
                "stroke-linecap": "round",
              },
              paint,
            );
        }
        move(tool, u, v);
        next++;
        ctx.chirp("buzzTool");
      }
      ctx.progress(next / pts.length);
    };
    ctx.demo(() => pts.slice(next).filter((_, i) => i % 3 === 0));
  };

  // ---------- RUB: clear clouds off the rainbow / foam and mud off the car
  S.rub = (ctx, s) => {
    const L = ctx.layer(),
      cover = ctx.layer();
    const spots = [];
    if (s.scene === "car-wash") {
      L.innerHTML = `<rect x="40" y="275" width="520" height="14" rx="7" fill="#90a4ae"/>`;
      put(L, WS.carSide(false), 0, 0);
      for (let i = 0; i < 12; i++) {
        const x = 140 + (i % 6) * 62 + rnd(-10, 10),
          y = 150 + Math.floor(i / 6) * 55 + rnd(-10, 10);
        spots.push({
          x,
          y,
          g: put(
            cover,
            i % 3
              ? `<circle r="22" fill="#fff" stroke="#b3e5fc" stroke-width="3"/><circle cx="16" cy="-10" r="13" fill="#fff" stroke="#b3e5fc" stroke-width="3"/>`
              : `<ellipse rx="26" ry="16" fill="#8d6e63" opacity=".8"/>`,
            x,
            y,
          ),
        });
      }
    } else {
      L.innerHTML = `<rect x="28" y="30" width="544" height="260" rx="28" fill="#81d4fa"/><circle cx="500" cy="80" r="36" fill="#ffd54f"/>
        ${["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5", "#8e24aa"].map((c, i) => `<path d="M${90 + i * 16} 260 A${210 - i * 16} ${190 - i * 16} 0 0 1 ${510 - i * 16} 260" fill="none" stroke="${c}" stroke-width="16"/>`).join("")}`;
      for (let i = 0; i < 8; i++) {
        const x = 130 + (i % 4) * 110,
          y = 110 + Math.floor(i / 4) * 80;
        spots.push({
          x,
          y,
          g: put(
            cover,
            `<g fill="#fff"><circle r="34"/><circle cx="-34" cy="10" r="24"/><circle cx="34" cy="10" r="26"/></g>`,
            x,
            y,
          ),
        });
      }
    }
    ctx.on.down = ctx.on.move = ([x, y]) => {
      for (const p of spots)
        if (!p.done && Math.hypot(x - p.x, y - p.y) < 50) {
          p.done = true;
          ctx.chirp("splash", 110);
          WS.tween(
            300,
            (t) => {
              move(p.g, p.x + t * 40, p.y - t * 20, 1 - t * 0.6);
              p.g.setAttribute("opacity", 1 - t);
            },
            () => p.g.remove(),
          );
        }
      ctx.progress(spots.filter((p) => p.done).length / spots.length);
    };
    ctx.demo(() =>
      spots
        .filter((p) => !p.done)
        .slice(0, 4)
        .map((p) => [p.x, p.y]),
    );
  };
})();
