// Connect the dots for a 2.5-year-old: drag (or tap) from the glowing dot to the next one.
// Shapes go from 3 dots (triangle) to many; when closed, the shape fills with color and is named.
(function () {
  const $ = (id) => document.getElementById(id);
  const NS = "http://www.w3.org/2000/svg";
  let data = { shapes: [] },
    list = [],
    idx = 0,
    shape = null,
    cur = 0, // index of the last connected dot
    done = false,
    wrong = 0,
    idleTimer = 0;
  const svg = $("board");

  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    (parent || svg).appendChild(e);
    return e;
  };

  function start(i) {
    idx = ((i % list.length) + list.length) % list.length;
    localStorage.setItem("dots.idx", String(idx));
    shape = list[idx];
    cur = 0;
    done = false;
    wrong = 0;
    $("winBar").hidden = true;
    svg.innerHTML = "";
    const n = shape.pts.length;
    // Faint dashed outline helps on the first shapes, disappears on bigger ones.
    if (n <= 6)
      el("polygon", {
        points: shape.pts.map((p) => p.join(",")).join(" "),
        class: "ghost",
      });
    el("polygon", {
      id: "fillPoly",
      points: "",
      class: "fill",
      fill: shape.color,
    });
    el("g", { id: "lines" });
    el("line", { id: "rubber", class: "rubber", x1: 0, y1: 0, x2: 0, y2: 0 });
    const g = el("g", { id: "dots" });
    const r = n <= 6 ? 46 : n <= 12 ? 38 : 32;
    shape.pts.forEach((p, k) => {
      const d = el("g", { class: "dot", "data-k": k }, g);
      el("circle", { cx: p[0], cy: p[1], r: r }, d);
      const t = el("text", { x: p[0], y: p[1] + r * 0.36, "font-size": r }, d);
      t.textContent = String(k + 1);
    });
    $("lvl").textContent = "⭐".repeat(Math.min(10, idx + 1));
    mark();
    armIdle();
  }

  function mark() {
    document.querySelectorAll(".dot").forEach((d) => {
      const k = +d.dataset.k;
      d.classList.toggle("done", k <= cur);
      d.classList.toggle("next", !done && k === nextK());
    });
  }
  const nextK = () => (cur + 1) % shape.pts.length;

  function connect() {
    const a = shape.pts[cur],
      k = nextK(),
      b = shape.pts[k];
    el(
      "line",
      { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: "seg" },
      $("lines"),
    );
    kw.sound.pop();
    kw.buzz(15);
    wrong = 0;
    cur = k;
    if (k === 0) return win();
    mark();
    armIdle();
  }

  function win() {
    done = true;
    clearTimeout(idleTimer);
    $("hand").className = "";
    mark();
    const poly = $("fillPoly");
    poly.setAttribute("points", shape.pts.map((p) => p.join(",")).join(" "));
    poly.classList.add("show");
    const e = el("text", { x: 500, y: 560, class: "emoji" });
    e.textContent = shape.emoji;
    kw.sound.win();
    setTimeout(() => kw.speakWord("dt-" + shape.id, shape.say, shape.en), 500);
    setTimeout(() => ($("winBar").hidden = false), 1300);
  }

  // ---------------------------------------------------------------- input
  function svgPt(e) {
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width, r.height);
    const ox = r.left + (r.width - s) / 2,
      oy = r.top + (r.height - s) / 2;
    return [((e.clientX - ox) / s) * 1000, ((e.clientY - oy) / s) * 1000];
  }
  const near = (p, q, rad) => Math.hypot(p[0] - q[0], p[1] - q[1]) < rad;
  const R = () =>
    shape.pts.length <= 6 ? 110 : shape.pts.length <= 12 ? 85 : 70;

  let drag = null;
  svg.addEventListener("pointerdown", (e) => {
    if (done || !shape) return;
    const p = svgPt(e);
    clearHand();
    if (near(p, shape.pts[nextK()], R())) return connect(); // tap on the next dot
    if (near(p, shape.pts[cur], R())) {
      drag = e.pointerId;
      svg.setPointerCapture(drag);
      rubber(p);
      return;
    }
    miss();
  });
  svg.addEventListener("pointermove", (e) => {
    if (e.pointerId !== drag) return;
    const p = svgPt(e);
    rubber(p);
    if (near(p, shape.pts[nextK()], R())) {
      connect();
      if (done) return endDrag();
    }
  });
  const endDrag = () => {
    drag = null;
    $("rubber").setAttribute("class", "rubber");
  };
  svg.addEventListener("pointerup", (e) => e.pointerId === drag && endDrag());
  svg.addEventListener(
    "pointercancel",
    (e) => e.pointerId === drag && endDrag(),
  );

  function rubber(p) {
    const a = shape.pts[cur],
      l = $("rubber");
    l.setAttribute("x1", a[0]);
    l.setAttribute("y1", a[1]);
    l.setAttribute("x2", p[0]);
    l.setAttribute("y2", p[1]);
    l.setAttribute("class", "rubber on");
  }

  // Two misses -> the finger shows the next dot.
  function miss() {
    wrong++;
    kw.sound.back();
    if (wrong >= 2) {
      wrong = 0;
      showHand();
    }
    armIdle();
  }

  // ---------------------------------------------------------------- hints
  function screenOf(p) {
    const r = svg.getBoundingClientRect();
    const s = Math.min(r.width, r.height);
    return [
      r.left + (r.width - s) / 2 + (p[0] / 1000) * s,
      r.top + (r.height - s) / 2 + (p[1] / 1000) * s,
    ];
  }
  function showHand() {
    const a = screenOf(shape.pts[cur]),
      b = screenOf(shape.pts[nextK()]);
    const h = $("hand");
    h.className = "";
    h.style.transition = "none";
    h.style.left = a[0] + "px";
    h.style.top = a[1] + "px";
    void h.offsetWidth;
    h.style.transition = "";
    h.className = "on";
    setTimeout(() => {
      h.style.left = b[0] + "px";
      h.style.top = b[1] + "px";
    }, 350);
    setTimeout(() => (h.className = ""), 2400);
  }
  function clearHand() {
    $("hand").className = "";
  }
  function armIdle() {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => !done && showHand(), 6000);
  }

  // ---------------------------------------------------------------- wiring
  $("nextBtn").onclick = () => {
    kw.sound.tap();
    start(idx + 1);
  };
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };

  fetch("shapes.json", { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => {
      data = d;
      // Simple to hard: fewer dots first.
      list = d.shapes.slice().sort((a, b) => a.pts.length - b.pts.length);
      start(parseInt(localStorage.getItem("dots.idx") || "0", 10) || 0);
    });

  window.dots = {
    start: (i) => start(i),
    step: () => !done && connect(),
    solve: () => {
      while (!done) connect();
    },
    get state() {
      return { idx, id: shape && shape.id, cur, done, n: list.length };
    },
  };
})();
