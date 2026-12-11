// Busy board with boards from very simple to harder. A board unlocks the next one
// once every widget on it has been made to work. Progress is kept in localStorage.
(function () {
  const $ = (id) => document.getElementById(id);
  const B = [
    // 1: three big buttons — pure cause and effect.
    {
      icon: "🔴",
      items: [
        ["button", { color: "#ff3b30", emoji: "🐶", note: 0 }],
        ["button", { color: "#ffcc00", emoji: "🐱", note: 2 }],
        ["button", { color: "#34c759", emoji: "🐸", note: 4 }],
      ],
    },
    // 2: six buttons + lamps.
    {
      icon: "💡",
      items: [
        ["button", { color: "#007aff", emoji: "🚗", note: 0 }],
        ["button", { color: "#ff9500", emoji: "🚜", note: 2 }],
        ["button", { color: "#af52de", emoji: "🚀", note: 4 }],
        ["lamp", { color: "#ffd60a", emoji: "💡" }],
        ["lamp", { color: "#ff2d55", emoji: "🚨" }],
        ["lamp", { color: "#5ac8fa", emoji: "⭐" }],
      ],
    },
    // 3: sliders and dials (drag / rotate).
    {
      icon: "🎚️",
      items: [
        ["slider", { color: "#ff3b30", emoji: "🎈" }],
        ["slider", { color: "#34c759", emoji: "🐛" }],
        ["dial", { color: "#ffcc00", emoji: "🌀" }],
        ["dial", { color: "#5ac8fa", emoji: "🎡" }],
        ["lamp", { color: "#ffd60a", emoji: "💡" }],
      ],
    },
    // 4: doors with bolts (two-step action).
    {
      icon: "🚪",
      items: [
        ["door", { color: "#ff9500", emoji: "🐶", sfx: "animals/dog" }],
        ["door", { color: "#34c759", emoji: "🐸", sfx: "animals/frog" }],
        ["door", { color: "#007aff", emoji: "🐟", sfx: "bubbles" }],
        ["door", { color: "#ff2d92", emoji: "🐱", sfx: "animals/cat" }],
        ["button", { color: "#ffcc00", emoji: "🔔", note: 7 }],
      ],
    },
    // 5: machines — crank and rocket with two safety switches.
    {
      icon: "🚀",
      items: [
        ["rocket", {}],
        ["crank", { emoji: "🚗" }],
        ["dial", { color: "#af52de", emoji: "🎡" }],
        ["lamp", { color: "#ff2d55", emoji: "🚨" }],
        ["lamp", { color: "#34c759", emoji: "🚦" }],
      ],
    },
    // 6: everything together.
    {
      icon: "🧰",
      items: [
        ["rocket", {}],
        ["crank", { emoji: "🚜" }],
        ["door", { color: "#ff9500", emoji: "🐮", sfx: "animals/cow" }],
        ["door", { color: "#5ac8fa", emoji: "🐷", sfx: "animals/pig" }],
        ["slider", { color: "#ffcc00", emoji: "🐝" }],
        ["dial", { color: "#34c759", emoji: "🌀" }],
        ["button", { color: "#ff3b30", emoji: "🥁", note: 0 }],
        ["lamp", { color: "#ffd60a", emoji: "💡" }],
      ],
    },
  ];

  let open = Math.max(
    1,
    parseInt(localStorage.getItem("busy.open") || "1", 10),
  );
  let cur = 0;

  function tabs() {
    const t = $("boards");
    t.innerHTML = "";
    B.forEach((b, i) => {
      const d = document.createElement("div");
      d.className =
        "bt" + (i === cur ? " on" : "") + (i >= open ? " locked" : "");
      d.textContent = i >= open ? "🔒" : b.icon;
      d.onclick = () => {
        if (i >= open) return kw.sound.back();
        kw.sound.tap();
        show(i);
      };
      t.appendChild(d);
    });
  }

  function show(i) {
    cur = i;
    const box = $("board");
    box.innerHTML = "";
    box.className = "n" + B[i].items.length;
    const left = new Set(B[i].items.map((_, k) => k));
    B[i].items.forEach(([type, o], k) => {
      const cell = document.createElement("div");
      cell.className = "cell";
      box.appendChild(cell);
      window.busyWidgets[type](cell, o, () => {
        left.delete(k);
        cell.classList.add("did");
        if (!left.size) cleared(i);
      });
    });
    tabs();
  }

  // Board fully explored: celebrate and unlock the next one.
  function cleared(i) {
    if (i + 1 < B.length && open <= i + 1) {
      open = i + 2;
      localStorage.setItem("busy.open", String(open));
      setTimeout(() => {
        kw.sound.win();
        tabs();
        const nb = $("boards").children[i + 1];
        if (nb) nb.classList.add("new");
      }, 600);
    }
  }

  $("homeBtn").onclick = () => {
    kw.sound.tap();
    location.href = "/";
  };
  kw.onBack = () => {
    location.href = "/";
    return true;
  };
  show(Math.min(open, B.length) - 1);

  window.busy = {
    show,
    get open() {
      return open;
    },
    set open(v) {
      open = v;
      localStorage.setItem("busy.open", String(v));
      tabs();
    },
  };
})();
