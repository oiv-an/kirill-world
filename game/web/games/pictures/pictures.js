// Picture collection (web version of the old native screen), with a home button and voice.
// Data: window.CATALOG from /catalog.js (built by build-catalog.js, bundled in the APK).
// Voice: voice/<lang>/<item-id>.mp3 if present (pre-recorded), otherwise device TTS (Russian).
(function () {
  const $ = (id) => document.getElementById(id);
  const themes = window.CATALOG || [];
  const VOICE = { langs: [], gap: 350 }; // filled from voice.json when recordings exist
  let theme = -1,
    index = 0,
    downX = 0,
    downY = 0,
    busy = false;
  let audio = null,
    seq = 0;

  const posKey = (t) => "pictures.pos." + t.id;

  // ---------------------------------------------------------------- voice
  function stopVoice() {
    seq++;
    if (audio) {
      audio.pause();
      audio = null;
    }
  }
  // Resolves true when played, false when the file is missing/failed.
  function playFile(src) {
    return new Promise((resolve) => {
      const a = new Audio(src);
      audio = a;
      a.onended = () => resolve(true);
      a.onerror = () => resolve(false);
      a.play().catch(() => resolve(false));
    });
  }
  async function speak(id, ruText) {
    stopVoice();
    const my = seq;
    if (!VOICE.langs.length) {
      kw.say(ruText);
      return;
    }
    for (const lang of VOICE.langs) {
      if (my !== seq) return;
      const ok = await playFile("voice/" + lang + "/" + id + ".mp3");
      if (!ok && lang === "ru") {
        // Not recorded yet: device voice for Russian.
        kw.say(ruText);
        await new Promise((r) => setTimeout(r, 900));
      }
      if (ok) await new Promise((r) => setTimeout(r, VOICE.gap));
    }
  }

  // ---------------------------------------------------------------- theme list
  function showThemes() {
    theme = -1;
    stopVoice();
    $("viewer").hidden = true;
    $("themes").hidden = false;
    const grid = $("themeGrid");
    if (grid.children.length) return;
    themes.forEach((t, i) => {
      const d = document.createElement("div");
      d.className = "theme";
      d.innerHTML = '<div class="img"></div><div class="t"></div>';
      d.querySelector(".img").style.backgroundImage =
        "url('/" + t.items[0].image + "')";
      d.querySelector(".t").textContent = t.title;
      d.onclick = () => {
        kw.sound.tap();
        openTheme(i);
      };
      grid.appendChild(d);
    });
  }

  function openTheme(i) {
    theme = i;
    const t = themes[i];
    index = Math.min(
      Number(localStorage.getItem(posKey(t)) || 0),
      t.items.length - 1,
    );
    $("themes").hidden = true;
    $("viewer").hidden = false;
    speak(t.id, t.title);
    show(0, true);
  }

  // ---------------------------------------------------------------- viewer
  function show(dir, silent) {
    const t = themes[theme],
      it = t.items[index];
    localStorage.setItem(posKey(t), index);
    const img = $("pic");
    const apply = () => {
      img.src = "/" + it.image;
      $("name").textContent = it.title;
      $("say").textContent = it.say || "";
      $("count").textContent = index + 1 + " / " + t.items.length;
      img.className = "";
      // Preload neighbours for smooth swiping.
      for (const k of [1, -1])
        new Image().src =
          "/" + t.items[(index + k + t.items.length) % t.items.length].image;
    };
    if (!dir) apply();
    else {
      busy = true;
      img.className = dir > 0 ? "out-left" : "out-right";
      setTimeout(() => {
        apply();
        busy = false;
      }, 180);
    }
    if (!silent) speak(it.id, it.title);
    else
      setTimeout(() => {
        if (theme >= 0 && themes[theme].items[index] === it)
          speak(it.id, it.title);
      }, 1100);
  }

  function move(d) {
    if (busy || theme < 0) return;
    const n = themes[theme].items.length;
    index = (index + d + n) % n;
    kw.sound.tap();
    show(d);
  }

  const stage = $("stage");
  stage.addEventListener("pointerdown", (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  stage.addEventListener("pointerup", (e) => {
    const dx = e.clientX - downX,
      dy = e.clientY - downY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5)
      move(dx < 0 ? 1 : -1);
    else if (theme >= 0) {
      const it = themes[theme].items[index];
      speak(it.id, it.title);
    } // tap = repeat the word
  });
  $("prev").onclick = () => move(-1);
  $("next").onclick = () => move(1);

  // Home button: from a picture → theme list, from the list → games hub.
  kw.onBack = () => {
    if (theme >= 0) {
      showThemes();
      return true;
    }
    location.href = "/";
    return true;
  };
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    kw.onBack();
  };

  fetch("voice/voice.json", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))
    .then((v) => Object.assign(VOICE, v))
    .finally(showThemes);

  window.pictures = {
    get theme() {
      return theme;
    },
    get index() {
      return index;
    },
    open: openTheme,
    move,
  };
})();
