/**
 * VS-09 reward, rest and end screens. Each view reads only the VS-03 SliceRun
 * (through endModel.ts) and changes nothing: its buttons carry data-reward /
 * data-action, and screens.ts calls pickReward / rest / a fresh run, persists
 * and shows the next screen. Art is VS-A08 part 2 (campfire, end.screen,
 * sticker.frame) drawn by renderArt against its own part table; every number,
 * symbol and word in an Art slot is live text, never pencilled or filtered.
 */
import { renderArt, partTable, type ArtFigure, type ArtRecipe } from '../render/artTree';
import { col } from '../render/theme';
import campfire from '../render/recipes/a08/campfire.json';
import endScreen from '../render/recipes/a08/end.screen.json';
import stickerFrame from '../render/recipes/a08/sticker.frame.json';
import part2 from '../render/recipes/a08/parts.part2.json';
import type { SliceRun } from '../run/run';
import { defFace, heroRecipe, PACKS, SLICE_HERO_ID } from './battleModel';
import { cardSvg } from './cardArt';
import { endScreenModel, restHealText, rewardChoices } from './endModel';
import { NEW_VS09_STRINGS, REUSED_VS09, STRINGS } from './strings';
import './endings.css';

const ns = 'http://www.w3.org/2000/svg';
const PARTS = partTable(part2);

interface Slot {
  box: [number, number, number, number];
  role: string;
  fontSize: number;
  fontWeight: number;
}
type SlotRecipe = ArtRecipe & { slots: Record<string, Slot> };
const CAMPFIRE = campfire as unknown as SlotRecipe;
const END = endScreen as unknown as SlotRecipe;
const STICKER = stickerFrame as unknown as SlotRecipe;
/** VS-A03 hero placement in the end screen's hero slot (RECIPE_NOTES part 2). */
const HERO_SLOT = END.slots.hero!.box;
const MESSAGE_SLOT = END.slots.message!;
/** VS-A02 frame and VS-A08 sticker aspect ratios (viewBox w / h). */
const CARD_AR = 177 / 238;
const STICKER_AR = STICKER.viewBox[2] / STICKER.viewBox[3];

export interface ScreenView {
  readonly el: HTMLElement;
  /** Reduced motion changed: restart or freeze the idle loop. */
  refreshMotion(): void;
  destroy(): void;
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(label: string, action: string, primary = false): HTMLButtonElement {
  const b = h('button', primary ? 'slice-btn slice-btn-primary' : 'slice-btn', label);
  b.type = 'button';
  b.dataset.action = action;
  return b;
}

/** Live text centred in a recipe slot (viewBox space). */
function slotText(svg: SVGSVGElement, name: string, slot: Slot, text: string): SVGTextElement {
  const [x, y, w, hgt] = slot.box;
  const t = document.createElementNS(ns, 'text');
  for (const [k, v] of Object.entries({
    x: x + w / 2, y: y + hgt / 2, 'text-anchor': 'middle', 'dominant-baseline': 'central',
    'font-size': slot.fontSize, 'font-weight': slot.fontWeight, fill: col(slot.role),
  })) t.setAttribute(k, String(v));
  t.setAttribute('data-glyph', '');
  t.dataset.slot = name;
  t.textContent = text;
  svg.append(t);
  return t;
}

function art(figure: ArtFigure, cls: string): SVGSVGElement {
  figure.svg.setAttribute('aria-hidden', 'true');
  figure.svg.setAttribute('focusable', 'false');
  figure.svg.classList.add(cls);
  return figure.svg;
}

/** Heading + 生命 bar shared by the reward and rest screens (as on the map). */
function bar(heading: string, run: SliceRun): HTMLElement {
  const header = h('header', 'slice-bar');
  const title = h('h2', undefined, heading);
  title.tabIndex = -1;
  title.dataset.screenHeading = '';
  const hp = h('p', 'slice-hp');
  hp.append(h('span', undefined, STRINGS.hp), ' ', h('span', 'slice-hp-value', `${run.hp} / ${run.maxHp}`));
  header.append(title, hp);
  return header;
}

function shell(screen: 'reward' | 'rest' | 'end'): HTMLElement {
  const main = h('main', `slice-shell slice-v9 slice-v9-${screen}`);
  main.dataset.screen = screen;
  return main;
}

/** Card face for a defId, as in the hand: frame, glyph, name, cost, effect. */
function faceEl<K extends 'button' | 'div'>(tag: K, defId: string, cls: string): HTMLElementTagNameMap[K] {
  const face = defFace(defId);
  const el = h(tag, cls);
  el.dataset.frame = face.frame;
  el.setAttribute('aria-label', face.label);
  el.append(cardSvg(face));
  return el;
}

/* ---------- reward ---------- */

export function rewardView(run: SliceRun): ScreenView {
  const main = shell('reward');
  const cards = h('div', 'slice-reward-cards');
  for (const id of rewardChoices(run)) {
    const b = faceEl('button', id, 'slice-reward-card');
    b.type = 'button';
    b.dataset.reward = id;
    cards.append(b);
  }
  const actions = h('div', 'slice-v9-actions');
  const skip = h('button', 'slice-btn', REUSED_VS09.skip);
  skip.type = 'button';
  skip.dataset.reward = 'skip';
  actions.append(skip, button(STRINGS.toTitle, 'title'));
  main.append(bar(REUSED_VS09.pick, run), cards, actions);
  // Arrow keys move between the offered cards; Tab, Enter and Space are native.
  main.addEventListener('keydown', (event) => {
    const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
    const items = [...cards.querySelectorAll<HTMLButtonElement>('button')];
    const index = items.indexOf(event.target as HTMLButtonElement);
    if (!step || index < 0) return;
    event.preventDefault();
    items[(index + step + items.length) % items.length]!.focus();
  });
  return { el: main, refreshMotion() {}, destroy() {} };
}

/* ---------- rest ---------- */

export function restView(run: SliceRun, reducedMotion: () => boolean): ScreenView {
  const main = shell('rest');
  const figure = renderArt(CAMPFIRE, PARTS, { pose: 'idle' });
  const svg = art(figure, 'slice-campfire');
  slotText(svg, 'heal', CAMPFIRE.slots.heal!, restHealText(run));
  const stage = h('div', 'slice-v9-stage');
  stage.append(svg);
  const actions = h('div', 'slice-v9-actions');
  actions.append(button(REUSED_VS09.restHeal, 'rest', true), button(STRINGS.toTitle, 'title'));
  main.append(bar(STRINGS.kindRest, run), stage, actions);

  let frame = 0;
  // The flame breathes (recipe idle); reduced motion holds the static idle pose.
  const animate = (): void => {
    cancelAnimationFrame(frame);
    if (reducedMotion()) {
      figure.still();
      return;
    }
    const step = (time: number) => {
      if (!main.isConnected) return;
      figure.tick(time / 1000);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  };
  animate();
  return {
    el: main,
    refreshMotion: animate,
    destroy: () => cancelAnimationFrame(frame),
  };
}

/* ---------- end ---------- */

function sticker(symbol: string): HTMLLIElement {
  const li = h('li', 'slice-sticker');
  li.setAttribute('role', 'listitem');
  li.setAttribute('aria-label', symbol);
  li.dataset.sticker = symbol;
  const svg = art(renderArt(STICKER, PARTS), 'slice-sticker-art');
  // Only the live 注音 sits on the sticker; 今天的音 is the column heading (rev 1).
  slotText(svg, 'glyph', STICKER.slots.glyph!, symbol);
  li.append(svg);
  return li;
}

/** Largest sticker width for n stickers in a w × h box, any column count. */
function stickerFit(n: number, w: number, hgt: number, gap: number): { width: number; cols: number } {
  let best = { width: 0, cols: 1 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const width = Math.min((w - gap * (cols - 1)) / cols, ((hgt - gap * (rows - 1)) / rows) * STICKER_AR, 120);
    if (width > best.width) best = { width, cols };
  }
  return best;
}

/**
 * Keepsake card and sticker row share one box: try them side by side and
 * stacked at several card sizes, keep the one where both stay biggest (each
 * against its comfortable size), so up to 8 stickers fit with no overflow.
 */
function fitGifts(box: HTMLElement): void {
  const { width: W, height: H } = box.getBoundingClientRect();
  if (!W || !H) return;
  const keep = box.querySelector<HTMLElement>('.slice-keepsake');
  const list = box.querySelector<HTMLElement>('.slice-stickers');
  const n = list?.children.length ?? 0;
  const gap = 8;
  let best = { score: -1, dir: 'row', cardH: 0, sticker: { width: 0, cols: 1 } };
  for (const dir of ['row', 'column'] as const) {
    for (let cardH = keep ? 80 : 0; cardH <= (keep ? 240 : 0); cardH += 8) {
      const cardW = cardH * CARD_AR;
      if (cardH > H || cardW > W) break;
      const w = dir === 'row' ? W - (keep && n ? cardW + gap : 0) : W;
      const hgt = dir === 'column' ? H - (keep && n ? cardH + gap : 0) : H;
      const fit = n ? stickerFit(n, w, hgt, gap) : { width: 0, cols: 1 };
      if (n && fit.width <= 0) continue;
      const score = Math.min(n ? fit.width / 100 : Infinity, keep ? cardW / 150 : Infinity);
      if (score > best.score + 1e-6) best = { score, dir, cardH, sticker: fit };
    }
  }
  box.dataset.dir = best.dir;
  box.style.setProperty('--keep-h', `${Math.floor(best.cardH)}px`);
  box.style.setProperty('--sticker-w', `${Math.floor(best.sticker.width)}px`);
  box.style.setProperty('--sticker-cols', String(best.sticker.cols));
}

export function endView(run: SliceRun): ScreenView {
  const model = endScreenModel(run);
  const main = shell('end');
  main.dataset.ending = model.ending;

  // VS-A08 end.screen with the VS-A03 hero in its hero slot: the hero recipe is
  // already translated to its foot anchor by renderArt; its 260×210 viewBox is
  // scaled uniformly (meet) into the slot box by a nested svg.
  const stage = h('div', 'slice-end-art');
  const svg = art(renderArt(END, PARTS, { pose: model.artPose }), 'slice-end-screen');
  const hero = art(renderArt(heroRecipe(SLICE_HERO_ID), PACKS.hero, { pose: model.heroPose }), 'slice-end-hero');
  const [x, y, w, hgt] = HERO_SLOT;
  for (const [k, v] of Object.entries({ x, y, width: w, height: hgt, preserveAspectRatio: 'xMidYMid meet' })) hero.setAttribute(k, String(v));
  svg.append(hero);
  // The message is the screen heading: one live h2 over the message slot.
  const heading = h('h2', 'slice-end-message', model.message);
  heading.tabIndex = -1;
  heading.dataset.screenHeading = '';
  const [vx, vy, vw, vh] = END.viewBox;
  const [mx, my, mw, mh] = MESSAGE_SLOT.box;
  const pct = (n: number, of: number) => `${+(n / of * 100).toFixed(4)}%`;
  Object.assign(heading.style, { left: pct(mx - vx, vw), top: pct(my - vy, vh), width: pct(mw, vw), height: pct(mh, vh) });
  heading.style.setProperty('--slice-end-font', `${+(MESSAGE_SLOT.fontSize / vw * 100).toFixed(4)}cqw`);
  stage.append(svg, heading);

  const side = h('div', 'slice-end-side');
  const gifts = h('div', 'slice-end-gifts');
  if (model.keepsake) {
    const card = faceEl('div', model.keepsake, 'slice-keepsake');
    card.setAttribute('role', 'img');
    card.dataset.keepsake = model.keepsake;
    gifts.append(card);
  }
  if (model.stickers.length) {
    const list = h('ul', 'slice-stickers');
    list.setAttribute('role', 'list');
    list.setAttribute('aria-label', NEW_VS09_STRINGS.stickerLabel);
    for (const symbol of model.stickers) list.append(sticker(symbol));
    gifts.append(list);
  }
  // 今天的音 once, as live gifts-column text over the praise (layout.end heading
  // slot, 14 px CSS); a p, since the message stays the screen's one h2. Omitted
  // when there are no stickers: the praise line stands alone (Lead, 2026-12-07).
  let giftsHeading: HTMLElement | null = null;
  if (model.stickers.length) {
    giftsHeading = h('p', 'slice-end-heading', NEW_VS09_STRINGS.stickerLabel);
    giftsHeading.dataset.end = 'heading';
  }
  // Praise (live text, both endings): names the stickers that follow it, or
  // invites the child back when there are none. Not the heading.
  const praise = h('p', 'slice-end-praise', model.praise);
  praise.dataset.end = 'praise';
  const actions = h('div', 'slice-v9-actions');
  actions.append(button(REUSED_VS09.playAgain, 'play-again', true), button(STRINGS.toTitle, 'title'));
  // The only numbers on the screen, folded away for the grown-up (native details).
  const adult = h('details', 'slice-end-adult');
  adult.dataset.end = 'adult';
  adult.append(h('summary', undefined, model.adult.label), h('p', undefined, model.adult.text));
  // Faint (or a win with nothing to show): no empty gift box, the buttons sit by the art.
  if (giftsHeading) side.append(giftsHeading);
  side.append(praise);
  if (gifts.childElementCount) side.append(gifts);
  else main.dataset.gifts = 'none';
  side.append(actions, adult);
  main.append(stage, side);

  const sizer = new ResizeObserver(() => fitGifts(gifts));
  sizer.observe(gifts);
  return {
    el: main,
    refreshMotion() {},
    destroy: () => sizer.disconnect(),
  };
}

/** After the view is in the document: size the gifts once, synchronously. */
export function fitEnd(main: HTMLElement): void {
  const gifts = main.querySelector<HTMLElement>('.slice-end-gifts');
  if (gifts) fitGifts(gifts);
}
