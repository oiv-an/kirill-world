// "Learn": 🔢 counting (tap each object, voice counts; N grows 1 -> 10), 🔤 letters (RU and EN
// alphabet cards with a picture word), 📖 stories (voiced picture tales, tap to turn the page).
(function () {
  const $ = (id) => document.getElementById(id);
  let D = null,
    mode = "count";
  const MODES = { count: "🔢", letters: "🔤", abc: "🔠", stories: "📖" };
  const stage = $("stage");
  const VB = "/games/pictures/voice";

  // Plays one RU mp3 (or EN mp3) by id; falls back to device TTS for RU.
  function voice(id, ruText, lang) {
    if (lang === "en") return kw.speakWord(id, null, null);
    return kw.speakWord(id, ruText, null);
  }

  // ---------------------------------------------------------------- counting
  let cnt = {
    n: Math.max(1, parseInt(localStorage.getItem("learn.count") || "1", 10)),
    k: 0,
  };
  function countRound() {
    const n = Math.min(10, cnt.n);
    cnt.k = 0;
    $("lvl").textContent = "⭐".repeat(Math.min(10, n));
    const thing =
      D.countThings[Math.floor(Math.random() * D.countThings.length)];
    stage.innerHTML =
      '<div class="count-num" id="cnum"></div><div class="count-field" id="cfield"></div>';
    const f = $("cfield");
    for (let i = 0; i < n; i++) {
      const d = document.createElement("div");
      d.className = "obj";
      d.textContent = thing;
      d.style.animationDelay = i * 0.08 + "s";
      d.onpointerdown = () => {
        if (d.classList.contains("on")) return;
        d.classList.add("on");
        cnt.k++;
        const num = D.numbers[cnt.k - 1];
        d.dataset.n = num[0];
        $("cnum").textContent = num[0];
        $("cnum").className = "count-num pop";
        kw.sound.pop();
        kw.speakWord("num-" + num[0], num[1], cnt.k === n ? num[2] : null);
        if (cnt.k === n) {
          cnt.n = Math.min(10, cnt.n + 1);
          localStorage.setItem("learn.count", String(cnt.n));
          setTimeout(() => kw.sound.win(), 1500);
          setTimeout(countRound, 3200);
        }
      };
      f.appendChild(d);
    }
  }

  // ---------------------------------------------------------------- letters
  let li = 0;
  function letterCard(en) {
    const L = D.letters[li];
    const letter = en ? L[3] : L[0],
      word = en ? L[4] : L[1],
      pic = en ? L[5] : L[2];
    $("lvl").textContent = "";
    stage.innerHTML =
      '<div class="letter-card"><div class="nav prev">◀</div>' +
      '<div class="lc"><div class="big-letter">' +
      letter +
      "</div>" +
      '<div class="lpic">' +
      pic +
      '</div><div class="lword"><b>' +
      word.charAt(0) +
      "</b>" +
      word.slice(1) +
      "</div></div>" +
      '<div class="nav next">▶</div></div>';
    const say = () =>
      en
        ? kw.speakWord("ltr-en-" + li, null, null)
        : kw.speakWord("ltr-ru-" + li, L[0] + "! " + L[1], null);
    stage.querySelector(".lc").onclick = () => {
      kw.sound.tap();
      stage.querySelector(".lpic").classList.remove("hop");
      void stage.offsetWidth;
      stage.querySelector(".lpic").classList.add("hop");
      say();
    };
    stage.querySelector(".prev").onclick = () => {
      kw.sound.tap();
      li = (li - 1 + D.letters.length) % D.letters.length;
      letterCard(en);
    };
    stage.querySelector(".next").onclick = () => {
      kw.sound.tap();
      li = (li + 1) % D.letters.length;
      letterCard(en);
    };
    say();
  }

  // ---------------------------------------------------------------- stories
  function storyList() {
    $("lvl").textContent = "";
    stage.innerHTML = '<div class="story-list"></div>';
    for (const st of D.stories) {
      const d = document.createElement("div");
      d.className = "story-btn";
      d.innerHTML =
        '<div class="si">' + st.icon + "</div><div>" + st.title + "</div>";
      d.onclick = () => {
        kw.sound.tap();
        story(st, 0);
      };
      stage.querySelector(".story-list").appendChild(d);
    }
  }
  function story(st, p) {
    const pg = st.pages[p];
    $("lvl").textContent =
      "●".repeat(p + 1) + "○".repeat(st.pages.length - p - 1);
    stage.innerHTML =
      '<div class="page"><div class="scene">' +
      pg[0] +
      '</div><div class="text">' +
      pg[1] +
      "</div>" +
      '<div class="turn">' +
      (p + 1 < st.pages.length ? "▶" : "🏁") +
      "</div></div>";
    voice("st-" + st.id + "-" + p, pg[1]);
    stage.querySelector(".scene").onclick = () =>
      voice("st-" + st.id + "-" + p, pg[1]);
    stage.querySelector(".turn").onclick = () => {
      kw.sound.tap();
      if (p + 1 < st.pages.length) story(st, p + 1);
      else {
        kw.sound.win();
        storyList();
      }
    };
  }

  // ---------------------------------------------------------------- modes
  function setMode(m) {
    mode = m;
    kw.stopVoice && kw.stopVoice();
    [...$("modes").children].forEach((d) =>
      d.classList.toggle("on", d.dataset.m === m),
    );
    if (m === "count") countRound();
    else if (m === "letters") letterCard(false);
    else if (m === "abc") letterCard(true);
    else storyList();
  }
  for (const m in MODES) {
    const d = document.createElement("div");
    d.className = "mode";
    d.dataset.m = m;
    d.textContent = MODES[m];
    d.onclick = () => {
      kw.sound.tap();
      if (m === "abc") li = 0;
      setMode(m);
    };
    $("modes").appendChild(d);
  }
  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };
  fetch("data.json", { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => {
      D = d;
      const want = new URLSearchParams(location.search).get("mode");
      setMode(MODES[want] ? want : "count");
    });

  window.learn = {
    setMode,
    tapAll: () =>
      [...document.querySelectorAll(".obj:not(.on)")].forEach((o) =>
        o.onpointerdown(),
      ),
    get state() {
      return { mode, count: cnt, li };
    },
    story: (i, p) => story(D.stories[i], p || 0),
  };
})();
