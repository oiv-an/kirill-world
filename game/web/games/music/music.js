// «Музыка»: 🎺 instruments (real sample /sounds/instruments/<id>.mp3 if present, else synth phrase,
// then Mariia names it: voice id mus-<id>), 🎹 small keys with instrument choice,
// ✨ magic: auto beat + chords; every tap adds a pentatonic note snapped to the beat -> always nice.
(function () {
  const $ = (id) => document.getElementById(id);
  // [id, emoji, ru, en, bg, synth kind]
  const INSTRUMENTS = [
    ["drum", "🥁", "Барабан", "Drum", "#ffe0dc", "drum"],
    ["tambourine", "🪘", "Бубен", "Tambourine", "#fff1c9", "tambourine"],
    ["xylophone", "🎼", "Ксилофон", "Xylophone", "#e3f6ea", "xylophone"],
    ["guitar", "🎸", "Гитара", "Guitar", "#ffe4c4", "guitar"],
    ["trumpet", "🎺", "Труба", "Trumpet", "#fff3b0", "trumpet"],
    ["violin", "🎻", "Скрипка", "Violin", "#f3e3cf", "violin"],
    ["flute", "🪈", "Флейта", "Flute", "#e3f0ff", "flute"],
    ["bells", "🔔", "Колокольчики", "Bells", "#f3e0ff", "bells"],
    ["maracas", "🪇", "Маракасы", "Maracas", "#ffd6e7", "maracas"],
    ["harmonica", "🎵", "Гармошка", "Harmonica", "#e6f4d7", "harmonica"],
    ["piano", "🎹", "Пианино", "Piano", "#e8e6ff", "piano"],
  ];
  const KEY_INST = [
    ["piano", "🎹"],
    ["xylophone", "🎼"],
    ["guitar", "🎸"],
    ["flute", "🪈"],
    ["bells", "🔔"],
    ["trumpet", "🎺"],
    ["violin", "🎻"],
  ];
  const C4 = 261.63;
  const hz = (semi) => C4 * Math.pow(2, semi / 12);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];
  const COLORS = [
    "#ff3b30",
    "#ff9500",
    "#ffcc00",
    "#34c759",
    "#5ac8fa",
    "#007aff",
    "#5856d6",
    "#ff2d92",
  ];
  const MODES = ["inst", "keys", "magic"];
  const ICON = { inst: "🎺", keys: "🎹", magic: "✨" };
  let mode = localStorage.getItem("music.mode") || "inst";
  if (!ICON[mode]) mode = "inst";
  let keyInst = localStorage.getItem("music.keyInst") || "piano";
  const hasMp3 = {};
  let nameTimer = 0;

  // ---------------------------------------------------------------- instruments
  function phrase(kind) {
    const t = synth.now() + 0.02;
    if (kind === "drum") {
      [0, 0.25, 0.5, 0.62, 0.75].forEach((d, i) =>
        synth.drum(i % 2 ? "tom" : "kick", t + d),
      );
      synth.drum("snare", t + 1.0);
      return 1.3;
    }
    if (kind === "tambourine" || kind === "maracas") {
      [0, 0.3, 0.6, 0.75, 0.9].forEach((d) => synth.drum(kind, t + d));
      return 1.2;
    }
    const tune =
      kind === "trumpet"
        ? [0, 4, 7, 12]
        : kind === "bells"
          ? [12, 7, 4, 0]
          : [0, 4, 7, 4, 12];
    const step = kind === "violin" || kind === "flute" ? 0.32 : 0.22;
    tune.forEach((s, i) => synth.note(kind, hz(s), t + i * step));
    return tune.length * step + 0.6;
  }
  function playInstrument(it, card) {
    clearTimeout(nameTimer);
    kw.stopVoice();
    kw.stopSfx();
    card.classList.remove("play");
    void card.offsetWidth;
    card.classList.add("play");
    const name = () => kw.speakWord("mus-" + it[0], it[2], it[3]);
    if (hasMp3[it[0]]) {
      kw.sfx("instruments/" + it[0]);
      nameTimer = setTimeout(name, 2600);
    } else nameTimer = setTimeout(name, phrase(it[5]) * 1000 + 150);
  }
  function showInst() {
    const g = document.createElement("div");
    g.className = "inst-grid";
    for (const it of INSTRUMENTS) {
      const c = document.createElement("div");
      c.className = "inst";
      c.style.setProperty("--c", it[4]);
      c.textContent = it[1];
      c.onpointerdown = (e) => {
        e.preventDefault();
        kw.buzz(10);
        playInstrument(it, c);
      };
      g.appendChild(c);
      if (hasMp3[it[0]] === undefined)
        fetch("/sounds/instruments/" + it[0] + ".mp3", { method: "HEAD" })
          .then((r) => (hasMp3[it[0]] = r.ok))
          .catch(() => (hasMp3[it[0]] = false));
    }
    $("stage").appendChild(g);
  }

  // ---------------------------------------------------------------- small keys
  function showKeys() {
    const bar = document.createElement("div");
    bar.className = "pick";
    for (const [id, em] of KEY_INST) {
      const b = document.createElement("div");
      b.className = "pk" + (id === keyInst ? " on" : "");
      b.textContent = em;
      b.onclick = () => {
        keyInst = id;
        localStorage.setItem("music.keyInst", id);
        [...bar.children].forEach((x) => x.classList.toggle("on", x === b));
        synth.note(id, hz(7));
      };
      bar.appendChild(b);
    }
    const keys = document.createElement("div");
    keys.className = "mkeys";
    MAJOR.forEach((s, k) => {
      const key = document.createElement("div");
      key.className = "mkey";
      key.style.setProperty("--c", COLORS[k]);
      key.onpointerdown = (e) => {
        e.preventDefault();
        kw.buzz(8);
        synth.note(keyInst, hz(s));
        key.classList.remove("hit");
        void key.offsetWidth;
        key.classList.add("hit");
        float(key.getBoundingClientRect(), ["🎵", "🎶", "⭐", "✨"][k % 4]);
      };
      keys.appendChild(key);
    });
    $("stage").append(bar, keys);
  }

  // ---------------------------------------------------------------- magic
  // C major pentatonic over C - Am - F - G; taps walk the scale so it sounds like a melody.
  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21];
  const CHORDS = [
    [-12, -8, -5],
    [-15, -12, -8],
    [-19, -15, -12],
    [-17, -13, -10],
  ];
  const BPM = 100,
    EIGHTH = 60 / BPM / 2;
  let magic = null;
  function magicStart() {
    const m = (magic = {
      step: 0,
      next: synth.now() + 0.1,
      queue: [],
      idx: 4,
      timer: 0,
    });
    m.timer = setInterval(() => {
      while (m.next < synth.now() + 0.12) {
        const s = m.step % 32,
          t = m.next;
        if (s % 8 === 0) synth.pad(CHORDS[s / 8].map(hz), t, EIGHTH * 8, 1);
        if (s % 4 === 0) synth.drum("kick", t, 0.55);
        if (s % 4 === 2) synth.drum("snare", t, 0.35);
        synth.drum("hat", t, s % 2 ? 0.4 : 0.7);
        const n = m.queue.shift();
        if (n) {
          synth.note(n.inst, hz(PENTA[n.i]), t, 0.9);
          setTimeout(() => flash(n.el), Math.max(0, (t - synth.now()) * 1000));
        }
        m.step++;
        m.next += EIGHTH;
      }
    }, 25);
  }
  function magicStop() {
    if (magic) clearInterval(magic.timer);
    magic = null;
  }
  function flash(el) {
    if (!el) return;
    el.classList.remove("hit");
    void el.offsetWidth;
    el.classList.add("hit");
  }
  function showMagic() {
    const box = document.createElement("div");
    box.className = "magic";
    const insts = ["bells", "xylophone", "piano", "flute", "guitar", "bells"];
    const ems = ["⭐", "🌙", "🌈", "🦋", "🌸", "🎈"];
    for (let i = 0; i < 6; i++) {
      const p = document.createElement("div");
      p.className = "mpad";
      p.style.setProperty("--c", COLORS[i + 1]);
      p.textContent = ems[i];
      p.onpointerdown = (e) => {
        e.preventDefault();
        if (!magic) return;
        kw.buzz(8);
        // Wander up/down the scale; the pad's height nudges direction.
        const dir = i < 3 ? 1 : -1;
        magic.idx = Math.max(
          0,
          Math.min(
            PENTA.length - 1,
            magic.idx + dir * (1 + Math.floor(Math.random() * 2)),
          ),
        );
        if (magic.idx === 0 || magic.idx === PENTA.length - 1) magic.idx = 4;
        if (magic.queue.length < 3)
          magic.queue.push({ i: magic.idx, inst: insts[i], el: p });
        float(p.getBoundingClientRect(), ems[i]);
      };
      box.appendChild(p);
    }
    $("stage").appendChild(box);
    magicStart();
  }

  // ---------------------------------------------------------------- ui
  function float(r, em) {
    const s = document.createElement("div");
    s.className = "fly";
    s.textContent = em;
    s.style.left = r.left + r.width / 2 + "px";
    s.style.top = r.top + r.height * 0.3 + "px";
    document.body.appendChild(s);
    setTimeout(() => s.remove(), 1400);
  }
  function setMode(m) {
    mode = m;
    localStorage.setItem("music.mode", m);
    magicStop();
    clearTimeout(nameTimer);
    kw.stopVoice();
    [...$("modes").children].forEach((d) =>
      d.classList.toggle("on", d.dataset.m === m),
    );
    $("stage").innerHTML = "";
    if (m === "inst") showInst();
    else if (m === "keys") showKeys();
    else showMagic();
  }
  for (const m of MODES) {
    const d = document.createElement("div");
    d.className = "mode";
    d.dataset.m = m;
    d.textContent = ICON[m];
    d.onclick = () => {
      kw.sound.tap();
      setMode(m);
    };
    $("modes").appendChild(d);
  }
  const leave = () => {
    magicStop();
    kw.stopVoice();
    location.href = "/";
  };
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    leave();
  };
  kw.onBack = () => {
    leave();
    return true;
  };
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) magicStop();
    else if (mode === "magic" && !magic) magicStart();
  });
  setMode(mode);

  window.music = {
    setMode,
    INSTRUMENTS,
    get state() {
      return {
        mode,
        keyInst,
        magic: !!magic,
        step: magic && magic.step,
        hasMp3,
      };
    },
  };
})();
