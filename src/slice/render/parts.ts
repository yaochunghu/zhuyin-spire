import { Pen } from './pen';
import { C, col, pale } from './theme';
const LINE = 1.6, DETAIL = 1;
export const PARTS: Record<string, (p: Pen, params: any) => unknown> = {
  // ---------- shared ----------
  shadow: (p, { rx = 20, ry = 6 }) => p.ellipse(0, 0, rx, ry, { fill: C.ink, fillAlpha: 0.07, w: 0 }),
  // ---------- hero ----------
  leg: (p, { len = 34, foot = 7 }) => { p.line([0,0], [0,len]); p.line([0,len], [foot,len]); },
  robe: (p, { fill = "cream" }) => {
    p.shape([[-9,-32],[10,-32],[14,0],[-13,0]], { fill });
    p.line([-6,-32], [6,-14], { w: DETAIL });             // wrap line
    p.line([-12,-7], [13,-7], { w: DETAIL });             // sash line (kept pale)
  },
  sleeve: (p, { len = 15, wd = 3.4, fill = "cream" }) =>
    p.shape([[-wd,0],[wd,0],[wd*0.8,len],[-wd*0.8,len]], { fill }),
  forearm: (p, { len = 12 }) => p.line([0,0], [0,len]),
  fist: (p) => p.circle(0, 0, 3.2, { fill: C.cream }),
  head: (p, { r = 12 }) => {
    p.circle(0, 0, r, { fill: C.face });
    p.circle(5, -1, 1.5, { fill: C.ink, w: 0 });          // one eye: three-quarter view facing right
    p.arc(5, 2.5, 3.4, 0.25, Math.PI - 0.7, { w: DETAIL }); // gentle smile
  },
  hairCap: (p, { r = 12 }) => p.arc(0, 0, r, Math.PI * 1.02, Math.PI * 1.78, { w: LINE + 0.6 }),
  topknot: (p) => p.circle(0, 0, 5, { fill: C.ink }),
  ribbon: (p, { color = "crimson" }) => {
    const c = col(color);
    p.ellipse(0, 0, 3.4, 2.4, { fill: c, color: c, w: DETAIL });
    p.quad([0,0], [-11,-3], [-20,4], { color: c, w: 2.6 });
    p.quad([0,1], [-9,7], [-15,13], { color: c, w: 2.6 });
  },
  // ---------- garden slime ----------
  slimeBody: (p, { w = 58, h = 46, tint = "garden" }) => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 28; i++){ const t = Math.PI * i / 28; pts.push([Math.cos(t) * w/2 * (1 + 0.06*Math.sin(t*3)), -h * Math.pow(Math.sin(t), 0.75)]); }
    pts.push([-w/2 + 4, 2], [w/2 - 4, 2]);
    p.shape(pts.slice(0, -2).concat([[-w/2, 0], [-w/2 + 6, 2], [w/2 - 6, 2], [w/2, 0]]).reverse(), { fill: pale(col(tint), 0.62) });
    p.arc(-w*0.16, -h*0.62, w*0.2, Math.PI * 1.1, Math.PI * 1.45, { w: DETAIL, alpha: 0.6 }); // highlight
  },
  eye: (p, { r = 4.2 }) => { p.ellipse(0, 0, r, r * 1.25, { fill: "#ffffff" }); p.circle(-1.3, 0.6, r * 0.5, { fill: C.ink, w: 0 }); },
  smile: (p) => p.arc(0, -3, 5, 0.35, Math.PI - 0.35, { w: DETAIL + 0.3 }),
  blush: (p) => p.ellipse(0, 0, 4.5, 2.4, { fill: C.attack, fillAlpha: 0.28, w: 0 }),
  sprout: (p, { len = 12 }) => p.quad([0,0], [-2,-len*0.5], [0,-len], { w: DETAIL + 0.3 }),
  leaf: (p, { len = 11, flip = false }) => {
    const s = flip ? -1 : 1;
    p.shape([[0,0],[s*len*0.45,-len*0.42],[s*len,-len*0.1],[s*len*0.5,len*0.16]], { fill: pale(C.garden, 0.4), w: DETAIL });
    p.line([0,0], [s*len*0.8,-len*0.12], { w: DETAIL * 0.8, alpha: 0.6 });
  },
  // ---------- cards & teaching content: first-class parts ----------
  cardFrame: (p, { w = 136, h = 186, type = "skill", cost: _cost = 1 }) => {
    const tc = col(type);
    p.roundRect(5, 6, w, h, 13, { fill: pale(tc, 0.55) });              // offset plate = thin 3D edge
    p.roundRect(0, 0, w, h, 13, { fill: C.card });
    p.roundRect(7, 7, w - 14, h - 14, 9, { fill: pale(tc, 0.86), w: DETAIL });
    p.roundRect(14, 30, w - 28, h * 0.5, 7, { fill: "#fffdf7", w: DETAIL });
    for (let k = 0; k < 2; k++) p.line([26, h*0.72 + k*12], [w - 26, h*0.72 + k*12], { w: DETAIL, alpha: 0.3 });
    p.circle(18, 18, 12.5, { fill: pale(C.brass, 0.35) });            // cost bead (the number is a part)
  },
  zhuyin: (_p, { char = "ㄅ", size = 64 }) => textPart(char, size, 700),      // 注音 glyph part
  digit: (_p, { char = "3", size = 30 }) => textPart(char, size, 700),       // number part
  mathSymbol: (_p, { char = "+", size = 30 }) => textPart(char, size, 700),  // + − = part
  countStar: (p, { r = 9, tint = "brass" }) => p.star(0, 0, r, 5, 0.45, { fill: pale(col(tint), 0.35) }),
  answerSlot: (p, { s = 24 }) => p.roundRect(-s/2, -s/2, s, s, 5, { fill: "#ffffff", w: DETAIL }),
  starRing: (p, { n = 8, rx = 44, ry = 36, r = 3.4 }) => {
    for (let i = 0; i < n; i++){ const a = i / n * Math.PI * 2; p.star(Math.cos(a)*rx, Math.sin(a)*ry, r, 4, 0.35, { w: DETAIL, alpha: 0.45 }); }
  },
  label: (_p, { text = "style sample", size = 10.5 }) => textPart(text, size, 600, 0.7),
};

function textPart(s: string, size: number, weight: number, alpha = 1): SVGTextElement {
 const t = document.createElementNS('http://www.w3.org/2000/svg', 'text');
 t.textContent = s; t.setAttribute('data-glyph', ''); t.setAttribute('text-anchor', 'middle'); t.setAttribute('dominant-baseline', 'central'); t.setAttribute('font-family', 'PingFang TC, Noto Sans TC, Noto Sans CJK TC, Microsoft JhengHei, sans-serif'); t.setAttribute('font-size', String(size)); t.setAttribute('font-weight', String(weight)); t.setAttribute('fill', C.ink); t.setAttribute('opacity', String(alpha)); return t;
}
