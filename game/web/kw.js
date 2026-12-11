// Shared helpers for all games: native bridge, bilingual ElevenLabs voice, sounds, back handling.
// Loaded by every page: <script src="/kw.js"></script>
(function () {
  const native = window.Android || null;
  const kw = (window.kw = {});

  kw.native = !!native;

  // ---- Bilingual pre-recorded ElevenLabs voice + device TTS fallback ----
  let voiceAudio = null;
  let voiceSeq = 0;

  kw.stopVoice = () => {
    voiceSeq++;
    if (voiceAudio) {
      try {
        voiceAudio.pause();
      } catch (e) {}
      voiceAudio = null;
    }
    try {
      native && native.say && native.say(" ");
    } catch (e) {}
  };

  function playMp3(src) {
    return new Promise((resolve) => {
      const a = new Audio(src);
      voiceAudio = a;
      a.onended = () => resolve(true);
      a.onerror = () => resolve(false);
      a.play().catch(() => resolve(false));
    });
  }

  function wait(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // Device TTS (Russian sentence prompts or fallback when mp3 is not recorded yet)
  kw.say = (text) => {
    voiceSeq++;
    if (voiceAudio) {
      try {
        voiceAudio.pause();
      } catch (e) {}
      voiceAudio = null;
    }
    try {
      native && native.say(text);
    } catch (e) {}
  };

  // Speaks a named item/card cleanly in Russian, then in English ("Апельсин" -> "Orange")
  // using ElevenLabs recordings in /games/pictures/voice/{ru,en}/<id>.mp3 (or /voice/...).
  kw.speakWord = async (id, ruText, enText, base = "/games/pictures/voice") => {
    voiceSeq++;
    if (voiceAudio) {
      try {
        voiceAudio.pause();
      } catch (e) {}
      voiceAudio = null;
    }
    const my = voiceSeq;
    const ruOk = id ? await playMp3(base + "/ru/" + id + ".mp3") : false;
    if (my !== voiceSeq) return;
    if (!ruOk && ruText) {
      try {
        native && native.say(ruText);
      } catch (e) {}
      await wait(850);
      if (my !== voiceSeq) return;
    } else if (ruOk) {
      await wait(320);
      if (my !== voiceSeq) return;
    }
    if (id) {
      await playMp3(base + "/en/" + id + ".mp3");
    }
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
  kw.tone = tone;
  kw.slide = slide;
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
    sizzle: () => {
      tone(310, 0, 0.07, "sawtooth", 0.07);
      tone(690, 0.03, 0.06, "triangle", 0.06);
    },
    engine: () => {
      slide(95, 165, 0.25, "sawtooth", 0.16);
      tone(130, 0.12, 0.22, "triangle", 0.14);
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
  // Real sound effects from /sounds/<path>.mp3 (e.g. kw.sfx("animals/dog")). One clip at a time:
  // a new sfx cuts the previous one so fast tapping does not pile up noise.
  const sfxCache = {};
  let sfxNow = null;
  kw.sfx = (name, vol) => {
    let a = sfxCache[name];
    if (!a) {
      a = sfxCache[name] = new Audio("/sounds/" + name + ".mp3");
      a.preload = "auto";
    }
    if (sfxNow && sfxNow !== a && !sfxNow.paused) {
      try {
        sfxNow.pause();
      } catch (e) {}
    }
    sfxNow = a;
    a.volume = vol == null ? 1 : vol;
    try {
      a.currentTime = 0;
    } catch (e) {}
    return a.play().then(
      () => true,
      () => false,
    );
  };
  kw.stopSfx = () => {
    if (sfxNow) {
      try {
        sfxNow.pause();
      } catch (e) {}
    }
  };
  // Preload a list of sfx names (call on game start).
  kw.preloadSfx = (names) =>
    names.forEach((n) => {
      if (!sfxCache[n]) {
        const a = (sfxCache[n] = new Audio("/sounds/" + n + ".mp3"));
        a.preload = "auto";
      }
    });

  // Unlock audio on first touch (Android WebView requires a gesture sometimes).
  window.addEventListener("pointerdown", () => audio(), {
    once: true,
    capture: true,
  });

  // Block long-press menus, selection and pinch zoom everywhere.
  document.addEventListener("contextmenu", (e) => e.preventDefault());
  document.addEventListener("gesturestart", (e) => e.preventDefault());
})();
