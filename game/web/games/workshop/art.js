// Vector art for the workshop: ingredients (whole + sliced), tools and finished dishes.
// Every drawing is SVG markup centred at (0,0), roughly within -45..45 units.
(() => {
  "use strict";
  const WS = (window.WS = window.WS || {});
  const NS = "http://www.w3.org/2000/svg";

  WS.el = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.append(n);
    return n;
  };
  // Group with markup, positioned/scaled/rotated.
  WS.put = (parent, markup, x, y, s = 1, r = 0) => {
    const g = WS.el("g", {}, parent);
    g.innerHTML = markup;
    WS.move(g, x, y, s, r);
    return g;
  };
  WS.move = (g, x, y, s = 1, r = 0) => {
    g.setAttribute(
      "transform",
      `translate(${x} ${y}) rotate(${r}) scale(${s})`,
    );
    g._x = x;
    g._y = y;
    g._s = s;
    g._r = r;
  };
  // Standalone <svg> for HTML buttons/cards.
  WS.icon = (markup, view = "-50 -50 100 100") =>
    `<svg viewBox="${view}" xmlns="${NS}">${markup}</svg>`;

  const shine = (x, y, rx = 7, ry = 4) =>
    `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" opacity=".45" transform="rotate(-30 ${x} ${y})"/>`;
  const leafTop = (y) =>
    `<path d="M0 ${y} l-10 -9 l7 2 l3 -9 l3 9 l7 -2z" fill="#3c9a3a" stroke="#2a7a2a" stroke-width="2"/>`;

  // ---- whole ingredients
  const WHOLE = {
    cucumber: `<rect x="-42" y="-14" width="84" height="28" rx="14" fill="#4caf50" stroke="#2e7d32" stroke-width="3" transform="rotate(-18)"/>
      <g fill="#a5d6a7" transform="rotate(-18)"><circle cx="-20" cy="-4" r="2.5"/><circle cx="0" cy="4" r="2.5"/><circle cx="20" cy="-3" r="2.5"/><circle cx="30" cy="5" r="2"/></g>${shine(-14, -12, 12, 3)}`,
    tomato: `<circle r="34" fill="#e53935" stroke="#b71c1c" stroke-width="3"/>${shine(-12, -12, 9, 5)}${leafTop(-30)}`,
    leaf: `<path d="M0 40 C-40 20 -44 -20 -10 -40 C0 -30 10 -44 20 -36 C44 -16 40 24 0 40z" fill="#7cc75a" stroke="#4e9a35" stroke-width="3"/>
      <path d="M0 38 V-30 M0 10 L-18 -8 M0 0 L16 -14 M0 22 L18 6 M0 -14 L-14 -26" stroke="#c5e8a8" stroke-width="3" fill="none"/>`,
    carrot: `<path d="M-10 -26 L10 -26 L2 42 Q0 46 -2 42z" fill="#fb8c00" stroke="#e65100" stroke-width="3" stroke-linejoin="round"/>
      <path d="M-4 -12 h7 M-3 4 h6 M-2 20 h4" stroke="#e65100" stroke-width="2"/>
      <path d="M0 -26 l-12 -16 M0 -26 l0 -20 M0 -26 l12 -16" stroke="#43a047" stroke-width="5" stroke-linecap="round"/>`,
    potato: `<ellipse rx="40" ry="28" fill="#c8a165" stroke="#8d6e3f" stroke-width="3"/>
      <g fill="#8d6e3f"><circle cx="-16" cy="-8" r="3"/><circle cx="12" cy="6" r="3"/><circle cx="20" cy="-12" r="2.5"/><circle cx="-6" cy="14" r="2.5"/></g>`,
    broccoli: `<path d="M-8 6 L-10 40 H10 L8 6z" fill="#9ccc65" stroke="#558b2f" stroke-width="3"/>
      <g fill="#43a047" stroke="#2e7d32" stroke-width="3"><circle cx="-20" cy="-8" r="16"/><circle cx="20" cy="-8" r="16"/><circle cx="0" cy="-22" r="18"/><circle cx="0" cy="2" r="14"/></g>`,
    cheese: `<path d="M-40 22 L40 22 L40 -6 L-40 -26z" fill="#fdd835" stroke="#f9a825" stroke-width="3" stroke-linejoin="round"/>
      <path d="M-40 -26 L40 -6" stroke="#fff59d" stroke-width="3"/>
      <g fill="#f9a825"><circle cx="-18" cy="4" r="6"/><circle cx="14" cy="10" r="4"/><circle cx="24" cy="-2" r="3"/></g>`,
    orange: `<circle r="34" fill="#fb8c00" stroke="#e65100" stroke-width="3"/><g fill="#ffb74d"><circle cx="-10" cy="6" r="1.8"/><circle cx="8" cy="12" r="1.8"/><circle cx="14" cy="-6" r="1.8"/><circle cx="-4" cy="-14" r="1.8"/></g>${shine(-12, -14, 8, 4)}<path d="M0 -34 l6 -8" stroke="#2e7d32" stroke-width="4" stroke-linecap="round"/>`,
    dough: `<ellipse rx="44" ry="26" fill="#f3dcae" stroke="#c9a46a" stroke-width="3"/><ellipse cx="-10" cy="-6" rx="14" ry="6" fill="#fbecd0"/>`,
    milk: `<path d="M-22 -40 H22 L18 40 H-18z" fill="#e3f2fd" stroke="#90a4ae" stroke-width="3"/><path d="M-20 -18 H20 L17 38 H-17z" fill="#fff"/>${shine(-10, 0, 3, 14)}`,
    egg: `<path d="M0 -38 C24 -38 32 6 30 16 C28 34 14 40 0 40 C-14 40 -28 34 -30 16 C-32 6 -24 -38 0 -38z" fill="#fffaf0" stroke="#d7c4a3" stroke-width="3"/>${shine(-10, -14, 6, 9)}`,
    flour: `<path d="M-30 -30 Q0 -42 30 -30 L34 38 H-34z" fill="#f5f5f0" stroke="#bdb6a6" stroke-width="3"/><path d="M-12 0 q12 -18 24 0 q-12 18 -24 0z" fill="#e6c86e"/><path d="M0 -16 V18" stroke="#c9a94a" stroke-width="2"/>`,
    berry: `<path d="M0 36 C-30 10 -32 -18 -14 -24 C-6 -26 0 -22 0 -22 C0 -22 6 -26 14 -24 C32 -18 30 10 0 36z" fill="#e53950" stroke="#b0203a" stroke-width="3"/>
      <g fill="#ffe082"><circle cx="-10" cy="-6" r="1.8"/><circle cx="8" cy="-4" r="1.8"/><circle cx="0" cy="8" r="1.8"/><circle cx="-6" cy="18" r="1.6"/><circle cx="10" cy="14" r="1.6"/></g>
      <path d="M-14 -24 l14 -10 l14 10 l-14 -2z" fill="#43a047"/>`,
    banana: `<path d="M-38 -14 C-30 30 30 34 40 -6 C30 14 -20 18 -30 -18z" fill="#ffe14d" stroke="#d4a90c" stroke-width="3"/>`,
    bread: `<path d="M-36 34 V-10 C-44 -34 -14 -40 0 -32 C14 -40 44 -34 36 -10 V34z" fill="#e0a45c" stroke="#a8692a" stroke-width="3"/><path d="M-26 28 V-8 C-32 -26 -10 -30 0 -22 C10 -30 32 -26 26 -8 V28z" fill="#fbe3b5"/>`,
    apple: `<path d="M0 -24 C20 -38 40 -20 34 6 C30 30 12 38 0 32 C-12 38 -30 30 -34 6 C-40 -20 -20 -38 0 -24z" fill="#e53935" stroke="#b71c1c" stroke-width="3"/><path d="M0 -24 q2 -12 8 -16" stroke="#6d4c41" stroke-width="4" fill="none"/><path d="M6 -32 q14 -8 18 2 q-12 4 -18 -2z" fill="#43a047"/>${shine(-14, -8, 6, 9)}`,
    pear: `<path d="M0 -36 C12 -36 12 -14 20 -4 C34 12 28 38 0 38 C-28 38 -34 12 -20 -4 C-12 -14 -12 -36 0 -36z" fill="#c0ca33" stroke="#8a9a1c" stroke-width="3"/><path d="M0 -36 l2 -8" stroke="#6d4c41" stroke-width="4"/>`,
    cell: `<rect x="-16" y="-34" width="32" height="68" rx="6" fill="#37474f" stroke="#263238" stroke-width="3"/><rect x="-16" y="-34" width="32" height="24" rx="6" fill="#ffca28"/><rect x="-7" y="-42" width="14" height="9" rx="2" fill="#b0bec5"/><path d="M-6 6 h12 M0 0 v12 M-6 24 h12" stroke="#fff" stroke-width="3"/>`,
    lamp: `<circle cy="-10" r="26" fill="#fff59d" stroke="#f9a825" stroke-width="3"/><path d="M-6 -10 l3 -8 l3 8 l3 -8 l3 8" stroke="#f57f17" stroke-width="2" fill="none" transform="translate(-3 2)"/><rect x="-12" y="14" width="24" height="22" rx="3" fill="#b0bec5" stroke="#78909c" stroke-width="3"/><path d="M-12 22 h24 M-12 29 h24" stroke="#78909c" stroke-width="2"/>`,
    wheel: `<circle r="38" fill="#263238"/><circle r="22" fill="#b0bec5" stroke="#78909c" stroke-width="3"/><circle r="6" fill="#607d8b"/><g fill="#78909c"><circle cx="0" cy="-13" r="3"/><circle cx="12" cy="4" r="3"/><circle cx="-12" cy="4" r="3"/></g>`,
    board: `<rect x="-46" y="-12" width="92" height="24" rx="3" fill="#c48a4f" stroke="#8d5a2b" stroke-width="3"/><path d="M-36 -2 q20 -6 40 0 t30 2" stroke="#8d5a2b" stroke-width="2" fill="none"/>`,
    book: `<rect x="-28" y="-36" width="56" height="72" rx="4" fill="#e53935" stroke="#b71c1c" stroke-width="3"/><rect x="-28" y="-36" width="10" height="72" fill="#b71c1c"/><rect x="-8" y="-20" width="28" height="10" rx="2" fill="#ffcdd2"/>`,
    tile: `<rect x="-30" y="-30" width="60" height="60" rx="6" fill="#42a5f5" stroke="#1e6fb8" stroke-width="3"/>${shine(-12, -14, 10, 4)}`,
    star: `<path d="M0 -38 L11 -12 L38 -11 L17 6 L24 34 L0 18 L-24 34 L-17 6 L-38 -11 L-11 -12z" fill="#ffd54f" stroke="#f9a825" stroke-width="3" stroke-linejoin="round"/>`,
    brush: `<rect x="-5" y="-40" width="10" height="50" rx="4" fill="#8d5a2b"/><rect x="-7" y="8" width="14" height="10" fill="#b0bec5"/><path d="M-8 18 Q0 46 8 18z" fill="#e53935"/>`,
    soap: `<rect x="-34" y="-20" width="68" height="40" rx="14" fill="#f8bbd0" stroke="#d81b60" stroke-width="3"/>${shine(-12, -8, 14, 4)}<circle cx="26" cy="-26" r="7" fill="#e1f5fe" stroke="#81d4fa" stroke-width="2"/>`,
    sponge: `<rect x="-36" y="-22" width="72" height="44" rx="8" fill="#ffee58" stroke="#f9a825" stroke-width="3"/><rect x="-36" y="-22" width="72" height="14" rx="6" fill="#66bb6a"/><g fill="#f9a825"><circle cx="-18" cy="6" r="3"/><circle cx="4" cy="12" r="3"/><circle cx="20" cy="4" r="3"/></g>`,
    water: `<path d="M-30 -10 H20 L34 -26 L38 -22 L26 -2 V34 H-30z" fill="#4fc3f7" stroke="#0288d1" stroke-width="3" stroke-linejoin="round"/><path d="M-30 4 q-16 0 -16 14 q0 14 16 14" stroke="#0288d1" stroke-width="5" fill="none"/>`,
    seed: `<ellipse rx="20" ry="28" fill="#6d4c41" stroke="#3e2723" stroke-width="3"/><path d="M0 -24 V24" stroke="#a1887f" stroke-width="3"/>`,
    flag: `<path d="M-24 40 V-40" stroke="#5d4037" stroke-width="5"/><path d="M-22 -38 H30 L22 -22 L30 -6 H-22z" fill="#e53935"/><path d="M-12 -38 v32 M0 -38 v32 M12 -38 v32" stroke="#fff" stroke-width="3" opacity=".7"/>`,
  };

  // ---- sliced pieces (one small piece; the drop step places several)
  const SLICED = {
    cucumber: `<circle r="15" fill="#4caf50"/><circle r="12" fill="#dcedc8"/><g fill="#9ccc65"><circle cx="-4" cy="-3" r="2"/><circle cx="4" cy="-3" r="2"/><circle cx="0" cy="4" r="2"/></g>`,
    tomato: `<circle r="15" fill="#e53935"/><circle r="11" fill="#ef6c60"/><g fill="#ffe0b2"><circle cx="-5" cy="0" r="2.2"/><circle cx="5" cy="0" r="2.2"/><circle cx="0" cy="-5" r="2.2"/><circle cx="0" cy="5" r="2.2"/></g>`,
    leaf: `<path d="M0 16 C-18 8 -18 -10 -4 -16 C2 -12 8 -18 12 -12 C20 -4 16 10 0 16z" fill="#7cc75a" stroke="#4e9a35" stroke-width="2"/>`,
    carrot: `<circle r="13" fill="#fb8c00" stroke="#e65100" stroke-width="2"/><circle r="5" fill="#ffb74d"/>`,
    potato: `<rect x="-11" y="-11" width="22" height="22" rx="4" fill="#fff3c4" stroke="#d9b65e" stroke-width="2"/>`,
    broccoli: `<path d="M-3 2 v12 h6 v-12z" fill="#9ccc65"/><circle cx="-6" cy="-4" r="8" fill="#43a047"/><circle cx="6" cy="-4" r="8" fill="#43a047"/><circle cy="-9" r="8" fill="#4caf50"/>`,
    cheese: `<rect x="-16" y="-12" width="32" height="24" rx="3" fill="#fdd835" stroke="#f9a825" stroke-width="2"/><circle cx="-5" cy="-2" r="3" fill="#f9a825"/><circle cx="7" cy="4" r="2" fill="#f9a825"/>`,
    orange: `<circle r="30" fill="#fb8c00" stroke="#e65100" stroke-width="3"/><circle r="25" fill="#ffcc80"/><g stroke="#fff3e0" stroke-width="2.5">${[0, 45, 90, 135].map((a) => `<path d="M0 0 L0 -25" transform="rotate(${a})"/><path d="M0 0 L0 25" transform="rotate(${a})"/>`).join("")}</g><circle r="4" fill="#fff3e0"/>`,
    milk: `<ellipse rx="18" ry="8" fill="#fff" opacity=".9"/>`,
    egg: `<ellipse rx="18" ry="13" fill="#fffde7"/><circle r="8" fill="#ffb300"/>`,
    flour: `<ellipse rx="20" ry="9" fill="#fafafa" stroke="#e0e0e0" stroke-width="2"/>`,
  };

  WS.item = (id, sliced = false) => (sliced && SLICED[id]) || WHOLE[id] || "";
  WS.hasArt = (id) => !!WHOLE[id];
  WS.sliced = (id) => SLICED[id] || WHOLE[id] || "";
})();
