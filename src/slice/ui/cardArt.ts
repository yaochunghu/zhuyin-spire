/**
 * The VS-A02 card face shared by the battle hand (VS-05) and the VS-09 reward
 * and keepsake: Art's frame with live text in its slots (face space +
 * faceOrigin). The svg is aria-hidden; the caller's element carries the label.
 */
import { renderArt } from '../render/artTree';
import { col } from '../render/theme';
import { FRAME_LAYOUT, FRAME_RECIPES, PACKS, type CardFace } from './battleModel';

const ns = 'http://www.w3.org/2000/svg';

/** VS-A02 frame with live text in its slots (face space + faceOrigin). */
export function cardSvg(face: CardFace): SVGSVGElement {
  const art = renderArt(FRAME_RECIPES[face.frame], PACKS.frames);
  const svg = art.svg;
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.classList.add('slice-card-art');
  const [ox, oy] = FRAME_LAYOUT.faceOrigin;
  const text = (slot: keyof typeof FRAME_LAYOUT.slots, lines: string[], fontSize?: number, dx = 0): void => {
    const s = FRAME_LAYOUT.slots[slot];
    const [x, y, w, hgt] = s.box;
    const size = fontSize ?? s.fontSize ?? 12;
    const t = document.createElementNS(ns, 'text');
    t.setAttribute('x', String(ox + x + dx + (w - dx) / 2));
    t.setAttribute('text-anchor', 'middle');
    t.setAttribute('dominant-baseline', 'central');
    t.setAttribute('font-size', String(size));
    t.setAttribute('font-weight', String(s.fontWeight ?? 700));
    t.setAttribute('fill', col(s.role ?? 'ink'));
    t.setAttribute('data-glyph', '');
    t.dataset.slot = slot;
    const top = oy + y + hgt / 2 - ((lines.length - 1) * size * 1.15) / 2;
    lines.forEach((line, i) => {
      const span = document.createElementNS(ns, 'tspan');
      span.setAttribute('x', String(ox + x + dx + (w - dx) / 2));
      span.setAttribute('y', String(top + i * size * 1.15));
      span.textContent = line;
      t.append(span);
    });
    svg.append(t);
  };
  text('cost', [face.cost]);
  text('typeLabel', [face.typeLabel]);
  // 輕聲 first (Taiwan textbook order): the dot sits in the reserved dotPad.
  const glyph = FRAME_LAYOUT.slots.glyph;
  if (face.glyph.startsWith('˙')) {
    text('glyph', [face.glyph.slice(1)], undefined, glyph.dotPad ?? 16);
    const dot = document.createElementNS(ns, 'text');
    dot.setAttribute('x', String(ox + glyph.box[0] + (glyph.dotPad ?? 16) / 2));
    dot.setAttribute('y', String(oy + glyph.box[1] + glyph.box[3] / 2));
    dot.setAttribute('text-anchor', 'middle');
    dot.setAttribute('dominant-baseline', 'central');
    dot.setAttribute('font-size', String(glyph.fontSize ?? 42));
    dot.setAttribute('fill', col('ink'));
    dot.setAttribute('data-glyph', '');
    dot.textContent = '˙';
    svg.append(dot);
  } else {
    text('glyph', [face.glyph]);
  }
  const effect = FRAME_LAYOUT.slots.effect;
  const longest = Math.max(...face.effect.map((l) => l.length), 1);
  const size = Math.min(effect.fontSize ?? 12, Math.floor((effect.box[2] / longest) * 10) / 10);
  text('effect', face.effect, size);
  return svg;
}
