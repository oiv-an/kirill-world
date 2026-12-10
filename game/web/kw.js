// Shared helpers for all games: native bridge, sounds, back handling.
// Loaded by every page: <script src="/kw.js"></script>
(function () {
  const native = window.Android || null;
  const kw = (window.kw = {});

  kw.native = !!native;
  kw.say = (text) => {
    try {
      native && native.say(text);
    } catch (e) {}
  };
  kw.buzz = (ms) => {
    try {
      native
        ? native.buzz(ms || 30)
        : navigator.vibrate && navigator.vibrate(ms || 30);
    } catch (e) {}
  };
  kw.openCollection = () => {
    if (native && native.openCollection) native.openCollection();
  };
  kw.openVideos = () => {
    try {
      native && native.openVideos && native.openVideos();
    } catch (e) {}
  };
  // "kidtube" when a standalone APK was opened by KidTube; "" in the unified app.
  kw.from = () => {
    try {
      return (native && native.launchedFrom && native.launchedFrom()) || "";
    } catch (e) {
      return "";
    }
  };
  kw.exit = () => {
    try {
      native && native.exitApp && native.exitApp();
    } catch (e) {}
  };
  kw.go = (url) => {
    if (url === "/__videos__") {
      kw.openVideos();
      return;
    }
    location.href = url;
  };

  // Back button: a page sets kw.onBack = () => true when it handled the press.
  kw.onBack = null;
  window.kwBack = () => {
    if (kw.onBack) return !!kw.onBack();
    if (location.pathname !== "/" && location.pathname !== "/index.html") {
      location.href = "/";
      return true;
    }
    return false;
  };

  // ---- tiny synth (no audio files needed)
  let ctx = null;
  function audio() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) {
        return null;
      }
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }
  function tone(freq, start, dur, type, vol) {
    const a = audio();
    if (!a) return;
    const t = a.currentTime + start;
    const o = a.createOscillator(),
      g = a.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.25, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  function slide(f1, f2, dur, type, vol) {
    const a = audio();
    if (!a) return;
    const t = a.currentTime;
    const o = a.createOscillator(),
      g = a.createGain();
    o.type = type || "sine";
    o.frequency.setValueAtTime(f1, t);
    o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(a.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  kw.sound = {
    pick: () => slide(420, 640, 0.12, "sine", 0.18),
    snap: () => {
      tone(660, 0, 0.12, "triangle", 0.3);
      tone(990, 0.07, 0.18, "triangle", 0.25);
    },
    back: () => slide(380, 260, 0.22, "sine", 0.15),
    tap: () => tone(520, 0, 0.1, "sine", 0.2),
    pop: () => slide(300, 900, 0.15, "triangle", 0.25),
    tick: () => tone(880, 0, 0.045, "triangle", 0.12),
    chop: () => {
      slide(220, 95, 0.08, "square", 0.22);
      tone(640, 0, 0.04, "triangle", 0.12);
    },
    ratchet: () => tone(740, 0, 0.035, "square", 0.14),
    buzzTool: () => slide(140, 175, 0.07, "sawtooth", 0.12),
    splash: () => {
      tone(520, 0, 0.06, "sine", 0.14);
      tone(780, 0.04, 0.08, "sine", 0.1);
    },
    ding: () => {
      tone(1047, 0, 0.25, "sine", 0.26);
      tone(1568, 0.08, 0.35, "sine", 0.2);
    },
    win: () => {
      [523, 659, 784, 1047].forEach((f, i) =>
        tone(f, i * 0.13, 0.3, "triangle", 0.28),
      );
      [784, 1047, 1319].forEach((f, i) =>
        tone(f, 0.6 + i * 0.1, 0.45, "sine", 0.2),
      );
    },
  };
  // Unlock audio on first touch (Android WebView requires a gesture sometimes).
  window.addEventListener("pointerdown", () => audio(), {
    once: true,
    capture: true,
  });

  // Block long-press menus, selection and pinch zoom everywhere.
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("gesturestart", (e) => e.preventDefault());
})();
