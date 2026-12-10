// Containers/targets for the drop and stir steps (drawing plane 600x320) and finished dishes.
// A vessel has a BACK layer, a CONTENTS layer (pieces land here) and a FRONT layer (bowl wall),
// so dropped food is visibly inside the bowl/pot instead of floating next to it.
(() => {
  "use strict";
  const WS = window.WS;

  function bowl(cx, cy, rx, ry, depth, outer, inner, edge) {
    const lip = `M${cx - rx} ${cy} A${rx} ${ry} 0 0 0 ${cx + rx} ${cy}`;
    return {
      back: `<ellipse cx="${cx}" cy="${cy + depth * 0.95}" rx="${rx * 0.75}" ry="${ry * 0.6}" fill="rgba(0,0,0,.12)"/>
        <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${inner}" stroke="${edge}" stroke-width="5"/>`,
      front: `<path d="${lip} Q${cx + rx} ${cy + depth} ${cx} ${cy + depth} Q${cx - rx} ${cy + depth} ${cx - rx} ${cy}z" fill="${outer}" stroke="${edge}" stroke-width="5" stroke-linejoin="round"/>
        <path d="${lip}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5"/>
        <path d="M${cx - rx * 0.7} ${cy + depth * 0.35} Q${cx - rx * 0.55} ${cy + depth * 0.7} ${cx - rx * 0.25} ${cy + depth * 0.8}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="8" stroke-linecap="round"/>`,
      area: [cx, cy + 2, rx * 0.72, ry * 0.5],
      center: [cx, cy],
      radius: [rx, ry],
    };
  }
  const bricks = (() => {
    let s = `<rect x="110" y="30" width="380" height="270" rx="10" fill="#d9825b"/>`;
    for (let r = 0; r < 9; r++)
      for (let c = -1; c < 8; c++) {
        const x = 110 + c * 52 + (r % 2 ? 26 : 0),
          y = 30 + r * 30;
        const x0 = Math.max(112, x + 2),
          x1 = Math.min(488, x + 50);
        if (x1 - x0 > 4)
          s += `<rect x="${x0}" y="${y + 2}" width="${x1 - x0}" height="26" rx="3" fill="#c96b45"/>`;
      }
    return s;
  })();
  const pot = (soil) => ({
    ...bowl(300, 150, 110, 28, 150, "#d9774b", soil, "#a8512c"),
    front: `<path d="M190 150 A110 28 0 0 0 410 150 L380 295 Q300 305 220 295z" fill="#d9774b" stroke="#a8512c" stroke-width="5" stroke-linejoin="round"/><path d="M184 150 A116 30 0 0 0 416 150" fill="none" stroke="#a8512c" stroke-width="12"/>`,
  });
  const carSide = (missingRear) =>
    `<path d="M110 230 V185 Q112 160 150 155 L205 120 Q220 110 250 110 H360 Q385 110 400 125 L440 158 Q490 165 492 190 V230z" fill="#e53935" stroke="#a82020" stroke-width="5" stroke-linejoin="round"/>
     <path d="M225 160 L250 125 H295 V160z M310 160 V125 H355 Q370 125 380 135 L405 160z" fill="#bbdefb" stroke="#a82020" stroke-width="4"/>
     <circle cx="470" cy="190" r="8" fill="#fff59d"/>
     <g transform="translate(400 235)">${WS.item("wheel")}</g>
     ${missingRear ? `<circle cx="205" cy="235" r="40" fill="none" stroke="#5d4037" stroke-width="4" stroke-dasharray="9 8"/><circle cx="205" cy="235" r="6" fill="#455a64"/>` : `<g transform="translate(205 235)">${WS.item("wheel")}</g>`}`;
  WS.carSide = carSide;

  const V = {
    "salad-bowl": bowl(300, 150, 160, 42, 140, "#c98b4f", "#f3e3c7", "#8d5a2b"),
    "batter-bowl": bowl(
      300,
      150,
      150,
      40,
      140,
      "#f4f7fa",
      "#e6eef5",
      "#9fb3c4",
    ),
    "egg-bowl": bowl(300, 150, 150, 40, 140, "#cfe9f7", "#eef7fc", "#7fb3cf"),
    "wash-bucket": bowl(
      300,
      140,
      140,
      36,
      160,
      "#42a5f5",
      "#e3f2fd",
      "#1e6fb8",
    ),
    "wicker-basket": bowl(
      300,
      150,
      150,
      38,
      130,
      "#c99a5b",
      "#8d6a3d",
      "#7b5226",
    ),
    "soup-pot": {
      ...bowl(300, 130, 150, 36, 160, "#b0bec5", "#f2b04a", "#607d8b"),
      front: `<rect x="110" y="150" width="40" height="18" rx="9" fill="#546e7a"/><rect x="450" y="150" width="40" height="18" rx="9" fill="#546e7a"/>
        <path d="M150 130 A150 36 0 0 0 450 130 V275 Q450 295 430 295 H170 Q150 295 150 275z" fill="#b0bec5" stroke="#607d8b" stroke-width="5"/>
        <path d="M150 130 A150 36 0 0 0 450 130" fill="none" stroke="#eceff1" stroke-width="6"/><rect x="175" y="170" width="22" height="100" rx="11" fill="#fff" opacity=".3"/>`,
      area: [300, 132, 110, 18],
    },
    "pizza-dough": {
      back: `<ellipse cx="300" cy="195" rx="200" ry="105" fill="#b07a45"/><ellipse cx="300" cy="185" rx="178" ry="92" fill="#eab36a" stroke="#c0843a" stroke-width="5"/><ellipse cx="300" cy="183" rx="150" ry="75" fill="#d9472b"/>`,
      area: [300, 183, 120, 56],
    },
    "cake-frosting": {
      back: `<ellipse cx="300" cy="270" rx="200" ry="38" fill="#eceff1" stroke="#b0bec5" stroke-width="4"/>
        <path d="M150 150 V250 A150 38 0 0 0 450 250 V150z" fill="#f6d2a5" stroke="#c9945a" stroke-width="5"/>
        <path d="M150 195 A150 38 0 0 0 450 195" fill="none" stroke="#f48fb1" stroke-width="12"/>
        <ellipse cx="300" cy="150" rx="150" ry="38" fill="#fce4ec" stroke="#f48fb1" stroke-width="5"/>`,
      area: [300, 148, 105, 22],
    },
    "bread-base": {
      back: `<g transform="translate(300 180) scale(3.1 2.6)">${WS.item("bread")}</g>`,
      area: [300, 190, 75, 50],
    },
    "sandwich-open": {
      back: `<g transform="translate(300 180) scale(3.1 2.6)">${WS.item("bread")}</g>
        <g transform="translate(270 185) scale(1.6)">${WS.sliced("cheese")}</g><g transform="translate(330 195) scale(1.6)">${WS.sliced("cheese")}</g>
        <g transform="translate(260 160)">${WS.sliced("cucumber")}</g><g transform="translate(320 160)">${WS.sliced("cucumber")}</g><g transform="translate(300 215)">${WS.sliced("cucumber")}</g>`,
      fixed: { bread: [300, 170, 3, 0] },
    },
    "house-frame": {
      back: `<rect x="190" y="130" width="220" height="170" fill="#ffe0b2" stroke="#a1887f" stroke-width="6"/>
        <path d="M170 135 L300 40 L430 135z" fill="#ef5350" stroke="#b71c1c" stroke-width="6" stroke-linejoin="round"/>
        <rect x="275" y="220" width="50" height="80" rx="6" fill="#8d6e63"/><rect x="215" y="165" width="50" height="45" fill="#bbdefb" stroke="#a1887f" stroke-width="4"/><rect x="335" y="165" width="50" height="45" fill="#bbdefb" stroke="#a1887f" stroke-width="4"/>
        <circle cx="300" cy="98" r="28" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="7 6"/>`,
      fixed: { star: [300, 98, 0.75, 0] },
    },
    "brick-wall": {
      back: `${bricks}<rect x="170" y="155" width="260" height="30" rx="4" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="10 8"/>`,
      fixed: { board: [300, 170, 2.8, 0] },
    },
    "wall-shelf": {
      back: `${bricks}<g transform="translate(300 215) scale(2.8 1)">${WS.item("board")}</g><path d="M200 228 v30 h18z M400 228 v30 h-18z" fill="#6d4c41"/>`,
      fixed: { book: [300, 165, 0.85, 0] },
    },
    palette: {
      back: `<path d="M150 170 C150 80 300 50 420 90 C490 115 480 190 430 190 C400 190 400 225 420 245 C430 270 380 290 300 285 C200 280 150 240 150 170z" fill="#f3d9b1" stroke="#b9895a" stroke-width="5"/>
        <circle cx="400" cy="235" r="0" /><ellipse cx="230" cy="140" rx="24" ry="18" fill="#e53935"/><ellipse cx="290" cy="110" rx="24" ry="18" fill="#fdd835"/><ellipse cx="360" cy="115" rx="24" ry="18" fill="#43a047"/><ellipse cx="215" cy="210" rx="24" ry="18" fill="#1e88e5"/><ellipse cx="290" cy="240" rx="24" ry="18" fill="#8e24aa"/>`,
      fixed: { brush: [300, 160, 1.6, -40] },
    },
    "sand-path": {
      back: `<rect x="60" y="40" width="480" height="250" rx="24" fill="#a5d6a7"/><path d="M90 160 H510 V230 H90z" fill="#e2c391" stroke="#c9a56c" stroke-width="4"/>
        ${[190, 300, 410].map((x) => `<rect x="${x - 45}" y="150" width="90" height="90" rx="8" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="9 7"/>`).join("")}`,
      slots: [
        [190, 195, 1.45, 0],
        [300, 195, 1.45, 0],
        [410, 195, 1.45, 0],
      ],
    },
    flashlight: {
      back: `<rect x="130" y="130" width="300" height="80" rx="18" fill="#455a64" stroke="#263238" stroke-width="5"/><rect x="150" y="145" width="230" height="50" rx="10" fill="#cfd8dc"/>
        <path d="M430 120 L500 95 V245 L430 220z" fill="#607d8b" stroke="#263238" stroke-width="5"/>
        <rect x="190" y="150" width="140" height="40" rx="8" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="8 6"/><circle cx="465" cy="170" r="30" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="8 6"/>`,
      fixed: { cell: [260, 170, 0.62, 90], lamp: [465, 172, 0.75, 90] },
    },
    "car-axle": {
      back: `<rect x="60" y="275" width="480" height="14" rx="7" fill="#90a4ae"/>${carSide(true)}`,
      fixed: { wheel: [205, 235, 1.05, 0] },
    },
    "gas-pump": {
      back: `<rect x="230" y="90" width="140" height="200" rx="14" fill="#43a047" stroke="#1b5e20" stroke-width="5"/><rect x="255" y="115" width="90" height="60" rx="8" fill="#e8f5e9"/>
        <path d="M370 150 q50 10 45 70 v40" stroke="#263238" stroke-width="8" fill="none"/><rect x="250" y="290" width="100" height="10" fill="#1b5e20"/>
        <circle cx="300" cy="62" r="26" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="7 6"/>`,
      fixed: { flag: [310, 55, 0.8, 0] },
    },
    "flower-pot": { ...pot("#6d4c41"), fixed: { seed: [300, 150, 0.45, 0] } },
    "flower-sprout": {
      ...pot("#6d4c41"),
      back:
        pot("#6d4c41").back +
        `<path d="M300 150 q-4 -40 0 -60" stroke="#43a047" stroke-width="6" fill="none"/><path d="M300 110 q-30 -14 -34 4 q18 10 34 -4z M300 100 q28 -16 34 0 q-16 12 -34 0z" fill="#66bb6a"/>`,
      fixed: { water: [390, 70, 1.1, -35] },
    },
    "fruit-tree": {
      back: `<rect x="40" y="250" width="520" height="60" rx="20" fill="#8bc34a"/><path d="M285 300 V180 H315 V300z" fill="#795548"/>
        <g fill="#43a047"><circle cx="300" cy="110" r="85"/><circle cx="220" cy="140" r="60"/><circle cx="380" cy="140" r="60"/></g>
        <ellipse cx="300" cy="295" rx="60" ry="12" fill="#5d4037" opacity=".5"/>`,
      fixed: { water: [395, 230, 1.1, -35] },
    },
  };
  V["wicker-basket"].front +=
    `<g stroke="#7b5226" stroke-width="3" opacity=".6">${[0, 1, 2, 3].map((i) => `<path d="M${165 + i * 8} ${175 + i * 25} Q300 ${200 + i * 28} ${435 - i * 8} ${175 + i * 25}" fill="none"/>`).join("")}</g>`;
  V["wash-bucket"].back +=
    `<g fill="#fff">${[230, 270, 310, 350, 380].map((x, i) => `<circle cx="${x}" cy="${130 + (i % 2) * 8}" r="${16 + (i % 3) * 4}"/>`).join("")}</g>`;
  WS.vessels = V;

  // Kitchen "pour" vessels always show the poured/cut form of an ingredient.
  WS.pourVessel = (name) =>
    ["batter-bowl", "egg-bowl", "soup-pot", "salad-bowl"].includes(name);

  // ---- finished dishes for the win card and the oven (viewBox -100 -80 200 160)
  const pieces = (ids, cx, cy, rx, ry, n = 4, s = 0.9) => {
    let out = "",
      k = 0;
    for (let i = 0; i < n; i++)
      for (const id of ids) {
        const a = k * 2.399,
          r = Math.sqrt((k + 0.5) / (n * ids.length));
        out += `<g transform="translate(${cx + Math.cos(a) * rx * r} ${cy + Math.sin(a) * ry * r}) rotate(${k * 37}) scale(${s})">${WS.sliced(id)}</g>`;
        k++;
      }
    return out;
  };
  WS.pieces = pieces;
  const DISH = {
    salad: `<ellipse cx="0" cy="-10" rx="88" ry="24" fill="#f3e3c7" stroke="#8d5a2b" stroke-width="4"/>${pieces(["leaf", "cucumber", "tomato"], 0, -12, 70, 16, 4, 0.75)}<path d="M-88 -10 A88 24 0 0 0 88 -10 Q88 60 0 60 Q-88 60 -88 -10z" fill="#c98b4f" stroke="#8d5a2b" stroke-width="4"/>`,
    pizza: `<ellipse rx="92" ry="56" fill="#eab36a" stroke="#c0843a" stroke-width="4"/><ellipse rx="76" ry="44" fill="#d9472b"/><ellipse rx="70" ry="40" fill="#fdd94f" opacity=".85"/>${pieces(["tomato"], 0, 0, 55, 30, 6, 0.7)}<g stroke="#c0843a" stroke-width="2" opacity=".5"><path d="M-80 0 H80 M0 -50 V50"/></g>`,
    soup: `<ellipse cx="0" cy="-15" rx="85" ry="24" fill="#f2b04a" stroke="#8d6e63" stroke-width="4"/>${pieces(["carrot", "potato", "broccoli"], 0, -16, 62, 14, 3, 0.65)}<path d="M-85 -15 A85 24 0 0 0 85 -15 Q85 55 0 55 Q-85 55 -85 -15z" fill="#fff" stroke="#8d6e63" stroke-width="4"/><g stroke="#bbb" stroke-width="4" fill="none" stroke-linecap="round"><path d="M-30 -45 q-8 -12 0 -24 t0 -24"/><path d="M10 -45 q-8 -12 0 -24 t0 -24"/></g>`,
    "cake-base": `<ellipse cx="0" cy="35" rx="80" ry="20" fill="#d8a066"/><path d="M-80 0 V35 A80 20 0 0 0 80 35 V0z" fill="#e7b073"/><ellipse cx="0" cy="0" rx="80" ry="20" fill="#f0c68d"/>`,
    cake: `<ellipse cx="0" cy="50" rx="95" ry="20" fill="#eceff1"/><path d="M-80 -5 V40 A80 20 0 0 0 80 40 V-5z" fill="#f6d2a5" stroke="#c9945a" stroke-width="4"/><ellipse cx="0" cy="-5" rx="80" ry="20" fill="#fce4ec" stroke="#f48fb1" stroke-width="4"/>${[-45, 0, 45].map((x) => `<g transform="translate(${x} -12) scale(.45)">${WS.item("berry")}</g>`).join("")}`,
    pancakes: `<ellipse cx="0" cy="50" rx="90" ry="20" fill="#eceff1"/>${[40, 25, 10, -5, -20].map((y) => `<ellipse cx="0" cy="${y}" rx="70" ry="18" fill="#e9a94f" stroke="#b9792a" stroke-width="3"/>`).join("")}<path d="M-25 -28 q25 20 50 0 l-6 30 q-20 8 -38 0z" fill="#ffca28" opacity=".85"/>`,
    sandwich: `<g transform="translate(0 10) scale(2.2 1.6)">${WS.item("bread")}</g><g transform="translate(0 -4) scale(2.4 .9)">${WS.sliced("cheese")}</g><g transform="translate(-20 -12) scale(.8)">${WS.sliced("cucumber")}</g><g transform="translate(20 -12) scale(.8)">${WS.sliced("cucumber")}</g><g transform="translate(0 -20) scale(2.2 1.3)">${WS.item("bread")}</g>`,
    juice: `<path d="M-35 -60 H35 L28 60 H-28z" fill="#fff" stroke="#90a4ae" stroke-width="4"/><path d="M-32 -30 H32 L27 57 H-27z" fill="#ffa726"/><path d="M15 -75 L5 20" stroke="#e53935" stroke-width="6" stroke-linecap="round"/><g transform="translate(55 -45) scale(.55)">${WS.sliced("orange")}</g>`,
    omelet: `<ellipse cx="0" cy="10" rx="80" ry="34" fill="#37474f"/><rect x="70" y="2" width="70" height="14" rx="7" fill="#263238"/><ellipse cx="0" cy="6" rx="66" ry="26" fill="#ffd54f" stroke="#f9a825" stroke-width="3"/>${pieces(["tomato"], 0, 6, 40, 14, 3, 0.55)}`,
  };
  WS.dish = (id) => DISH[id] || "";
})();
