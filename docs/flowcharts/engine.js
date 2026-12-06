/* Tiny swimlane flowchart engine: nodes sit on a lane/column grid, edges are routed with right angles. */
const COLW = 210,
  LANEH = 150,
  LABELW = 150,
  TOP = 56;
const STYLE = {
  done: { fill: "#CDF4D3", stroke: "#3E9B4B" },
  todo: { fill: "#E9ECEF", stroke: "#8A97A0" },
  warn: { fill: "#FFECBD", stroke: "#D99A00" },
  bad: { fill: "#FFCDC2", stroke: "#E0502F" },
  info: { fill: "#DCE9FF", stroke: "#1F4FD8" },
  db: { fill: "#E3F6E6", stroke: "#3E9B4B" },
  plain: { fill: "#FFFFFF", stroke: "#5B6C78" },
};
const esc = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function wrap(text, max) {
  const out = [];
  let line = "";
  text.split(" ").forEach((w) => {
    if ((line + " " + w).trim().length > max && line) {
      out.push(line);
      line = w;
    } else line = (line + " " + w).trim();
  });
  if (line) out.push(line);
  return out;
}
function render(def) {
  const cols = Math.max(...def.nodes.map((n) => n.c)) + 1 + (def.extra || 0),
    lanes = def.lanes.length;
  const W = LABELW + cols * COLW + 40,
    H = TOP + lanes * LANEH + 40;
  const gx = (c) => LABELW + 20 + c * COLW + COLW / 2,
    gy = (l) => TOP + l * LANEH + LANEH / 2;
  const N = {};
  def.nodes.forEach((n) => {
    const t = n.t || "p";
    const w = t === "d" ? 152 : t === "db" ? 128 : t === "io" ? 150 : 142,
      h = t === "d" ? 100 : t === "db" ? 76 : 64;
    const max = t === "d" ? 15 : t === "db" ? 15 : 18;
    N[n.id] = {
      ...n,
      t,
      x: gx(n.c),
      y: gy(n.l),
      w,
      h,
      lines: wrap(n.text, max),
    };
  });
  const side = (n, s) =>
    ({
      r: [n.x + n.w / 2, n.y],
      l: [n.x - n.w / 2, n.y],
      t: [n.x, n.y - n.h / 2],
      b: [n.x, n.y + n.h / 2],
    })[s];
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Inter, Arial, sans-serif">
<defs><marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0L10 5L0 10z" fill="#4A5A66"/></marker></defs>
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="20" y="34" font-size="22" font-weight="700" fill="#10222F">${esc(def.title)}</text>`;
  def.lanes.forEach((ln, i) => {
    const y = TOP + i * LANEH;
    svg += `<rect x="0" y="${y}" width="${W}" height="${LANEH}" fill="${ln.fill || (i % 2 ? "#F6F8FA" : "#FFFFFF")}" stroke="#C9D2D8"/>
<rect x="0" y="${y}" width="${LABELW - 10}" height="${LANEH}" fill="${ln.label || "#EEF2F5"}" stroke="#C9D2D8"/>`;
    wrap(ln.name, 16).forEach(
      (t, k, a) =>
        (svg += `<text x="${(LABELW - 10) / 2}" y="${y + LANEH / 2 + (k - (a.length - 1) / 2) * 18 + 5}" font-size="14" font-weight="700" text-anchor="middle" fill="#10222F">${esc(t)}</text>`),
    );
  });
  // edges first so nodes sit on top
  def.edges.forEach((e) => {
    const a = N[e.from],
      b = N[e.to];
    const sa =
      e.s || (a.c === b.c ? (b.l > a.l ? "b" : "t") : b.c > a.c ? "r" : "l");
    const sb =
      e.e || (a.c === b.c ? (b.l > a.l ? "t" : "b") : b.c > a.c ? "l" : "r");
    const S = side(a, sa),
      E = side(b, sb);
    let pts = [S];
    const wp = (e.via || []).map(([c, l]) => [
      LABELW + 20 + c * COLW + COLW / 2,
      TOP + l * LANEH + LANEH / 2,
    ]);
    if (wp.length) {
      wp.forEach((p) => pts.push(p));
    } else {
      const sh = sa === "r" || sa === "l",
        eh = sb === "r" || sb === "l";
      if (S[0] === E[0] || S[1] === E[1]) {
        /* straight */
      } else if (sh && !eh) pts.push([E[0], S[1]]);
      else if (!sh && eh) pts.push([S[0], E[1]]);
      else if (sh && eh) {
        const mx = (S[0] + E[0]) / 2;
        pts.push([mx, S[1]], [mx, E[1]]);
      } else {
        const my = (S[1] + E[1]) / 2;
        pts.push([S[0], my], [E[0], my]);
      }
    }
    pts.push(E);
    // make waypoint paths orthogonal: insert corner when two consecutive points differ in both axes
    const fixed = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = fixed[fixed.length - 1],
        q = pts[i];
      if (p[0] !== q[0] && p[1] !== q[1]) {
        const vertFirst =
          (i === 1 && (sa === "t" || sa === "b")) ||
          (i === pts.length - 1 && (sb === "l" || sb === "r"));
        fixed.push(vertFirst ? [p[0], q[1]] : [q[0], p[1]]);
      }
      fixed.push(q);
    }
    svg += `<polyline points="${fixed.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#4A5A66" stroke-width="1.8" ${e.dash ? 'stroke-dasharray="6 5"' : ""} marker-end="url(#a)" stroke-linejoin="round"/>`;
    if (e.label) {
      let best = [0, 0, 0];
      for (let i = 0; i < fixed.length - 1; i++) {
        const len =
          Math.abs(fixed[i + 1][0] - fixed[i][0]) +
          Math.abs(fixed[i + 1][1] - fixed[i][1]);
        if (len > best[0] + 0.1)
          best = [
            len,
            (fixed[i][0] + fixed[i + 1][0]) / 2,
            (fixed[i][1] + fixed[i + 1][1]) / 2,
          ];
      }
      if (e.lp) {
        best[1] += e.lp[0];
        best[2] += e.lp[1];
      }
      const tw = e.label.length * 6.6 + 12;
      svg += `<rect x="${best[1] - tw / 2}" y="${best[2] - 10}" width="${tw}" height="19" rx="4" fill="#fff" stroke="#D3DCE1"/><text x="${best[1]}" y="${best[2] + 4}" font-size="12" font-weight="600" text-anchor="middle" fill="#10222F">${esc(e.label)}</text>`;
    }
  });
  Object.values(N).forEach((n) => {
    const st = STYLE[n.s] || STYLE.plain,
      x = n.x - n.w / 2,
      y = n.y - n.h / 2;
    if (n.t === "d")
      svg += `<polygon points="${n.x},${y} ${n.x + n.w / 2},${n.y} ${n.x},${y + n.h} ${x},${n.y}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.8"/>`;
    else if (n.t === "T")
      svg += `<rect x="${x}" y="${y}" width="${n.w}" height="${n.h}" rx="${n.h / 2}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.8"/>`;
    else if (n.t === "io")
      svg += `<polygon points="${x + 16},${y} ${x + n.w},${y} ${x + n.w - 16},${y + n.h} ${x},${y + n.h}" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.8"/>`;
    else if (n.t === "db")
      svg += `<path d="M${x},${y + 12} v${n.h - 24} a${n.w / 2},12 0 0 0 ${n.w},0 v${-(n.h - 24)} a${n.w / 2},12 0 0 0 ${-n.w},0 a${n.w / 2},12 0 0 0 ${n.w},0" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.8"/>`;
    else
      svg += `<rect x="${x}" y="${y}" width="${n.w}" height="${n.h}" rx="5" fill="${st.fill}" stroke="${st.stroke}" stroke-width="1.8"/>`;
    const L = n.lines,
      cy = n.y + (n.t === "db" ? 6 : 0);
    L.forEach(
      (t, k) =>
        (svg += `<text x="${n.x}" y="${cy + (k - (L.length - 1) / 2) * 15.5 + 4.5}" font-size="12.5" text-anchor="middle" fill="#10222F" font-weight="${k === 0 && n.bold ? 700 : 500}">${esc(t)}</text>`),
    );
  });
  if (def.legend) {
    let lx = LABELW + 20;
    def.legend.forEach(([name, key]) => {
      svg += `<rect x="${lx}" y="${H - 28}" width="16" height="16" rx="3" fill="${STYLE[key].fill}" stroke="${STYLE[key].stroke}"/><text x="${lx + 22}" y="${H - 15}" font-size="12.5" fill="#10222F">${esc(name)}</text>`;
      lx += 40 + name.length * 7;
    });
  }
  return svg + "</svg>";
}
module.exports = { render };
