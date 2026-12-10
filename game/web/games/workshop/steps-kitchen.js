// Kitchen hands-on steps: wash, slice, drop (into a real vessel), stir (inside the vessel).
(() => {
  "use strict";
  const WS = window.WS;
  const S = (WS.steps = WS.steps || {});
  const { el, put, move } = WS;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rowX = (n) =>
    n === 1
      ? [300]
      : n === 2
        ? [215, 385]
        : n === 3
          ? [150, 300, 450]
          : [120, 240, 360, 480];
  const sparkle = (parent, x, y) => {
    const g = put(
      parent,
      `<path d="M0 -22 L5 -5 L22 0 L5 5 L0 22 L-5 5 L-22 0 L-5 -5z" fill="#fff59d" stroke="#fbc02d" stroke-width="2"/>`,
      x,
      y,
      0.2,
    );
    WS.tween(
      600,
      (t) => {
        move(g, x, y, 0.2 + t * 1.3, t * 90);
        g.setAttribute("opacity", 1 - t * t);
      },
      () => g.remove(),
    );
  };
  WS.sparkle = sparkle;
  const LIQUID = { milk: "#fbfbf7", flour: "#f3ede0", egg: "#ffd54f" };

  // ---------- WASH: sink + running tap, rub the dirt and soap off each item
  S.wash = (ctx, s) => {
    const { svg } = ctx;
    const scene = ctx.layer();
    scene.innerHTML = `<rect x="40" y="110" width="520" height="200" rx="26" fill="#cfd8dc" stroke="#90a4ae" stroke-width="6"/>
      <rect x="62" y="128" width="476" height="164" rx="18" fill="#eef3f6"/>
      <ellipse cx="300" cy="280" rx="22" ry="7" fill="#90a4ae"/>
      <path d="M270 20 H330 V40 H316 V70 H284 V40 H270z" fill="#b0bec5" stroke="#78909c" stroke-width="4"/>
      <rect x="292" y="66" width="16" height="16" rx="3" fill="#90a4ae"/>`;
    const stream = el(
      "rect",
      {
        x: 293,
        y: 82,
        width: 14,
        height: 200,
        rx: 7,
        fill: "#81d4fa",
        opacity: 0.75,
        "stroke-dasharray": "14 10",
      },
      svg,
    );
    const items = ctx.layer();
    const spots = [];
    const xs = rowX(s.items.length);
    s.items.forEach((id, i) => {
      const x = xs[i],
        y = 205;
      put(items, WS.item(id), x, y, 1.15, i % 2 ? 8 : -8);
      const dirt = ctx.layer(items);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + rnd(0, 1),
          r = rnd(10, 30);
        const sx = x + Math.cos(a) * r,
          sy = y + Math.sin(a) * r * 0.8;
        const g = put(
          dirt,
          k % 2
            ? `<circle r="13" fill="#8d6e63" opacity=".75"/><circle cx="7" cy="-5" r="6" fill="#8d6e63" opacity=".75"/>`
            : `<circle r="12" fill="#fff" stroke="#b3e5fc" stroke-width="3" opacity=".9"/><circle cx="12" cy="8" r="7" fill="#fff" stroke="#b3e5fc" stroke-width="2"/>`,
          sx,
          sy,
        );
        spots.push({ x: sx, y: sy, g, item: i, done: false });
      }
    });
    let off = 0;
    ctx.loop((dt) => {
      off = (off + dt * 0.25) % 24;
      stream.setAttribute("stroke-dashoffset", -off);
    });
    const left = (i) => spots.some((p) => p.item === i && !p.done);
    const rub = ([x, y]) => {
      for (const p of spots)
        if (!p.done && Math.hypot(x - p.x, y - p.y) < 40) {
          p.done = true;
          ctx.chirp("splash", 120);
          WS.tween(
            260,
            (t) => {
              move(p.g, p.x + t * 10, p.y - t * 20, 1 - t);
            },
            () => p.g.remove(),
          );
          if (!left(p.item)) {
            sparkle(svg, xs[p.item], 165);
            kw.sound.ding();
            WS.sayItem(s.items[p.item]);
          }
        }
      ctx.progress(spots.filter((p) => p.done).length / spots.length);
    };
    ctx.on.down = ctx.on.move = rub;
    ctx.demo(() => {
      const p = spots.filter((q) => !q.done).slice(0, 4);
      return p.length ? p.map((q) => [q.x, q.y]) : [];
    });
  };

  // ---------- SLICE: wooden board + knife; each tap cuts one more slice
  S.slice = (ctx, s) => {
    const { svg } = ctx;
    const defs = el("defs", {}, svg);
    const board = ctx.layer();
    board.innerHTML = `<rect x="60" y="112" width="480" height="196" rx="30" fill="#b9814a" stroke="#8d5a2b" stroke-width="6"/>
      <rect x="76" y="124" width="448" height="170" rx="24" fill="#d9a46a"/>
      <circle cx="508" cy="140" r="9" fill="#8d5a2b"/>
      <path d="M100 160 q120 -10 260 4 M110 250 q160 12 330 -6" stroke="#c48a4f" stroke-width="4" fill="none"/>`;
    const done = ctx.layer(),
      work = ctx.layer(),
      knifeL = ctx.layer();
    const knife = put(
      knifeL,
      `<rect x="-9" y="-112" width="18" height="44" rx="6" fill="#5d4037"/><path d="M-9 -70 H9 V20 Q0 34 -9 20z" fill="#eceff1" stroke="#90a4ae" stroke-width="3"/>`,
      420,
      120,
    );
    let idx = -1,
      cur = null,
      busy = false;
    const total = s.items.reduce((n, id) => n + (id === "orange" ? 1 : 4), 0);
    let made = 0;
    const next = () => {
      idx++;
      if (idx >= s.items.length) return;
      const id = s.items[idx],
        n = id === "orange" ? 1 : 4;
      const cid = "cut" + Math.random().toString(36).slice(2);
      const clip = el("clipPath", { id: cid }, defs);
      const rect = el(
        "rect",
        { x: -60, y: -60, width: 120, height: 120 },
        clip,
      );
      const g = put(work, "", 230, 210, 1.55);
      const inner = el("g", { "clip-path": `url(#${cid})` }, g);
      inner.innerHTML = WS.item(id);
      const pile = ctx.layer(work);
      cur = { id, n, k: 0, g, rect, pile };
      WS.sayItem(id);
    };
    const cut = () => {
      if (busy || !cur || ctx.done) return;
      busy = true;
      const c = cur;
      const cutX = 45 - (c.k + 1) * (90 / (c.n + 1));
      const sx = 230 + cutX * 1.55;
      move(knife, sx, 120);
      WS.tween(
        110,
        (t) => move(knife, sx, 120 + t * 95),
        () => {
          kw.sound.chop();
          kw.buzz(15);
          c.rect.setAttribute("width", cutX + 60);
          const add = (k) => {
            const px = 390 + (k % 3) * 52,
              py = 170 + Math.floor(k / 3) * 62;
            const p = put(c.pile, WS.sliced(c.id), sx, 210, 0.6);
            WS.tween(260, (t) =>
              move(
                p,
                sx + (px - sx) * t,
                210 + (py - 210) * t - Math.sin(t * Math.PI) * 30,
                0.6 + t * 0.6,
                t * 25,
              ),
            );
          };
          add(c.k);
          c.k++;
          made++;
          if (c.k >= c.n) {
            add(c.k);
            WS.tween(200, (t) => c.g.setAttribute("opacity", 1 - t));
          }
          WS.tween(
            140,
            (t) => move(knife, sx, 215 - t * 95),
            () => {
              busy = false;
              if (c.k >= c.n) {
                const i = idx;
                setTimeout(() => {
                  if (ctx.done && made < total) return;
                  WS.tween(380, (t) =>
                    move(c.pile, -t * (330 - i * 75), -t * 130, 1 - t * 0.55),
                  );
                  sparkle(svg, 440, 200);
                  if (made < total) next();
                }, 250);
              }
              ctx.progress(made / total);
            },
          );
        },
      );
    };
    next();
    ctx.on.down = cut;
    ctx.demo(() => [[230, 205]]);
  };

  // ---------- DROP: drag items from the side tray into a real container
  S.drop = (ctx, s) => {
    const { svg } = ctx;
    const v = WS.vessels[s.vessel] || WS.vessels["salad-bowl"];
    const back = ctx.layer(),
      contents = ctx.layer(),
      front = ctx.layer(),
      tray = ctx.layer();
    back.innerHTML = v.back;
    if (v.front) front.innerHTML = v.front;
    const area = v.area || [300, 170, 100, 60];
    const pool = WS.pourVessel(s.vessel)
      ? el(
          "ellipse",
          { cx: area[0], cy: area[1], rx: 0, ry: 0, fill: "#fff" },
          contents,
        )
      : null;
    const spots = [
      [78, 95],
      [522, 95],
      [78, 235],
      [522, 235],
    ];
    const pending = [];
    let slot = 0,
      count = 0;
    s.items.forEach((id, i) => {
      const [x, y] = spots[i % 4];
      const g = put(
        tray,
        `<rect x="-50" y="-50" width="100" height="100" rx="22" fill="#fff" stroke="#e3e9ef" stroke-width="4"/>` +
          (s.sliced
            ? WS.pieces([id], 0, 0, 22, 22, 4, 0.9)
            : `<g transform="scale(.8)">${WS.item(id)}</g>`),
        x,
        y,
      );
      pending.push({ id, g, home: [x, y] });
    });
    let held = null;
    const placeInside = (p, [x, y]) => {
      const id = p.id;
      if (v.fixed && v.fixed[id]) {
        const [fx, fy, fs, fr] = v.fixed[id];
        const g = put(contents, WS.item(id), x, y, 0.8);
        WS.tween(320, (t) =>
          move(
            g,
            x + (fx - x) * t,
            y + (fy - y) * t,
            0.8 + (fs - 0.8) * t,
            fr * t,
          ),
        );
        if (id === "water") {
          for (let k = 0; k < 8; k++)
            setTimeout(
              () => {
                const d = put(
                  contents,
                  `<path d="M0 -8 Q6 2 0 8 Q-6 2 0 -8z" fill="#4fc3f7"/>`,
                  fx - 55 + rnd(-10, 10),
                  fy + 30,
                );
                WS.tween(
                  500,
                  (t) => move(d, d._x - t * 20, fy + 30 + t * 120, 1),
                  () => d.remove(),
                );
              },
              300 + k * 90,
            );
        }
        return;
      }
      if (v.slots) {
        const [fx, fy, fs] = v.slots[slot++ % v.slots.length];
        const g = put(contents, WS.item(id), x, y, 0.8);
        WS.tween(300, (t) =>
          move(g, x + (fx - x) * t, y + (fy - y) * t, 0.8 + (fs - 0.8) * t, 0),
        );
        return;
      }
      if (pool && LIQUID[id]) {
        const k = ++count;
        pool.setAttribute(
          "fill",
          k === 1 ? LIQUID[id] : id === "egg" ? "#fff1b8" : "#f6efe0",
        );
        WS.tween(450, (t) => {
          pool.setAttribute(
            "rx",
            area[2] * Math.min(1, (k - 1 + t) / 2 + 0.35),
          );
          pool.setAttribute(
            "ry",
            area[3] * Math.min(1, (k - 1 + t) / 2 + 0.35),
          );
        });
        if (id === "egg")
          put(
            contents,
            `<circle r="13" fill="#ffb300"/>`,
            area[0] + rnd(-30, 30),
            area[1] + rnd(-6, 6),
          );
        if (id === "flour")
          put(
            contents,
            `<ellipse rx="40" ry="14" fill="#fff" opacity=".85"/>`,
            area[0] + rnd(-40, 40),
            area[1] - 4,
          );
        return;
      }
      const n = s.sliced || WS.pourVessel(s.vessel) ? 6 : 1;
      for (let i = 0; i < n; i++) {
        const a = rnd(0, Math.PI * 2),
          r = Math.sqrt(rnd(0.05, 1));
        const tx = area[0] + Math.cos(a) * area[2] * r,
          ty = area[1] + Math.sin(a) * area[3] * r;
        const g = put(contents, n > 1 ? WS.sliced(id) : WS.item(id), x, y, 0.5);
        const fs = n > 1 ? 1 : id === "berry" ? 0.55 : 0.6;
        WS.tween(300 + i * 40, (t) =>
          move(
            g,
            x + (tx - x) * t,
            y + (ty - y) * t - Math.sin(t * Math.PI) * 40,
            0.5 + (fs - 0.5) * t,
            rnd(-1, 1) * 40 * t,
          ),
        );
      }
    };
    ctx.on.down = ([x, y]) => {
      const p = pending.find(
        (q) => Math.hypot(q.home[0] - x, q.home[1] - y) < 60,
      );
      if (!p) return;
      held = p;
      tray.append(p.g);
      move(p.g, x, y, 1.12);
      kw.sound.pick();
      WS.sayItem(p.id);
    };
    ctx.on.move = ([x, y]) => held && move(held.g, x, y, 1.12);
    ctx.on.up = ([x, y]) => {
      const p = held;
      held = null;
      if (!p) return;
      if (x > 140 && x < 460 && y > 20 && y < 310) {
        pending.splice(pending.indexOf(p), 1);
        p.g.remove();
        placeInside(p, [x, y]);
        kw.sound.pop();
        ctx.progress(1 - pending.length / s.items.length);
      } else {
        WS.tween(220, (t) =>
          move(
            p.g,
            x + (p.home[0] - x) * t,
            y + (p.home[1] - y) * t,
            1.12 - t * 0.12,
          ),
        );
        kw.sound.back();
      }
    };
    ctx.demo(() => (pending[0] ? [pending[0].home, [area[0], area[1]]] : []));
  };

  // ---------- STIR: the spoon/whisk/ladle moves INSIDE the bowl and the contents swirl
  S.stir = (ctx, s) => {
    const v = WS.vessels[s.vessel] || WS.vessels["salad-bowl"];
    const back = ctx.layer(),
      contents = ctx.layer(),
      toolL = ctx.layer(),
      front = ctx.layer(),
      steamL = ctx.layer();
    back.innerHTML = v.back;
    if (v.front) front.innerHTML = v.front;
    const [cx, cy, ax, ay] = v.area;
    const kind =
      s.vessel === "salad-bowl"
        ? "salad"
        : s.vessel === "soup-pot"
          ? "soup"
          : "batter";
    const target =
      kind === "batter"
        ? s.vessel === "egg-bowl"
          ? [255, 202, 40]
          : [243, 208, 138]
        : null;
    let pool = null;
    const blobs = [],
      bits = [];
    if (kind !== "salad") {
      pool = el(
        "ellipse",
        {
          cx,
          cy,
          rx: ax * 1.05,
          ry: ay * 1.1,
          fill: kind === "soup" ? "#f2b04a" : "#f6efe0",
        },
        contents,
      );
    }
    if (kind === "batter")
      s.contents.forEach((id, i) => {
        for (let k = 0; k < 3; k++)
          blobs.push({
            a: rnd(0, 6.28),
            r: rnd(0.2, 0.8),
            spin: rnd(0.8, 1.2),
            g: put(
              contents,
              id === "egg"
                ? `<circle r="12" fill="#ffb300"/>`
                : id === "tomato"
                  ? WS.sliced("tomato")
                  : `<ellipse rx="22" ry="9" fill="${id === "milk" ? "#fff" : "#fafafa"}" stroke="#e8e0d0" stroke-width="2"/>`,
              cx,
              cy,
              id === "tomato" ? 0.7 : 1,
            ),
          });
      });
    else
      s.contents.forEach((id) => {
        for (let k = 0; k < (kind === "salad" ? 7 : 5); k++)
          bits.push({
            a: rnd(0, 6.28),
            r: Math.sqrt(rnd(0.05, 1)),
            spin: rnd(0.7, 1.3),
            rot: rnd(0, 360),
            g: put(
              contents,
              WS.sliced(id),
              cx,
              cy,
              kind === "salad" ? 1.1 : 0.9,
            ),
          });
      });
    const toolArt =
      kind === "salad"
        ? `<path d="M0 0 L44 -170" stroke="#a0693a" stroke-width="12" stroke-linecap="round"/><ellipse rx="20" ry="13" fill="#c48a4f" stroke="#8d5a2b" stroke-width="3"/>`
        : kind === "soup"
          ? `<path d="M0 -10 L30 -175" stroke="#78909c" stroke-width="10" stroke-linecap="round"/><ellipse rx="24" ry="14" fill="#b0bec5" stroke="#607d8b" stroke-width="3"/>`
          : `<path d="M8 -40 L40 -175" stroke="#78909c" stroke-width="9" stroke-linecap="round"/><g fill="none" stroke="#b0bec5" stroke-width="4"><path d="M8 -40 C-22 -20 -18 18 0 22 C18 18 26 -20 8 -40z"/><path d="M8 -40 C-8 -20 -6 16 0 22 C6 16 16 -20 8 -40z"/></g>`;
    const tool = put(toolL, toolArt, cx + ax * 0.6, cy);
    const steamTimer =
      kind === "soup"
        ? setInterval(() => {
            if (ctx.done) return clearInterval(steamTimer);
            const st = put(
              steamL,
              `<path d="M0 0 q-10 -15 0 -30 t0 -30" stroke="#fff" stroke-width="6" fill="none" stroke-linecap="round" opacity=".7"/>`,
              cx + rnd(-80, 80),
              cy - 20,
            );
            WS.tween(
              1400,
              (t) => {
                move(st, st._x, cy - 20 - t * 60);
                st.setAttribute("opacity", 1 - t);
              },
              () => st.remove(),
            );
          }, 450)
        : 0;
    let turned = 0;
    const need = Math.PI * 2 * 2.2;
    ctx.spin(cx, cy, ax * 1.1, ay * 1.6, (d, a) => {
      turned += Math.abs(d);
      const mix = Math.min(1, turned / need);
      move(
        tool,
        cx + Math.cos(a) * ax * 0.6,
        cy + Math.sin(a) * ay * 0.6,
        1,
        Math.cos(a) * 8,
      );
      for (const b of bits) {
        b.a += d * b.spin;
        b.rot += d * 90;
        const lift =
          kind === "salad" ? Math.abs(Math.sin(b.a * 2 + turned)) * 14 : 0;
        move(
          b.g,
          cx + Math.cos(b.a) * ax * b.r,
          cy + Math.sin(b.a) * ay * b.r - lift,
          b.g._s,
          b.rot,
        );
      }
      for (const b of blobs) {
        b.a += d * b.spin;
        b.r = Math.max(0.05, b.r * 0.995);
        move(
          b.g,
          cx + Math.cos(b.a) * ax * b.r,
          cy + Math.sin(b.a) * ay * b.r,
          Math.max(0.2, 1 - mix * 0.9),
        );
        b.g.setAttribute("opacity", 1 - mix);
      }
      if (target && pool) {
        const c = [246, 239, 224].map((v0, i) =>
          Math.round(v0 + (target[i] - v0) * mix),
        );
        pool.setAttribute("fill", `rgb(${c})`);
      }
      ctx.chirp(kind === "soup" ? "splash" : "tick", 220);
      if (mix >= 1) {
        clearInterval(steamTimer);
        WS.sparkle(ctx.svg, cx, cy - 30);
      }
      ctx.progress(mix);
    });
  };

  // ---------- CRACK: tap eggs on the bowl rim; shells split, yolk drops in
  S.crack = (ctx, s) => {
    const v = WS.vessels["egg-bowl"];
    const back = ctx.layer(),
      contents = ctx.layer(),
      front = ctx.layer(),
      eggs = ctx.layer();
    back.innerHTML = v.back;
    front.innerHTML = v.front;
    const [cx, cy] = v.area;
    const n = s.count || 2;
    const list = [];
    for (let i = 0; i < n; i++) {
      const x = n === 1 ? 300 : 210 + (180 * i) / (n - 1);
      list.push({
        x,
        y: 60,
        taps: 0,
        g: put(eggs, WS.item("egg"), x, 60, 0.9),
      });
    }
    let done = 0;
    ctx.on.down = ([x, y]) => {
      const e = list.find(
        (q) => q.taps < 2 && Math.hypot(q.x - x, q.y - y) < 55,
      );
      if (!e) return;
      e.taps++;
      kw.sound.chop();
      kw.buzz(15);
      if (e.taps === 1) {
        put(
          e.g,
          `<path d="M-26 -4 l10 8 l8 -10 l9 10 l8 -8 l9 6" stroke="#8d6e63" stroke-width="3" fill="none"/>`,
          0,
          0,
        );
        WS.tween(200, (t) =>
          move(
            e.g,
            e.x,
            e.y + Math.sin(t * Math.PI) * 12,
            0.9,
            Math.sin(t * Math.PI * 3) * 8,
          ),
        );
        return;
      }
      e.g.remove();
      const half = `<path d="M-30 0 C-30 -30 -14 -38 0 -38 C14 -38 30 -30 30 0 l-8 6 l-8 -6 l-7 6 l-7 -6 l-7 6 l-7 -6 l-6 6z" fill="#fffaf0" stroke="#d7c4a3" stroke-width="3"/>`;
      const l = put(eggs, half, e.x, e.y, 0.9, -10),
        r = put(eggs, half, e.x, e.y, 0.9, 190);
      WS.tween(
        350,
        (t) => {
          move(l, e.x - t * 40, e.y + t * 10, 0.9, -10 - t * 30);
          move(r, e.x + t * 40, e.y + t * 10, 0.9, 190 + t * 30);
        },
        () => {
          WS.tween(
            300,
            (t) => {
              l.setAttribute("opacity", 1 - t);
              r.setAttribute("opacity", 1 - t);
            },
            () => {
              l.remove();
              r.remove();
            },
          );
        },
      );
      const tx = cx + (done - (n - 1) / 2) * 60;
      const yolk = put(
        contents,
        `<ellipse rx="40" ry="14" fill="#fffde7" opacity=".95"/><circle r="14" fill="#ffb300"/>${'<ellipse cx="-4" cy="-5" rx="4" ry="2" fill="#fff" opacity=".6"/>'}`,
        e.x,
        e.y,
        0.6,
      );
      WS.tween(420, (t) =>
        move(
          yolk,
          e.x + (tx - e.x) * t,
          e.y + (cy - e.y) * t * t,
          0.6 + t * 0.4,
        ),
      );
      kw.sound.splash();
      done++;
      ctx.progress(done / n);
    };
    ctx.demo(() => {
      const e = list.find((q) => q.taps < 2);
      return e ? [[e.x, e.y]] : [];
    });
  };
})();
