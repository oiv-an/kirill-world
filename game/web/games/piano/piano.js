// Toddler piano: 8 colored keys. Modes: 🎹 free notes, 🐶 animal keys, 🎵 known songs (any key plays
// the next note), 🔁 repeat-after-me (Simon) that grows from 1 note to longer phrases.
(function () {
  const $ = (id) => document.getElementById(id);
  const NOTES = [262, 294, 330, 349, 392, 440, 494, 523];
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
  // Real animal recordings (Wikimedia Commons, see sounds/LICENSES.txt); TTS of "Гав" sounded awful.
  const ANIMALS = [
    ["🐶", "dog"],
    ["🐱", "cat"],
    ["🐮", "cow"],
    ["🐸", "frog"],
    ["🐷", "pig"],
    ["🐔", "hen"],
    ["🦆", "duck"],
    ["🐑", "sheep"],
  ];
  const SFX = ANIMALS.map(([, id]) => {
    const a = new Audio("sounds/" + id + ".mp3");
    a.preload = "auto";
    return a;
  });
  function animal(k) {
    SFX.forEach((a) => {
      if (!a.paused) {
        a.pause();
        a.currentTime = 0;
      }
    });
    SFX[k].currentTime = 0;
    SFX[k].play().catch(() => {});
  }
  // Songs as key indexes (C D E F G A B C').
  const SONGS = [
    { emoji: "⭐", notes: [0, 0, 4, 4, 5, 5, 4, 3, 3, 2, 2, 1, 1, 0] }, // Twinkle
    { emoji: "🐑", notes: [2, 1, 0, 1, 2, 2, 2, 1, 1, 1, 2, 4, 4] }, // Mary had a little lamb
    { emoji: "🎄", notes: [4, 2, 2, 4, 2, 2, 4, 3, 2, 1, 0] }, // В лесу родилась ёлочка (simplified)
    { emoji: "🐸", notes: [0, 1, 2, 3, 4, 4, 5, 5, 5, 5, 4] }, // Кузнечик (simplified)
  ];
  const MODES = ["free", "animals", "songs", "simon"];
  const ICON = { free: "🎹", animals: "🐶", songs: "🎵", simon: "🔁" };
  let mode = "free",
    song = 0,
    pos = 0,
    simon = {
      seq: [],
      i: 0,
      busy: false,
      len: parseInt(localStorage.getItem("piano.simon") || "1", 10),
    };

  function play(k, dur) {
    kw.tone(NOTES[k], 0, dur || 0.6, "triangle", 0.32);
    kw.tone(NOTES[k] * 2, 0, (dur || 0.6) * 0.6, "sine", 0.06);
    const key = $("keys").children[k];
    key.classList.remove("hit");
    void key.offsetWidth;
    key.classList.add("hit");
  }

  function bubble(txt) {
    const s = document.createElement("div");
    s.className = "note";
    s.textContent = txt;
    s.style.left = 10 + Math.random() * 75 + "%";
    $("show").appendChild(s);
    setTimeout(() => s.remove(), 1600);
  }

  function press(k) {
    kw.buzz(10);
    if (mode === "free") {
      play(k);
      bubble(["🎵", "🎶", "✨", "⭐"][k % 4]);
    } else if (mode === "animals") {
      bubble(ANIMALS[k][0]);
      animal(k);
    } else if (mode === "songs") {
      // Any key plays the next note of the song: the child "plays" a real tune.
      const s = SONGS[song];
      play(s.notes[pos]);
      bubble(s.emoji);
      pos++;
      if (pos >= s.notes.length) {
        pos = 0;
        setTimeout(() => {
          kw.sound.win();
          song = (song + 1) % SONGS.length;
          showSong();
        }, 700);
      }
    } else simonPress(k);
  }

  // ---------------------------------------------------------------- simon
  function simonNew() {
    simon.seq = [];
    const n = Math.min(6, simon.len);
    const keys = n <= 2 ? [0, 3, 7] : [0, 2, 4, 5, 7];
    for (let i = 0; i < n; i++)
      simon.seq.push(keys[Math.floor(Math.random() * keys.length)]);
    simonShow();
  }
  function simonShow() {
    simon.busy = true;
    simon.i = 0;
    $("show").innerHTML = '<div class="big">👂</div>';
    simon.seq.forEach((k, i) =>
      setTimeout(
        () => {
          play(k, 0.5);
          $("keys").children[k].classList.add("demo");
          setTimeout(() => $("keys").children[k].classList.remove("demo"), 450);
        },
        700 + i * 750,
      ),
    );
    setTimeout(
      () => {
        simon.busy = false;
        $("show").innerHTML = '<div class="big">👆</div>';
      },
      700 + simon.seq.length * 750,
    );
  }
  function simonPress(k) {
    if (simon.busy) return;
    play(k, 0.45);
    if (k !== simon.seq[simon.i]) {
      kw.sound.back();
      // Mistake: replay the same phrase (no punishment).
      setTimeout(simonShow, 700);
      return;
    }
    simon.i++;
    if (simon.i === simon.seq.length) {
      simon.busy = true;
      simon.len = Math.min(6, simon.len + 1);
      localStorage.setItem("piano.simon", String(simon.len));
      $("show").innerHTML = '<div class="big">🌟</div>';
      setTimeout(() => kw.sound.win(), 400);
      setTimeout(simonNew, 2000);
    }
  }

  // ---------------------------------------------------------------- ui
  function showSong() {
    pos = 0;
    $("show").innerHTML = '<div class="big">' + SONGS[song].emoji + "</div>";
  }
  function setMode(m) {
    mode = m;
    [...$("modes").children].forEach((d) =>
      d.classList.toggle("on", d.dataset.m === m),
    );
    [...$("keys").children].forEach((key, k) => {
      key.querySelector("span").textContent =
        m === "animals" ? ANIMALS[k][0] : "";
    });
    $("show").innerHTML = "";
    if (m === "songs") showSong();
    if (m === "simon") simonNew();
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
  COLORS.forEach((c, k) => {
    const key = document.createElement("div");
    key.className = "key";
    key.style.setProperty("--c", c);
    key.innerHTML = "<span></span>";
    key.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      press(k);
    });
    $("keys").appendChild(key);
  });

  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };
  setMode("free");

  window.piano = {
    setMode,
    press,
    get state() {
      return {
        mode,
        song,
        pos,
        simon: { len: simon.len, seq: simon.seq, i: simon.i, busy: simon.busy },
      };
    },
  };
})();
