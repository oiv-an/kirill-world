// Workshop core: scenario picker, step flow, hints, win screen.
// Step renderers live in steps-*.js (WS.steps[type]); art in art.js / vessels.js.
(() => {
  "use strict";
  const WS = window.WS;
  const $ = (id) => document.getElementById(id);
  const stage = $("stage"),
    hand = $("hand");
  let book,
    world,
    story,
    stepNo,
    screen = "picker",
    movingOn = false,
    live = null;
  let transition, idle, motion, demo;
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
  // Bilingual name: ElevenLabs "ru" then "en" recordings, device TTS fallback.
  const name = (vid, ru, en) => kw.speakWord(vid, ru, en);
  WS.sayItem = (id) => {
    const v = book.items[id];
    if (v) name("ws-" + id, v[1], v[2]);
  };
  WS.tween = (ms, fn, done) => {
    const t0 = performance.now();
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / ms);
      fn(t);
      if (t < 1) requestAnimationFrame(tick);
      else done && done();
    };
    requestAnimationFrame(tick);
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
    if (live) live.dead = true;
    live = null;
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
    kw.stopVoice();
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
        picker();
        name("ws-world-" + w.id, w.name, w.en);
      };
    }
    for (const s of book.stories.filter((s) => s.world === world.id)) {
      const b = el(grid, "sc-card", null, "button");
      b.style.background = world.color;
      b.dataset.story = s.id;
      const icon = el(b, "sc-emoji");
      if (s.dish && WS.dish(s.dish))
        icon.innerHTML = WS.icon(WS.dish(s.dish), "-100 -80 200 160");
      else icon.textContent = s.icon;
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
    render(true);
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
    }, 900);
  }
  function win() {
    reset();
    screen = "win";
    $("stepDots").lastChild.className = "step-dot done";
    try {
      localStorage.setItem("workshop:" + story.id, "1");
    } catch {}
    const art = story.dish && WS.dish(story.dish);
    $("winArt").innerHTML = art ? WS.icon(art, "-100 -80 200 160") : "";
    $("winArt").hidden = !art;
    $("winEmoji").hidden = !!art;
    $("winEmoji").textContent = story.icon;
    $("winTitle").textContent = "⭐ " + story.name + " ⭐";
    $("winOverlay").hidden = false;
    kw.sound.win();
    const my = story;
    name("ws-story-" + story.id, story.name, story.en).then(() => {
      if (screen === "win" && story === my) kw.say(story.end + " Молодец!");
    });
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI) / 7,
        spark = el(document.body, "spark", "⭐");
      spark.style.cssText = `left:48%;top:46%;--dx:${Math.cos(a) * 33}vh;--dy:${Math.sin(a) * 33}vh;--rot:${i * 23}deg`;
      spark.onanimationend = () => spark.remove();
    }
  }
  function render(first) {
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
    if (first)
      name("ws-story-" + story.id, story.name, story.en).then(() => {
        if (story.steps[stepNo] === s && screen === "play") kw.say(s.say);
      });
    else kw.say(s.say);
    if (s.type === "pick") pick(s);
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
  const art = (node, id) => {
    if (WS.hasArt(id)) node.innerHTML = WS.icon(WS.item(id));
    else node.textContent = book.items[id][0];
  };
  function pick(s) {
    const wrap = el(stage, "pick-wrap"),
      recipe = el(wrap, "recipe-bar"),
      cabinet = el(wrap, "cabinet " + world.shelf);
    el(recipe, "recipe-label", world.id === "kitchen" ? "📋" : "🧺");
    const wanted = new Map();
    s.items.forEach((id) => {
      const slot = el(recipe, "recipe-slot");
      art(el(slot, "ghost-e"), id);
      wanted.set(id, slot);
    });
    for (const id of shuffled(s.items.concat(s.extra))) {
      const [, ru, en] = book.items[id],
        b = el(cabinet, "shelf-item", null, "button");
      b.dataset.item = id;
      art(el(b, "ie"), id);
      el(b, "in", ru);
      if (en) el(b, "in-en", en);
      b.onclick = () => {
        if (movingOn || b.disabled) return;
        clearHint();
        WS.sayItem(id);
        if (!wanted.has(id)) {
          kw.sound.back();
          b.classList.remove("nope");
          void b.offsetWidth;
          b.classList.add("nope");
          arm();
          return;
        }
        b.disabled = true;
        b.classList.add("taken");
        const slot = wanted.get(id);
        slot.classList.add("filled");
        el(slot, "chk", "✅");
        wanted.delete(id);
        kw.sound.pop();
        wanted.size ? arm() : finish();
      };
    }
    demo = () => {
      const n = [...cabinet.children].find((b) => wanted.has(b.dataset.item));
      return { points: n ? [center(n)] : [], glow: n };
    };
  }
  // All other steps draw on one fixed 600x320 plane regardless of tablet size.
  function action(s) {
    const wrap = el(stage, "canvas-wrap"),
      svg = WS.el("svg", { viewBox: "0 0 600 320", class: "work-canvas" });
    wrap.append(svg);
    const fill = el(el(wrap, "prog-pill"), "prog-fill");
    const point = (x, y, inverse = false) => {
      const m = svg.getScreenCTM();
      const p = new DOMPoint(x, y).matrixTransform(inverse ? m.inverse() : m);
      return [p.x, p.y];
    };
    let tick = 0,
      pointer = null;
    const ctx = {
      svg,
      book,
      story,
      value: 0,
      on: {},
      layer: (parent = svg) => WS.el("g", {}, parent),
      get done() {
        return movingOn || ctx.dead;
      },
      progress(v) {
        if (ctx.done) return;
        ctx.value = Math.max(0, Math.min(1, v));
        fill.style.width = ctx.value * 100 + "%";
        if (ctx.value >= 0.99999) finish();
      },
      finish,
      arm,
      clearHint,
      chirp(n, gap = 170) {
        if (performance.now() - tick > gap) {
          kw.sound[n]();
          tick = performance.now();
        }
      },
      demo(fn) {
        demo = () => ({ points: fn().map((p) => point(...p)) });
      },
      loop(fn) {
        let last = performance.now();
        const step = (now) => {
          if (ctx.done) return;
          fn(Math.min(64, now - last), now);
          last = now;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      },
      // Circular gesture around (cx,cy) on an ellipse rx×ry; cb(delta, angle).
      spin(cx, cy, rx, ry, cb) {
        let prev = null;
        const ang = ([x, y]) => {
          const u = (x - cx) / rx,
            v = (y - cy) / ry,
            r = Math.hypot(u, v);
          return r > 0.15 && r < 2.2 ? Math.atan2(v, u) : null;
        };
        ctx.on.down = (p) => (prev = ang(p));
        ctx.on.up = () => (prev = null);
        ctx.on.move = (p) => {
          const a = ang(p);
          if (a !== null && prev !== null) {
            const d = Math.atan2(Math.sin(a - prev), Math.cos(a - prev));
            if (Math.abs(d) < 1.4) cb(d, a);
          }
          prev = a;
        };
        ctx.demo(() =>
          Array.from({ length: 17 }, (_, i) => [
            cx + rx * 0.8 * Math.cos((i * Math.PI) / 8),
            cy + ry * 0.8 * Math.sin((i * Math.PI) / 8),
          ]),
        );
      },
    };
    live = ctx;
    svg.onpointerdown = (e) => {
      if (pointer !== null || ctx.done) return;
      pointer = e.pointerId;
      svg.setPointerCapture(pointer);
      clearHint();
      ctx.on.down?.(point(e.clientX, e.clientY, true), e);
    };
    svg.onpointermove = (e) => {
      if (pointer === e.pointerId && !ctx.done)
        ctx.on.move?.(point(e.clientX, e.clientY, true), e);
    };
    svg.onpointerup = svg.onpointercancel = (e) => {
      if (pointer !== e.pointerId) return;
      pointer = null;
      if (!ctx.done) ctx.on.up?.(point(e.clientX, e.clientY, true), e);
      arm();
    };
    const run = WS.steps[s.type];
    if (run) run(ctx, s);
    else {
      console.error("Unknown workshop step", s.type);
      ctx.on.down = () => ctx.progress(1);
    }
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
  // Remote debugging handle (tools/kw.mjs eval).
  window.workshop = {
    start: (id) => start(book.stories.find((s) => s.id === id)),
    step: (n) => {
      if (!story || n < 0 || n >= story.steps.length) return false;
      stepNo = n;
      render();
      return true;
    },
    skip: () => finish(),
    get state() {
      return { screen, story: story?.id, stepNo };
    },
  };
})();
