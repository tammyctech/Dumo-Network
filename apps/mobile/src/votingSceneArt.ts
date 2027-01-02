// The drawings for the Voter's Guide walkthrough: original SVG characters animated
// with CSS, shown in a WebView so nothing has to be downloaded.

type Look = {
  skin: string; top: string; trim: string; bottom: string;
  style: "man" | "woman"; head: "fila" | "gele" | "hair" | "braids";
};

const LOOKS: Record<string, Look> = {
  ada: { skin: "#8a5634", top: "#d9468a", trim: "#fbcfe8", bottom: "#9d174d", style: "woman", head: "gele" },
  tunde: { skin: "#6f4327", top: "#2563eb", trim: "#bfdbfe", bottom: "#1e3a8a", style: "man", head: "fila" },
  ibim: { skin: "#a06a43", top: "#f59e0b", trim: "#fef3c7", bottom: "#92400e", style: "woman", head: "braids" },
  emeka: { skin: "#7a4a2b", top: "#16a34a", trim: "#dcfce7", bottom: "#334155", style: "man", head: "hair" },
  officer: { skin: "#8a5634", top: "#ffffff", trim: "#0f766e", bottom: "#1f2937", style: "man", head: "hair" },
};

const HAIR = "#1c1210";

// A character stands with the feet at (x, y). "arm" chooses what the front arm does.
function person(name: string, x: number, y: number, options: { arm?: "rest" | "wave" | "reach" | "up"; walk?: boolean; delay?: number; flip?: boolean; vest?: boolean; scale?: number } = {}) {
  const look = LOOKS[name];
  const { arm = "rest", walk = false, delay = 0, flip = false, vest = false, scale = 1 } = options;
  const d = (seconds: number) => `style="animation-delay:${(delay + seconds).toFixed(2)}s"`;
  const legs = [-1, 1].map((side, i) => {
    const leg = look.style === "woman"
      ? `<path d="M${side * 6 - 3} -30 h6 v27 h-6z" fill="${look.skin}"/>`
      : `<path d="M${side * 7 - 5} -38 h10 l-1.5 35 h-7z" fill="${look.bottom}"/>`;
    return `<g class="${walk ? "leg" : ""}" ${walk ? d(i * 0.45) : ""}>${leg}<path d="M${side * 6 - 5} -4 h10 q4 1 4 5 h-14z" fill="#1f2937"/></g>`;
  }).join("");
  const dress = look.style === "woman"
    ? `<path d="M-15 -46 C-18 -34 -19 -24 -18 -17 q18 5 36 0 C19 -24 18 -34 15 -46z" fill="${look.bottom}"/>
       <path d="M-10 -34 l4 4 l-4 4 l-4 -4z M6 -29 l4 4 l-4 4 l-4 -4z" fill="${look.trim}" opacity=".75"/>` : "";
  const torso = `<path d="M-15 -72 q15 -8 30 0 l3 28 q-18 6 -36 0z" fill="${look.top}"/>
    <path d="M-6 -75 q6 9 12 0" fill="none" stroke="${look.trim}" stroke-width="3" stroke-linecap="round"/>
    ${vest ? `<path d="M-14 -72 l8 -3 v30 l-11 -2z M14 -72 l-8 -3 v30 l11 -2z" fill="${look.trim}"/><rect x="7" y="-64" width="6" height="8" rx="1" fill="#fff"/>` : ""}`;
  const limb = (side: number, pose: string, cls: string, extra = 0) =>
    `<g transform="translate(${side * 14} -68)"><g class="${cls}" ${cls ? d(extra) : ""}>
      <path d="${pose}" fill="none" stroke="${look.skin}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M0 0 l${side * 3} 9" stroke="${look.top}" stroke-width="10" stroke-linecap="round"/></g></g>`;
  const front = arm === "wave" ? limb(1, "M0 0 L11 7 L15 -11", "wave")
    : arm === "reach" ? limb(1, "M0 0 L11 12 L27 7", "reach")
      : arm === "up" ? limb(1, "M0 0 L10 -8 L9 -25", "cheer")
        : limb(1, "M0 0 L6 14 L6 27", walk ? "swing" : "", 0.45);
  const headwear = {
    fila: `<path d="M-13 -98 q1 -14 15 -14 q13 0 12 13 q-14 -5 -27 1z" fill="${look.bottom}"/><path d="M-12 -101 q13 -5 25 0" stroke="${look.trim}" stroke-width="2" fill="none"/>`,
    gele: `<path d="M-14 -96 q-8 -16 7 -18 q3 -10 15 -5 q14 -4 11 10 q5 8 -6 14 q-2 -11 -13 -11 q-9 0 -14 10z" fill="${look.bottom}"/><path d="M-10 -108 q11 -5 24 2" stroke="${look.trim}" stroke-width="2.4" fill="none"/>`,
    hair: `<path d="M-13 -93 q-2 -18 13 -18 q15 0 13 18 q-3 -9 -8 -10 q-10 3 -18 10z" fill="${HAIR}"/>`,
    braids: `<path d="M-13 -92 q-2 -19 13 -19 q15 0 13 19 q-3 -10 -9 -11 q-9 4 -17 11z" fill="${HAIR}"/>
      <path d="M-12 -94 q-5 12 -3 24 M12 -94 q5 12 3 24" stroke="${HAIR}" stroke-width="5" fill="none" stroke-linecap="round" stroke-dasharray="1 5"/><circle cx="3" cy="-112" r="6" fill="${HAIR}"/>`,
  }[look.head];
  const face = `<rect x="-4" y="-83" width="8" height="10" fill="${look.skin}"/>
    <circle cx="-12" cy="-91" r="3" fill="${look.skin}"/><circle cx="12" cy="-91" r="3" fill="${look.skin}"/>
    <ellipse cx="0" cy="-92" rx="12.5" ry="13.5" fill="${look.skin}"/>
    <g class="blink" ${d(0)}><ellipse cx="-4.5" cy="-93" rx="1.7" ry="2.3" fill="${HAIR}"/><ellipse cx="4.5" cy="-93" rx="1.7" ry="2.3" fill="${HAIR}"/></g>
    <path d="M-7 -98 q3 -2 5 0 M2 -98 q3 -2 5 0" stroke="${HAIR}" stroke-width="1.2" fill="none" stroke-linecap="round"/>
    <path d="M-5 -86 q5 5 10 0" stroke="#3b1f14" stroke-width="1.6" fill="#fff" stroke-linecap="round"/>
    <circle cx="-8" cy="-88" r="2.4" fill="#e0776b" opacity=".35"/><circle cx="8" cy="-88" r="2.4" fill="#e0776b" opacity=".35"/>
    ${look.head === "gele" ? `<circle cx="-12" cy="-86" r="1.8" fill="#fbbf24"/><circle cx="12" cy="-86" r="1.8" fill="#fbbf24"/>` : ""}`;
  return `<g transform="translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})">
    <ellipse cx="0" cy="2" rx="20" ry="4" fill="#000" opacity=".14"/>${legs}
    <g class="breathe" ${d(0)}>${limb(-1, "M0 0 L-6 14 L-6 27", walk ? "swing" : "")}${torso}${dress}${face}${headwear}${front}</g></g>`;
}

const label = (x: number, y: number, text: string, size = 9, fill = "#132440") =>
  `<text x="${x}" y="${y}" font-family="sans-serif" font-size="${size}" font-weight="bold" text-anchor="middle" fill="${fill}">${text}</text>`;

const table = (x: number, width: number, accent: string) =>
  `<rect x="${x}" y="136" width="${width}" height="9" rx="3" fill="#92400e"/><path d="M${x + 4} 145 h${width - 8} v30 q-${(width - 8) / 2} 7 -${width - 8} 0z" fill="${accent}"/>`;

function drawing(stage: number, accent: string) {
  if (stage === 0) return `
    <g><rect x="212" y="62" width="96" height="114" rx="4" fill="#fdf6e3"/><path d="M204 66 L260 36 L316 66z" fill="#b45309"/>
    <rect x="224" y="76" width="72" height="18" rx="4" fill="${accent}"/>${label(260, 88, "POLLING UNIT", 8.5, "#fff")}
    <rect x="245" y="112" width="30" height="64" rx="3" fill="#7c4a21"/><circle cx="270" cy="146" r="2" fill="#fbbf24"/>
    <rect x="220" y="112" width="18" height="20" fill="#93c5fd"/><rect x="282" y="112" width="18" height="20" fill="#93c5fd"/></g>
    <g class="queue">${person("tunde", 44, 178, { walk: true })}${person("ibim", 100, 178, { walk: true, delay: 0.2 })}${person("ada", 156, 178, { arm: "wave", delay: 0.1 })}</g>`;
  if (stage === 1) return `
    ${person("officer", 222, 172, { vest: true, flip: true, arm: "reach" })}${table(176, 100, accent)}
    <rect x="186" y="120" width="22" height="17" rx="3" fill="#1f2937"/><rect class="scan" x="189" y="123" width="16" height="9" rx="1" fill="#4ade80"/>${label(226, 162, "BVAS", 11, "#fff")}
    ${person("ada", 100, 178, { arm: "reach" })}
    <g class="card"><rect x="126" y="104" width="30" height="20" rx="3" fill="#15803d"/><circle cx="133" cy="112" r="3.5" fill="#fff"/>${label(146, 118, "PVC", 8, "#fff")}</g>
    <g class="pop"><circle cx="262" cy="46" r="15" fill="#16a34a"/><path d="M254 46 l6 6 l11 -12" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>`;
  if (stage === 2) return `
    ${person("emeka", 152, 176, { arm: "reach" })}
    <path d="M92 118 h30 v58 h-6 v-20 h-18 v20 h-6z M212 118 h-30 v58 h6 v-20 h18 v20 h6z" fill="#475569"/>
    <path d="M112 130 h80 v40 h-80z" fill="#64748b"/><rect x="108" y="124" width="88" height="10" rx="3" fill="#334155"/>
    <rect x="124" y="140" width="56" height="16" rx="4" fill="#fff"/>${label(152, 151, "SECRET VOTE", 7.5)}
    <g class="pen"><path d="M196 104 l18 -20 l7 6 l-18 20 l-9 3z" fill="${accent}"/><path d="M196 104 l-2 9 l9 -3z" fill="#1f2937"/></g>
    <g class="float"><circle cx="74" cy="56" r="17" fill="#fff"/><rect x="66" y="53" width="16" height="13" rx="2" fill="${accent}"/><path d="M69 53 v-4 q5 -8 10 0 v4" stroke="${accent}" stroke-width="3" fill="none"/></g>`;
  if (stage === 3) return `
    ${person("ibim", 112, 178, { arm: "reach" })}
    <g class="drop"><rect x="150" y="84" width="22" height="28" rx="2" fill="#fff" stroke="#94a3b8"/><path d="M155 98 l4 4 l8 -9" stroke="${accent}" stroke-width="2.5" fill="none"/></g>
    <rect x="142" y="126" width="72" height="50" rx="4" fill="#bae6fd" opacity=".55" stroke="#334155" stroke-width="3"/>
    <path d="M150 172 l16 -14 l12 14z M176 172 l12 -20 l18 20z" fill="#fff"/>
    <rect x="137" y="119" width="82" height="10" rx="4" fill="#334155"/><rect x="163" y="121" width="30" height="3" rx="1.5" fill="#0f172a"/>
    ${label(178, 148, "BALLOT BOX", 8)}
    ${person("officer", 268, 178, { vest: true, flip: true, scale: 0.94 })}`;
  if (stage === 5) return `
    <rect x="22" y="40" width="88" height="104" rx="6" fill="#fff" stroke="#cbd5e1" stroke-width="2"/><circle cx="66" cy="40" r="4" fill="#dc2626"/>
    ${label(66, 57, "RESULT SHEET", 8.5)}
    ${[0, 1, 2, 3].map(i => `<rect x="34" y="${68 + i * 16}" width="14" height="6" rx="3" fill="#94a3b8"/><rect x="54" y="${68 + i * 16}" width="${44 - i * 8}" height="6" rx="3" fill="${accent}"/>`).join("")}
    <path d="M22 40 h14 M22 40 v14 M110 40 h-14 M110 40 v14 M22 144 h14 M22 144 v-14 M110 144 h-14 M110 144 v-14" stroke="#f59e0b" stroke-width="4" fill="none"/>
    ${person("ibim", 150, 178, { arm: "reach", flip: true })}
    <g><rect x="112" y="92" width="24" height="40" rx="5" fill="#111827"/><rect x="115" y="97" width="18" height="28" rx="2" fill="#e2e8f0"/><rect x="118" y="101" width="12" height="16" fill="#fff" stroke="${accent}"/><circle cx="124" cy="129" r="2" fill="#6b7280"/></g>
    <rect class="flash" x="0" y="0" width="320" height="200" fill="#fff"/>
    <path class="send" d="M124 86 Q158 20 222 58" stroke="${accent}" stroke-width="4" fill="none" stroke-linecap="round" stroke-dasharray="6 9"/>
    <g class="float"><rect x="222" y="44" width="80" height="58" rx="14" fill="${accent}"/><path d="M262 56 v24 M252 66 l10 -10 l10 10" stroke="#fff" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>${label(262, 95, "PollEye", 11, "#fff")}</g>
    <g class="pop"><circle cx="298" cy="44" r="12" fill="#16a34a"/><path d="M292 44 l4 5 l8 -9" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round"/></g>
    `;
  return `
    <rect x="112" y="34" width="96" height="108" rx="6" fill="#fff" stroke="#cbd5e1" stroke-width="2"/><circle cx="160" cy="34" r="4" fill="#dc2626"/>
    ${label(160, 52, "RESULT SHEET", 9)}
    ${[0, 1, 2, 3].map(i => `<rect x="124" y="${64 + i * 18}" width="16" height="7" rx="3.5" fill="#94a3b8"/><rect class="tally" style="animation-delay:${i * 0.4}s" x="146" y="${64 + i * 18}" width="${50 - i * 9}" height="7" rx="3.5" fill="${accent}"/>`).join("")}
    ${person("tunde", 56, 178, { arm: "up" })}${person("ada", 250, 178, { arm: "up", flip: true, delay: 0.3 })}
    <g class="cheer2">${person("emeka", 296, 178, { scale: 0.86, delay: 0.5 })}</g>`;
}

const STYLE = `
  html,body{margin:0;padding:0;overflow:hidden;background:transparent}
  svg{display:block;width:100vw;height:100vh;animation:in .35s ease-out}
  .blink,.leg,.pop,.tally{transform-box:fill-box}
  .breathe{animation:breathe 2.4s ease-in-out infinite}
  .blink{transform-origin:center;animation:blink 3.6s infinite}
  .leg{transform-origin:50% 0;animation:step .9s ease-in-out infinite}
  .swing{animation:swing .9s ease-in-out infinite}
  .wave{animation:wave .8s ease-in-out infinite}
  .reach{animation:reach 1.8s ease-in-out infinite}
  .cheer{animation:wave 1s ease-in-out infinite}
  .cheer2{animation:hop 1.1s ease-in-out infinite}
  .queue{animation:queue 4.5s ease-out both}
  .card{animation:reach2 1.8s ease-in-out infinite}
  .scan{animation:scan .9s steps(2) infinite}
  .pop{transform-origin:center;animation:pop 2.2s ease-out infinite}
  .pen{animation:write .7s ease-in-out infinite}
  .float{animation:hop 2s ease-in-out infinite}
  .drop{animation:drop 2.2s ease-in infinite}
  .tally{transform-origin:left;animation:grow 3.6s ease-out infinite backwards}
  .flash{opacity:0;animation:flash 2.4s ease-out infinite}
  .send{animation:send .8s linear infinite}
  @keyframes flash{0%,30%,48%,100%{opacity:0}36%{opacity:.85}}
  @keyframes send{to{stroke-dashoffset:-15}}
  .cloud{animation:drift 9s ease-in-out infinite alternate}
  @keyframes in{from{opacity:0}}
  @keyframes breathe{50%{transform:translateY(-1.6px)}}
  @keyframes blink{0%,93%,100%{transform:scaleY(1)}96%{transform:scaleY(.1)}}
  @keyframes step{50%{transform:translateY(-4px)}}
  @keyframes swing{0%,100%{transform:rotate(9deg)}50%{transform:rotate(-9deg)}}
  @keyframes wave{50%{transform:rotate(-14deg)}}
  @keyframes reach{50%{transform:rotate(-7deg)}}
  @keyframes reach2{50%{transform:translate(5px,-3px)}}
  @keyframes hop{50%{transform:translateY(-5px)}}
  @keyframes queue{from{transform:translateX(-26px)}}
  @keyframes scan{50%{opacity:.35}}
  @keyframes pop{0%,35%{transform:scale(0)}55%{transform:scale(1.2)}70%,100%{transform:scale(1)}}
  @keyframes write{50%{transform:translate(-3px,4px)}}
  @keyframes drop{0%,15%{transform:translateY(0);opacity:1}70%{transform:translateY(42px);opacity:1}85%,100%{transform:translateY(46px);opacity:0}}
  @keyframes grow{0%{transform:scaleX(0)}30%,100%{transform:scaleX(1)}}
  @keyframes drift{to{transform:translateX(26px)}}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}}
`;

export function sceneHtml(stage: number, dark: boolean, accent: string) {
  const sky = dark ? ["#16233b", "#223a5c"] : ["#bfe6ff", "#f2fbff"];
  const cloud = (x: number, y: number) => `<g class="cloud"><ellipse cx="${x}" cy="${y}" rx="20" ry="8" fill="#fff" opacity="${dark ? ".18" : ".9"}"/><ellipse cx="${x + 9}" cy="${y - 5}" rx="11" ry="8" fill="#fff" opacity="${dark ? ".18" : ".9"}"/></g>`;
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${STYLE}</style></head><body>
  <svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice">
    <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/></linearGradient></defs>
    <rect width="320" height="200" fill="url(#sky)"/>
    ${dark ? `<circle cx="34" cy="30" r="11" fill="#e2e8f0"/><circle cx="39" cy="26" r="10" fill="${sky[0]}"/>` : `<circle cx="34" cy="30" r="13" fill="#fcd34d"/>`}
    ${cloud(88, 32)}${cloud(232, 22)}
    <g opacity="${dark ? ".35" : ".7"}" fill="#4ade80"><circle cx="16" cy="150" r="26"/><circle cx="46" cy="160" r="20"/><circle cx="306" cy="152" r="24"/></g>
    <path d="M0 168 q160 -10 320 0 v32 h-320z" fill="${dark ? "#28463d" : "#c9e9b8"}"/>
    <path d="M0 184 q160 -8 320 0 v16 h-320z" fill="${dark ? "#4a3b2c" : "#e7c79b"}"/>
    ${drawing(stage, accent)}
  </svg></body></html>`;
}
