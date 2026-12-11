// Busy board widgets. Each factory builds DOM inside `box` and calls `hit()` the first time
// the child makes it work (used to celebrate a fully explored board).
(function () {
  const W = (window.busyWidgets = {});
  const mk = (tag, cls, parent, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html != null) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  };
  const NOTES = [262, 294, 330, 349, 392, 440, 494, 523, 587, 659];
  // Real recording (o.sfx, e.g. "animals/dog"), synthesized bubbles ("bubbles"), else device TTS.
  const voice = (o) => {
    if (o.sfx === "bubbles")
      [0, 0.12, 0.22, 0.36].forEach((t, i) =>
        setTimeout(
          () => kw.slide(300 + i * 90, 900 + i * 120, 0.09, "sine", 0.22),
          t * 1000,
        ),
      );
    else if (o.sfx) kw.sfx(o.sfx);
    else if (o.say) kw.say(o.say);
  };
  let once = (fn) => {
    let d = false;
    return () => !d && ((d = true), fn());
  };

  // Big round button: lights up, plays a note, shows its emoji bouncing.
  W.button = (box, o, hit) => {
    hit = once(hit);
    const b = mk("div", "w-btn", box, "<span>" + (o.emoji || "") + "</span>");
    b.style.setProperty("--c", o.color);
    b.onpointerdown = () => {
      b.classList.remove("press");
      void b.offsetWidth;
      b.classList.add("press");
      kw.tone(NOTES[o.note || 0], 0, 0.35, "triangle", 0.3);
      kw.buzz(20);
      if (o.sfx || o.say) voice(o);
      hit();
    };
  };

  // Toggle switch + lamp it controls.
  W.lamp = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-lamp", box);
    const bulb = mk("div", "bulb", w, o.emoji || "💡");
    bulb.style.setProperty("--c", o.color);
    const sw = mk("div", "toggle", w, "<i></i>");
    sw.onpointerdown = () => {
      const on = !w.classList.contains("on");
      w.classList.toggle("on", on);
      kw.tone(on ? 900 : 500, 0, 0.06, "square", 0.15);
      kw.buzz(15);
      if (on) hit();
    };
  };

  // Vertical slider: pitch follows the knob, a column fills with color.
  W.slider = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-slider", box);
    const fill = mk("div", "fill", w);
    const knob = mk("div", "knob", w, o.emoji || "");
    fill.style.background = o.color;
    let id = null,
      last = 0;
    const set = (e) => {
      const r = w.getBoundingClientRect();
      const v = Math.max(0, Math.min(1, 1 - (e.clientY - r.top) / r.height));
      knob.style.bottom = "calc(" + v * 100 + "% - 6vh)";
      fill.style.height = v * 100 + "%";
      const step = Math.round(v * 9);
      if (step !== last) {
        last = step;
        kw.tone(NOTES[step], 0, 0.12, "sine", 0.22);
      }
      if (v > 0.9) hit();
    };
    w.onpointerdown = (e) => {
      id = e.pointerId;
      w.setPointerCapture(id);
      set(e);
    };
    w.onpointermove = (e) => e.pointerId === id && set(e);
    w.onpointerup = w.onpointercancel = () => (id = null);
  };

  // Rotating dial: turning it spins a picture (fan, wheel) and ticks.
  W.dial = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-dial", box);
    const face = mk("div", "face", w, "<b></b>");
    face.style.background = o.color;
    const pic = mk("div", "spin", w, o.emoji || "🌀");
    let id = null,
      a0 = 0,
      ang = 0,
      total = 0;
    const angle = (e) => {
      const r = face.getBoundingClientRect();
      return Math.atan2(
        e.clientY - (r.top + r.height / 2),
        e.clientX - (r.left + r.width / 2),
      );
    };
    face.onpointerdown = (e) => {
      id = e.pointerId;
      face.setPointerCapture(id);
      a0 = angle(e);
    };
    face.onpointermove = (e) => {
      if (e.pointerId !== id) return;
      const a = angle(e);
      let d = a - a0;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      a0 = a;
      ang += d;
      total += Math.abs(d);
      face.style.transform = "rotate(" + ang + "rad)";
      pic.style.transform = "rotate(" + ang * 3 + "rad)";
      if (Math.floor(total / 0.5) !== Math.floor((total - Math.abs(d)) / 0.5))
        kw.sound.tick();
      if (total > 6) hit();
    };
    face.onpointerup = face.onpointercancel = () => (id = null);
  };

  // Little door with a sliding bolt: slide the bolt, then tap the door to see who is inside.
  W.door = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-door", box);
    const inside = mk("div", "inside", w, o.emoji || "🐶");
    const door = mk("div", "leaf", w, "<span>🚪</span>");
    door.style.background = o.color;
    const bolt = mk("div", "bolt", w, "<i></i>");
    let open = false,
      locked = true,
      id = null,
      x0 = 0;
    bolt.onpointerdown = (e) => {
      id = e.pointerId;
      bolt.setPointerCapture(id);
      x0 = e.clientX;
    };
    bolt.onpointermove = (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0;
      if (Math.abs(dx) > 30) {
        locked = dx < 0 ? true : false;
        bolt.classList.toggle("open", !locked);
        kw.sound.ratchet();
        x0 = e.clientX;
      }
    };
    bolt.onpointerup = bolt.onpointercancel = () => (id = null);
    // A plain tap on the bolt toggles it too.
    bolt.onclick = () => {
      locked = !locked;
      bolt.classList.toggle("open", !locked);
      kw.sound.ratchet();
    };
    door.onclick = () => {
      if (locked && !open) {
        door.classList.remove("shake");
        void door.offsetWidth;
        door.classList.add("shake");
        kw.sound.back();
        bolt.classList.add("hint");
        setTimeout(() => bolt.classList.remove("hint"), 1500);
        return;
      }
      open = !open;
      w.classList.toggle("open", open);
      kw.sound.pop();
      if (open) {
        if (o.sfx || o.say) setTimeout(() => voice(o), 300);
        hit();
      }
    };
  };

  // Rocket: flip both safety switches, then press the big button -> launch.
  W.rocket = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-rocket", box);
    const pad = mk("div", "pad", w, '<div class="rk">🚀</div>');
    const row = mk("div", "row", w);
    const s1 = mk("div", "toggle", row, "<i></i>"),
      s2 = mk("div", "toggle", row, "<i></i>");
    const go = mk("div", "go", w, "▲");
    const armed = () =>
      s1.classList.contains("on") && s2.classList.contains("on");
    for (const s of [s1, s2])
      s.onpointerdown = () => {
        s.classList.toggle("on");
        kw.tone(
          s.classList.contains("on") ? 900 : 500,
          0,
          0.06,
          "square",
          0.15,
        );
        go.classList.toggle("ready", armed());
      };
    go.onpointerdown = () => {
      if (!armed()) {
        kw.sound.back();
        row.classList.remove("hint");
        void row.offsetWidth;
        row.classList.add("hint");
        return;
      }
      if (w.classList.contains("fly")) return;
      w.classList.add("fly");
      kw.slide(120, 900, 1.6, "sawtooth", 0.18);
      kw.buzz(80);
      hit();
      setTimeout(() => {
        w.classList.remove("fly");
        s1.classList.remove("on");
        s2.classList.remove("on");
        go.classList.remove("ready");
      }, 2600);
    };
  };

  // Crank: turn the handle, gears spin and a car drives across.
  W.crank = (box, o, hit) => {
    hit = once(hit);
    const w = mk("div", "w-crank", box);
    const g1 = mk("div", "gear g1", w, "⚙️"),
      g2 = mk("div", "gear g2", w, "⚙️");
    const road = mk("div", "road", w);
    const car = mk("div", "car", road, o.emoji || "🚗");
    const handle = mk("div", "handle", w, "<i></i>");
    let id = null,
      a0 = 0,
      ang = 0,
      pos = 0;
    const angle = (e) => {
      const r = handle.getBoundingClientRect();
      return Math.atan2(
        e.clientY - (r.top + r.height / 2),
        e.clientX - (r.left + r.width / 2),
      );
    };
    handle.onpointerdown = (e) => {
      id = e.pointerId;
      handle.setPointerCapture(id);
      a0 = angle(e);
    };
    handle.onpointermove = (e) => {
      if (e.pointerId !== id) return;
      const a = angle(e);
      let d = a - a0;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      a0 = a;
      ang += d;
      handle.style.transform = "rotate(" + ang + "rad)";
      g1.style.transform = "rotate(" + ang + "rad)";
      g2.style.transform = "rotate(" + -ang * 1.5 + "rad)";
      pos = (pos + Math.abs(d) * 4 + 100) % 100;
      car.style.left = pos + "%";
      if (Math.random() < 0.3) kw.sound.tick();
      if (Math.abs(ang) > 8) hit();
    };
    handle.onpointerup = handle.onpointercancel = () => (id = null);
  };
})();
