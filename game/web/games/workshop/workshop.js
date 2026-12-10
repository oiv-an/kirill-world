(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const stage = $("stage"),
    hand = $("hand");
  let book,
    world,
    story,
    stepNo,
    screen = "picker",
    movingOn = false;
  let transition, idle, motion, demo, frame;
  const el = (parent, cls, text, tag = "div") => {
    const node = document.createElement(tag);
    node.className = cls;
    if (text != null) node.textContent = text;
    parent.append(node);
    return node;
  };
  const center = (n) => {
    const r = n.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  };
  const saved = (id) => {
    try {
      return localStorage.getItem("workshop:" + id);
    } catch {
      return null;
    }
  };
  function clearHint() {
    clearTimeout(idle);
    motion?.cancel();
    motion = null;
    hand.className = "";
    document
      .querySelectorAll("#stage .glow")
      .forEach((n) => n.classList.remove("glow"));
  }
  function reset() {
    clearHint();
    clearTimeout(transition);
    cancelAnimationFrame(frame);
    demo = null;
    stage.replaceChildren();
    movingOn = false;
  }
  function hint() {
    clearHint();
    if (!demo || movingOn || screen !== "play") return;
    const { points, glow } = demo();
    if (!points.length) return;
    glow?.classList.add("glow");
    hand.className = points.length === 1 ? "tap" : "on";
    hand.style.left = points[0][0] - innerHeight * 0.03 + "px";
    hand.style.top = points[0][1] - innerHeight * 0.02 + "px";
    if (points.length > 1)
      motion = hand.animate(
        points.map(([x, y]) => ({
          transform: `translate(${x - points[0][0]}px,${y - points[0][1]}px)`,
        })),
        { duration: 1900, iterations: Infinity, easing: "ease-in-out" },
      );
  }
  function arm() {
    clearHint();
    if (demo && !movingOn) idle = setTimeout(hint, 3300);
  }
  function picker() {
    reset();
    screen = "picker";
    $("winOverlay").hidden = $("play").hidden = true;
    $("picker").hidden = false;
    const bar = $("worldsBar"),
      grid = $("scenariosGrid");
    bar.replaceChildren();
    grid.replaceChildren();
    for (const w of book.worlds) {
      const b = el(
        bar,
        "world-tab" + (w.id === world.id ? " active" : ""),
        null,
        "button",
      );
      b.dataset.world = w.id;
      el(b, "we", w.icon, "span");
      el(b, "", w.name, "span");
      b.onclick = () => {
        world = w;
        kw.sound.tap();
        kw.say(w.name);
        picker();
      };
    }
    for (const s of book.stories.filter((s) => s.world === world.id)) {
      const b = el(grid, "sc-card", null, "button");
      b.style.background = world.color;
      b.dataset.story = s.id;
      el(b, "sc-emoji", s.icon);
      el(b, "sc-title", s.name);
      if (saved(s.id)) el(b, "sc-star", "⭐");
      b.onclick = () => {
        kw.sound.pick();
        start(s);
      };
    }
  }
  function start(s) {
    story = s;
    stepNo = 0;
    screen = "play";
    $("picker").hidden = $("winOverlay").hidden = true;
    $("play").hidden = false;
    render();
  }
  function finish() {
    if (movingOn || screen !== "play") return;
    movingOn = true;
    clearHint();
    kw.sound.snap();
    kw.buzz(24);
    transition = setTimeout(() => {
      if (++stepNo < story.steps.length) render();
      else win();
    }, 480);
  }
  function win() {
    reset();
    screen = "win";
    $("stepDots").lastChild.className = "step-dot done";
    try {
      localStorage.setItem("workshop:" + story.id, "1");
    } catch {}
    $("winEmoji").textContent = story.icon;
    $("winTitle").textContent = "⭐ " + story.name + " ⭐";
    $("winOverlay").hidden = false;
    kw.sound.win();
    kw.say(story.end + " Молодец!");
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7,
        spark = el(document.body, "spark", "⭐");
      spark.style.cssText = `left:48%;top:46%;--dx:${Math.cos(a) * 33}vh;--dy:${Math.sin(a) * 33}vh;--rot:${i * 23}deg`;
      spark.onanimationend = () => spark.remove();
    }
  }
  function render() {
    reset();
    const s = story.steps[stepNo];
    stage.dataset.step = stepNo;
    stage.dataset.type = s.type;
    stage.style.background = world.color;
    $("stepDots").replaceChildren();
    story.steps.forEach((_, i) =>
      el(
        $("stepDots"),
        "step-dot" + (i < stepNo ? " done" : i === stepNo ? " cur" : ""),
      ),
    );
    $("stepBanner").textContent = s.say;
    kw.say(s.say);
    if (s.type === "pick") pick(s);
    else if (s.type === "drop") drop(s);
    else action(s);
    arm();
  }
  function shuffled(values) {
    const a = [...values];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function pick(s) {
    const wrap = el(stage, "pick-wrap"),
      recipe = el(wrap, "recipe-bar"),
      cabinet = el(wrap, "cabinet " + world.shelf);
    el(recipe, "recipe-label", world.id === "kitchen" ? "📋" : "🧺");
    const wanted = new Map();
    s.items.forEach((id) => {
      const slot = el(recipe, "recipe-slot");
      el(slot, "ghost-e", book.items[id][0]);
      wanted.set(id, slot);
    });
    for (const id of shuffled(s.items.concat(s.extra))) {
      const [icon, name] = book.items[id],
        b = el(cabinet, "shelf-item", null, "button");
      b.dataset.item = id;
      el(b, "ie", icon);
      el(b, "in", name);
      b.onclick = () => {
        if (movingOn || b.disabled) return;
        clearHint();
        if (!wanted.has(id)) {
          kw.sound.back();
          b.classList.remove("nope");
          void b.offsetWidth;
          b.classList.add("nope");
          hint();
          return;
        }
        b.disabled = true;
        b.classList.add("taken");
        const slot = wanted.get(id);
        slot.classList.add("filled");
        el(slot, "chk", "✅");
        wanted.delete(id);
        kw.say(name);
        kw.sound.pop();
        wanted.size ? arm() : finish();
      };
    }
    demo = () => {
      const n = [...cabinet.children].find((b) => wanted.has(b.dataset.item));
      return { points: n ? [center(n)] : [], glow: n };
    };
  }
  function drop(s) {
    const wrap = el(stage, "drop-wrap"),
      target = el(wrap, "work-target");
    el(target, "target-bg", s.target);
    const layer = el(target, "dropped-layer");
    const pending = new Set();
    let placed = 0,
      held = null;
    s.items.forEach((id, i) => {
      const [icon, name] = book.items[id],
        b = el(wrap, "drag-piece", icon, "button");
      b.setAttribute("aria-label", name);
      pending.add(b);
      const x = i % 2 ? "83%" : "5%",
        y = s.items.length > 2 ? (i < 2 ? "13%" : "62%") : "38%";
      const home = () => {
        b.style.left = x;
        b.style.top = y;
      };
      home();
      function move(e) {
        const r = wrap.getBoundingClientRect();
        b.style.left = e.clientX - r.left - b.offsetWidth / 2 + "px";
        b.style.top = e.clientY - r.top - b.offsetHeight / 2 + "px";
      }
      b.onpointerdown = (e) => {
        if (movingOn || held !== null) return;
        held = e.pointerId;
        b.setPointerCapture(held);
        clearHint();
        b.classList.add("dragging");
        target.classList.add("glow");
        move(e);
        kw.sound.pick();
      };
      b.onpointermove = (e) => {
        if (held === e.pointerId && b.hasPointerCapture(held)) move(e);
      };
      b.onpointerup = b.onpointercancel = (e) => {
        if (held !== e.pointerId) return;
        held = null;
        b.classList.remove("dragging");
        clearHint();
        const r = target.getBoundingClientRect(),
          margin = r.width * 0.12;
        if (
          e.type === "pointerup" &&
          e.clientX >= r.left - margin &&
          e.clientX <= r.right + margin &&
          e.clientY >= r.top - margin &&
          e.clientY <= r.bottom + margin
        ) {
          pending.delete(b);
          b.remove();
          const chip = el(layer, "dropped-chip", icon);
          chip.style.left = [50, 29, 72, 48][placed % 4] + "%";
          chip.style.top = [44, 66, 65, 23][placed++ % 4] + "%";
          kw.sound.pop();
          if (!pending.size) {
            finish();
            return;
          }
        } else {
          home();
          kw.sound.back();
        }
        arm();
      };
    });
    demo = () => {
      const b = [...pending][0];
      return { points: b ? [center(b), center(target)] : [], glow: target };
    };
  }
  // Gesture coordinates use one fixed drawing plane regardless of tablet size or density.
  function action(s) {
    const ns = "http://www.w3.org/2000/svg",
      wrap = el(stage, "canvas-wrap"),
      svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 600 320");
    svg.setAttribute("class", "work-canvas");
    wrap.append(svg);
    const shape = (tag, attrs, text) => {
      const n = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
      if (text !== undefined) n.textContent = text;
      svg.append(n);
      return n;
    };
    const icon = (x, y, size, value) =>
      shape(
        "text",
        {
          x,
          y,
          "text-anchor": "middle",
          "dominant-baseline": "central",
          "font-size": size,
        },
        value,
      );
    const dot = (x, y, r, fill) => shape("circle", { cx: x, cy: y, r, fill });
    const point = (x, y, inverse = false) => {
      const m = svg.getScreenCTM();
      const p = new DOMPoint(x, y).matrixTransform(inverse ? m.inverse() : m);
      return [p.x, p.y];
    };
    const fill = el(el(wrap, "prog-pill"), "prog-fill");
    let value = 0,
      pointer = null,
      last = null,
      tick = 0;
    const progress = (v) => {
      value = Math.min(1, v);
      fill.style.width = value * 100 + "%";
      if (value >= 0.99999) finish();
    };
    const chirp = (name) => {
      if (performance.now() - tick > 170) {
        kw.sound[name]();
        tick = performance.now();
      }
    };
    const route = s.path || [
      [115, 188],
      [205, 188],
      [285, 128],
      [390, 128],
      [480, 128],
    ];
    let dots = [],
      next = 0,
      rubs = [],
      spinner,
      tool,
      count = 0;
    let routePts = [];
    if (s.type === "trace") {
      shape("rect", {
        x: 28,
        y: 30,
        width: 544,
        height: 235,
        rx: 28,
        fill: "#fffbf2",
        stroke: "#c99e68",
        "stroke-width": 5,
      });
      const line = route.map((p) => p.join(",")).join(" ");
      shape("polyline", {
        points: line,
        fill: "none",
        stroke: "#bdb3a9",
        "stroke-width": 16,
        "stroke-linejoin": "round",
        "stroke-linecap": "round",
      });
      shape("polyline", {
        points: line,
        fill: "none",
        stroke: "white",
        "stroke-dasharray": "5 9",
        "stroke-width": 4,
      });
      routePts = [route[0]];
      for (let i = 1; i < route.length; i++) {
        const [x, y] = route[i - 1],
          [u, v] = route[i],
          n = Math.ceil(Math.hypot(u - x, v - y) / 18);
        for (let j = 1; j <= n; j++)
          routePts.push([x + ((u - x) * j) / n, y + ((v - y) * j) / n]);
      }
      dots = routePts.map(([x, y]) => dot(x, y, 8, s.color || "#e6ad48"));
      dots.forEach((n) => n.setAttribute("opacity", 0));
      icon(route.at(-1)[0], route.at(-1)[1] - 30, 26, s.object);
      tool = icon(...routePts[0], 36, s.tool);
      demo = () => ({ points: routePts.slice(next).map((p) => point(...p)) });
    } else {
      dot(300, 150, 120, "#ffffff");
      icon(300, 148, 144, s.object);
      if (s.type === "rub") {
        const spots = [
          [245, 110],
          [300, 101],
          [355, 110],
          [245, 160],
          [300, 151],
          [355, 160],
          [266, 198],
          [328, 198],
        ];
        rubs = spots.map(([x, y], i) => ({
          x,
          y,
          n: icon(x, y, 37, s.cover || "🫧"),
          done: false,
        }));
        demo = () => ({
          points: rubs
            .filter((p) => !p.done)
            .slice(0, 4)
            .map((p) => point(p.x, p.y)),
        });
      } else if (s.type === "stir" || s.type === "screw") {
        shape("circle", {
          cx: 300,
          cy: 150,
          r: 85,
          fill: "none",
          stroke: "#c89b51",
          "stroke-width": 5,
          "stroke-dasharray": "7 8",
        });
        spinner = icon(385, 150, 54, s.tool || "🥄");
        demo = () => ({
          points: Array.from({ length: 17 }, (_, i) =>
            point(
              300 + 85 * Math.cos((i * Math.PI) / 8),
              150 + 85 * Math.sin((i * Math.PI) / 8),
            ),
          ),
        });
      } else if (s.type === "tap") {
        tool = icon(365, 91, 56, s.tool);
        demo = () => ({ points: [point(305, 148)] });
      } else if (s.type === "wait") {
        const begin = performance.now();
        const animate = (now) => {
          progress((now - begin) / (s.ms || 1800));
          if (!movingOn) frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
      }
    }
    const handle = (p, down) => {
      const [x, y] = p;
      if (s.type === "trace") {
        while (
          next < routePts.length &&
          Math.hypot(x - routePts[next][0], y - routePts[next][1]) < 29
        ) {
          const [u, v] = routePts[next];
          dots[next++].setAttribute("opacity", 1);
          tool.setAttribute("x", u);
          tool.setAttribute("y", v);
          chirp("buzzTool");
        }
        progress(next / routePts.length);
      } else if (s.type === "rub") {
        for (const spot of rubs)
          if (!spot.done && Math.hypot(x - spot.x, y - spot.y) < 42) {
            spot.done = true;
            spot.n.remove();
            chirp("splash");
          }
        progress(rubs.filter((z) => z.done).length / rubs.length);
      } else if (
        s.type === "tap" &&
        down &&
        Math.hypot(x - 300, y - 150) < 130
      ) {
        kw.sound[s.sound || "tap"]();
        tool.animate(
          [
            { transform: "translate(0,0)" },
            { transform: "translate(-28px,34px)" },
            { transform: "translate(0,0)" },
          ],
          220,
        );
        progress(++count / (s.count || 3));
      } else if (spinner && last) {
        const r = Math.hypot(x - 300, y - 150),
          r0 = Math.hypot(last[0] - 300, last[1] - 150);
        if (r > 20 && r < 143 && r0 > 20 && r0 < 143) {
          const a = Math.atan2(y - 150, x - 300),
            delta = a - Math.atan2(last[1] - 150, last[0] - 300);
          const arc = Math.abs(Math.atan2(Math.sin(delta), Math.cos(delta)));
          if (arc < 1.5) {
            spinner.setAttribute("x", 300 + 85 * Math.cos(a));
            spinner.setAttribute("y", 150 + 85 * Math.sin(a));
            chirp(s.type === "screw" ? "ratchet" : "splash");
            progress(value + arc / (Math.PI * 2 * (s.turns || 1)));
          }
        }
      }
      last = p;
    };
    svg.onpointerdown = (e) => {
      if (pointer !== null || movingOn) return;
      pointer = e.pointerId;
      svg.setPointerCapture(pointer);
      clearHint();
      last = null;
      handle(point(e.clientX, e.clientY, true), true);
    };
    svg.onpointermove = (e) => {
      if (pointer === e.pointerId && !movingOn)
        handle(point(e.clientX, e.clientY, true), false);
    };
    svg.onpointerup = svg.onpointercancel = (e) => {
      if (pointer === e.pointerId) {
        pointer = null;
        last = null;
        arm();
      }
    };
  }
  function back() {
    if (screen === "picker" || !book) kw.go("/");
    else picker();
    return true;
  }
  kw.onBack = back;
  $("homeBtn").onclick = back;
  $("listBtn").onclick = picker;
  $("sayBtn").onclick = () => {
    if (screen === "play") {
      kw.say(story.steps[stepNo].say);
      hint();
    }
  };
  $("nextBtn").onclick = () => {
    const list = book.stories.filter((s) => s.world === world.id);
    start(list[(list.indexOf(story) + 1) % list.length]);
  };
  fetch("scenarios.json", { cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw Error(r.status);
      return r.json();
    })
    .then((data) => {
      book = data;
      world = book.worlds[0];
      picker();
    })
    .catch((e) => {
      console.error("Workshop load failed", e);
      $("scenariosGrid").textContent =
        "Не удалось открыть мастерскую. Нажми домик и попробуй ещё раз.";
    });
})();
