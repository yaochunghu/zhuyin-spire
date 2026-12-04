/**
 * VS-05 battle board. Renders entirely from the VS-03 SliceRun (run.combat,
 * run.prompt, run.hp) and changes it only through run.ts (playCard,
 * answerCast, endTurn), saving with saveSliceRun after every action. UI-only
 * state (picked target, tapped tokens, last cast feedback, whether the restart
 * notice was seen) lives in this closure; it is never saved and never decides
 * an outcome.
 */
import { getCard } from '../../data/cards';
import { CHARACTERS } from '../../data/characters';
import { canPlay, cardTargetType, livingEnemies, type CombatState } from '../../game/combat';
import { answerCast, endTurn, playCard, type SliceRun } from '../run/run';
import { sliceEncounter } from '../run/map';
import { renderArt, type ArtFigure, type ArtRecipe } from '../render/artTree';
import { createIntentChip } from '../render/chips';
import { col } from '../render/theme';
import {
  cardFace, chipsForEnemy, enemyName, enemyPose, figureBox, FRAME_LAYOUT, FRAME_RECIPES, HERO_RECIPE,
  MONSTER_RECIPES, monsterRecipeId, PACKS, type CardFace,
} from './battleModel';
import { NEW_VS05_STRINGS, REUSED_VS05, STRINGS } from './strings';
import './battle.css';

const ns = 'http://www.w3.org/2000/svg';
const TONES = new Set(['ˊ', 'ˇ', 'ˋ', '˙']);
/** Hero box is narrower than its body is tall; monsters are squat or winged. */
const HERO_BOX_W = 0.8;
const MONSTER_BOX_W = 1.3;
/** The shared board scale grows into free space up to this. */
const MAX_BOARD_SCALE = 1.5;

export interface BattleHost {
  run(): SliceRun;
  persist(): void;
  /** The run left the fight (reward or end); the screens module takes over. */
  leftFight(): void;
  reducedMotion(): boolean;
}

type Focus = 'heading' | 'hand' | 'cast' | 'keep' | null;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function figureEl(recipe: ArtRecipe, figure: ArtFigure, boxW: number): HTMLElement {
  const box = figureBox(recipe);
  const wrap = h('div', 'slice-fig');
  for (const [k, v] of Object.entries({
    '--body-h': box.bodyH, '--box-w': box.bodyH * boxW, '--svg-w': box.svgW, '--svg-h': box.svgH,
    '--foot-x': box.footX, '--foot-y': box.footY,
  })) wrap.style.setProperty(k, String(+v.toFixed(3)));
  figure.svg.setAttribute('aria-hidden', 'true');
  figure.svg.setAttribute('focusable', 'false');
  figure.svg.classList.add('slice-fig-art');
  wrap.append(figure.svg);
  return wrap;
}

/** VS-A02 frame with live text in its slots (face space + faceOrigin). */
function cardSvg(face: CardFace): SVGSVGElement {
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

export function createBattleScreen(container: HTMLElement, host: BattleHost) {
  let targetId: string | null = null;
  let tapped: { index: number; token: string }[] = [];
  let feedback: string | null = null;
  let acted = false;
  let figures: ArtFigure[] = [];
  let frame = 0;
  let sizer: ResizeObserver | null = null;
  let main: HTMLElement | null = null;

  function combat(): CombatState {
    return host.run().combat!;
  }

  function target(c: CombatState): string | null {
    const living = livingEnemies(c);
    return living.find((e) => e.id === targetId)?.id ?? living[0]?.id ?? null;
  }

  function animate(): void {
    cancelAnimationFrame(frame);
    if (host.reducedMotion()) {
      for (const f of figures) f.still();
      return;
    }
    const step = (time: number) => {
      if (!main?.isConnected) return;
      for (const f of figures) f.tick(time / 1000);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  /**
   * How far any figure's art reaches below its foot anchor, in px at board
   * scale 1 (the hero's shoes). Measured once per render, before the idle loop
   * moves anything; stats go below it so they never cover the feet.
   */
  function measureDrop(board: HTMLElement): void {
    let drop = 0;
    for (const fig of board.querySelectorAll<HTMLElement>('.slice-fig')) {
      const art = fig.querySelector('svg')!;
      const clip = art.getBoundingClientRect().bottom;
      let bottom = -Infinity;
      for (const part of art.children) bottom = Math.max(bottom, part.getBoundingClientRect().bottom);
      drop = Math.max(drop, Math.min(bottom, clip) - fig.getBoundingClientRect().bottom);
    }
    board.style.setProperty('--fig-drop', String(Math.ceil(Math.max(0, drop)) + 2));
  }

  /** One shared board scale so everything fits; boss stays ~1.67× fodder. */
  function fitBoard(board: HTMLElement): void {
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const drop = Number(board.style.getPropertyValue('--fig-drop')) || 0;
    const cols = [...board.querySelectorAll<HTMLElement>('.slice-board-col')];
    const enemies = board.querySelector<HTMLElement>('.slice-enemies');
    const gaps = parseFloat(getComputedStyle(board).columnGap) * (board.children.length - 1)
      + (enemies ? parseFloat(getComputedStyle(enemies).columnGap) * (enemies.children.length - 1) : 0) + 16;
    let scaleV = MAX_BOARD_SCALE;
    let sumW = 0;
    let fixedW = 0;
    for (const colEl of cols) {
      const fig = colEl.querySelector<HTMLElement>('.slice-fig')!;
      const body = Number(fig.style.getPropertyValue('--body-h'));
      const figV = fig.offsetHeight + parseFloat(getComputedStyle(fig).marginBottom);
      // Chips, stats, padding: everything in the column that does not scale.
      scaleV = Math.min(scaleV, (rect.height - (colEl.offsetHeight - figV) - 8) / (body + drop));
      fixedW += colEl.offsetWidth - fig.offsetWidth;
      sumW += Number(fig.style.getPropertyValue('--box-w'));
    }
    let scale = Math.max(0.3, Math.min(MAX_BOARD_SCALE, scaleV, (rect.width - gaps - fixedW) / sumW));
    // The estimate assumes each figure sets its column's size; where chips or
    // stats do instead, step down until every column sits inside the board.
    for (let pass = 0; pass < 8; pass++) {
      board.style.setProperty('--board-scale', String(+scale.toFixed(4)));
      const fits = cols.every((colEl) => {
        const r = colEl.getBoundingClientRect();
        return r.top >= rect.top - 0.5 && r.bottom <= rect.bottom + 0.5 && r.left >= rect.left - 0.5 && r.right <= rect.right + 0.5
          && Math.abs(r.bottom - cols[0]!.getBoundingClientRect().bottom) < 1;
      });
      if (fits || scale <= 0.3) break;
      scale = Math.max(0.3, scale * 0.92);
    }
  }


  function focusHand(): void {
    const card = main?.querySelector<HTMLButtonElement>('.slice-card:not(:disabled)');
    (card ?? main?.querySelector<HTMLButtonElement>('[data-battle="end-turn"]'))?.focus();
  }

  function after(): void {
    host.persist();
    if (host.run().phase !== 'fight') host.leftFight();
    else render('hand');
  }

  function onPlay(uid: string): void {
    const s = host.run();
    const c = combat();
    if (s.prompt || !canPlay(c, uid)) return;
    const card = c.hand.find((x) => x.uid === uid)!;
    const kind = cardTargetType(getCard(card.defId));
    const picked = target(c);
    const targets = kind === 'singleEnemy' ? (picked ? [picked] : [])
      : kind === 'allEnemies' ? livingEnemies(c).map((e) => e.id) : [];
    playCard(s, uid, targets);
    acted = true;
    feedback = null;
    tapped = [];
    host.persist();
    render('cast');
  }

  function onSubmit(): void {
    const s = host.run();
    const prompt = s.prompt;
    if (!prompt || tapped.length !== prompt.answerTokens.length) return;
    const correct = answerCast(s, tapped.map((t) => t.token));
    feedback = correct ? REUSED_VS05.correct : `${REUSED_VS05.answer} ${prompt.correctSpell}`;
    tapped = [];
    after();
  }

  function onEndTurn(): void {
    const s = host.run();
    if (s.prompt || s.phase !== 'fight') return;
    endTurn(s);
    acted = true;
    feedback = null;
    after();
  }

  function header(s: SliceRun, notice: string | null): HTMLElement {
    const bar = h('header', 'slice-bar slice-battle-bar');
    const heading = h('h2', undefined, sliceEncounter(s.encounter ?? '')?.name ?? '');
    heading.tabIndex = -1;
    heading.dataset.screenHeading = '';
    const status = h('p', 'slice-battle-notice', notice ?? '');
    status.setAttribute('role', 'status');
    status.dataset.battle = 'notice';
    if (notice === NEW_VS05_STRINGS.restartNotice) status.dataset.restart = 'true';
    const hp = h('p', 'slice-hp');
    hp.append(h('span', undefined, STRINGS.hp), ' ', h('span', 'slice-hp-value', `${combat().heroHp} / ${combat().heroMaxHp}`));
    hp.querySelector('.slice-hp-value')!.setAttribute('data-hero-hp', '');
    const actions = h('div', 'slice-bar-actions');
    const title = h('button', 'slice-btn', STRINGS.toTitle);
    title.type = 'button';
    title.dataset.action = 'title';
    actions.append(title);
    bar.append(heading, status, hp, actions);
    return bar;
  }

  function heroCol(c: CombatState): HTMLElement {
    const colEl = h('div', 'slice-board-col slice-hero');
    const fig = renderArt(HERO_RECIPE, PACKS.hero, { pose: 'idle' });
    figures.push(fig);
    const box = figureEl(HERO_RECIPE, fig, HERO_BOX_W);
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', CHARACTERS.echoMage.name);
    const stats = h('p', 'slice-stats');
    const block = h('span', undefined, `${REUSED_VS05.block} `);
    const value = h('span', undefined, String(c.block));
    value.dataset.heroBlock = '';
    block.append(value);
    stats.append(block);
    colEl.append(box, stats);
    return colEl;
  }

  function enemyCol(c: CombatState, unitId: string, picked: string | null, multi: boolean): HTMLElement {
    const unit = c.enemies.find((e) => e.id === unitId)!;
    const recipe = MONSTER_RECIPES[monsterRecipeId(unit.defId)];
    const dead = !unit.alive || unit.hp <= 0;
    const b = h('button', 'slice-board-col slice-enemy');
    b.type = 'button';
    b.dataset.enemy = unit.id;
    b.dataset.recipe = recipe.id;
    if (dead) {
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
    }
    const pressed = !dead && unit.id === picked;
    b.setAttribute('aria-pressed', String(pressed));
    const chips = chipsForEnemy(unit, c);
    const name = enemyName(unit.defId);
    b.setAttribute('aria-label', [
      name,
      `${STRINGS.hp} ${unit.hp} / ${unit.maxHp}`,
      `${REUSED_VS05.block} ${unit.block}`,
      ...chips.map((chip) => chip.label),
    ].join('，'));
    const chipRow = h('span', 'slice-chips');
    for (const chip of chips) {
      const rig = createIntentChip(chip.kind, { value: chip.value, pencil: 'off' });
      // Follow the page theme: drop the rig's inline light-theme role values.
      rig.svg.removeAttribute('style');
      rig.svg.classList.add('slice-chip');
      rig.svg.setAttribute('role', 'img');
      rig.svg.setAttribute('aria-label', chip.label);
      rig.svg.dataset.chip = chip.kind;
      if (chip.value !== undefined) rig.svg.dataset.value = chip.value;
      const vb = rig.svg.getAttribute('viewBox')!.split(' ').map(Number);
      rig.svg.style.setProperty('--chip-ar', String(+(vb[2]! / vb[3]!).toFixed(4)));
      chipRow.append(rig.svg);
    }
    const fig = renderArt(recipe, PACKS.monsters, { pose: enemyPose(unit, c) });
    if (!dead) figures.push(fig);
    const stats = h('span', 'slice-stats');
    const hp = h('span', undefined, `${STRINGS.hp} `);
    const hpValue = h('span', undefined, `${unit.hp} / ${unit.maxHp}`);
    hpValue.dataset.enemyHp = '';
    hp.append(hpValue);
    const block = h('span', undefined, `${REUSED_VS05.block} `);
    const blockValue = h('span', undefined, String(unit.block));
    blockValue.dataset.enemyBlock = '';
    block.append(blockValue);
    stats.append(hp, block);
    b.append(chipRow, figureEl(recipe, fig, MONSTER_BOX_W), stats);
    b.addEventListener('click', () => {
      if (dead || host.run().prompt) return;
      targetId = unit.id;
      for (const other of main!.querySelectorAll<HTMLElement>('.slice-enemy')) {
        other.setAttribute('aria-pressed', String(other === b));
      }
    });
    if (!multi) b.dataset.only = 'true';
    return b;
  }

  function hand(c: CombatState): HTMLElement {
    const row = h('div', 'slice-hand');
    row.dataset.battle = 'hand';
    for (const card of c.hand) {
      const face = cardFace(card, c);
      const b = h('button', 'slice-card');
      b.type = 'button';
      b.dataset.uid = card.uid;
      b.dataset.frame = face.frame;
      b.setAttribute('aria-label', face.label);
      const playable = canPlay(c, card.uid);
      if (!playable) {
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
      }
      b.append(cardSvg(face));
      b.addEventListener('click', () => onPlay(card.uid));
      row.append(b);
    }
    return row;
  }

  // STUB (VS-06): the real cast panel (💡 hint, clips, 再算一次) replaces this.
  // It shows the shipped prompt the way src/ui/castView.ts does for the adult:
  // cue emoji + word, the token bank, the tapped tokens, clear and submit.
  function castPanel(s: SliceRun): HTMLElement {
    const prompt = s.prompt!;
    const single = prompt.inputMode === 'singleChoice';
    const needed = single ? 1 : prompt.answerTokens.length;
    const backdrop = h('div', 'slice-cast-backdrop');
    const panel = h('div', 'slice-cast');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', REUSED_VS05.spell);
    panel.dataset.battle = 'cast';
    const cue = h('div', 'slice-cast-cue');
    const emoji = h('span', 'slice-cast-emoji', prompt.cue.emoji);
    emoji.setAttribute('aria-hidden', 'true');
    cue.append(emoji, h('span', 'slice-cast-word adult-read-aloud', prompt.cue.text), h('span', 'slice-cast-kid', `👉 ${REUSED_VS05.spell}`));
    const slots = h('div', 'slice-cast-slots');
    slots.setAttribute('aria-label', REUSED_VS05.spellArea);
    slots.dataset.battle = 'slots';
    for (let i = 0; i < needed; i++) {
      const slot = h('span', 'slice-cast-slot', tapped[i]?.token ?? '·');
      slot.dataset.glyph = '';
      if (tapped[i]) slot.dataset.filled = 'true';
      slots.append(slot);
    }
    const bank = h('div', 'slice-cast-bank');
    const full = tapped.length >= needed;
    prompt.choiceTokens.forEach((token, index) => {
      const b = h('button', 'slice-cast-token', token);
      b.type = 'button';
      b.dataset.token = token;
      b.setAttribute('aria-label', TONES.has(token) ? `${REUSED_VS05.tone} ${token}` : token);
      const used = tapped.some((t) => t.index === index);
      if (used || (full && !single)) {
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
      }
      b.addEventListener('click', () => {
        if (single) tapped = [{ index, token }];
        else if (!used && tapped.length < needed) tapped.push({ index, token });
        renderCast(tapped.length >= needed ? 'submit' : 'token');
      });
      bank.append(b);
    });
    const controls = h('div', 'slice-cast-controls');
    const clear = h('button', 'slice-btn slice-cast-ctrl', '🗑️');
    clear.type = 'button';
    clear.dataset.battle = 'clear';
    clear.setAttribute('aria-label', REUSED_VS05.clear);
    clear.disabled = tapped.length === 0;
    clear.addEventListener('click', () => {
      tapped = [];
      renderCast('token');
    });
    const submit = h('button', 'slice-btn slice-btn-primary slice-cast-ctrl', '✓');
    submit.type = 'button';
    submit.dataset.battle = 'submit';
    submit.setAttribute('aria-label', REUSED_VS05.submit);
    submit.disabled = tapped.length !== needed;
    submit.addEventListener('click', onSubmit);
    controls.append(clear, submit);
    panel.append(cue, slots, bank, controls);
    backdrop.append(panel);
    return backdrop;
  }

  function renderCast(focus: 'token' | 'submit'): void {
    const old = main?.querySelector('.slice-cast-backdrop');
    if (!old || !host.run().prompt) return;
    const next = castPanel(host.run());
    old.replaceWith(next);
    const first = next.querySelector<HTMLButtonElement>('.slice-cast-token:not(:disabled)');
    const submit = next.querySelector<HTMLButtonElement>('[data-battle="submit"]')!;
    (focus === 'submit' && !submit.disabled ? submit : first ?? submit).focus();
  }

  function render(focus: Focus): void {
    const s = host.run();
    if (s.phase !== 'fight' || !s.combat) return;
    const c = s.combat;
    cancelAnimationFrame(frame);
    sizer?.disconnect();
    figures = [];
    const active = document.activeElement as HTMLElement | null;
    const keep = focus === 'keep' && active && container.contains(active)
      ? (active.dataset.uid ? `[data-uid="${active.dataset.uid}"]` : active.dataset.enemy ? `[data-enemy="${active.dataset.enemy}"]` : null)
      : null;

    main = h('main', 'slice-shell slice-battle');
    main.dataset.screen = 'fight';
    const notice = s.restartedFight && !acted ? NEW_VS05_STRINGS.restartNotice : feedback;
    const bar = header(s, notice);

    const board = h('section', 'slice-board');
    board.setAttribute('aria-label', REUSED_VS05.battlefield);
    const enemies = h('div', 'slice-enemies');
    const picked = target(c);
    const multi = livingEnemies(c).length > 1;
    for (const unit of c.enemies) enemies.append(enemyCol(c, unit.id, picked, multi));
    board.append(heroCol(c), enemies);

    const bottom = h('div', 'slice-bottom');
    const side = h('div', 'slice-side');
    const energy = h('p', 'slice-energy');
    const energyValue = h('span', undefined, `${c.energy} / ${c.maxEnergy}`);
    energyValue.dataset.energy = '';
    energy.append(`${REUSED_VS05.energy} `, energyValue);
    const end = h('button', 'slice-btn slice-btn-primary slice-end-turn', REUSED_VS05.endTurn);
    end.type = 'button';
    end.dataset.battle = 'end-turn';
    end.disabled = !!s.prompt;
    end.addEventListener('click', onEndTurn);
    side.append(energy, end);
    bottom.append(hand(c), side);

    main.append(bar, board, bottom);
    if (s.prompt) {
      for (const part of [bar, board, bottom]) part.inert = true;
      main.append(castPanel(s));
    }
    main.addEventListener('keydown', onKey);
    container.replaceChildren(main);

    measureDrop(board);
    fitBoard(board);
    sizer = new ResizeObserver(() => fitBoard(board));
    sizer.observe(board);
    animate();

    if (s.prompt) {
      main.querySelector<HTMLButtonElement>('.slice-cast-token:not(:disabled)')?.focus();
    } else if (focus === 'heading') {
      main.querySelector<HTMLElement>('[data-screen-heading]')?.focus();
    } else if (focus === 'hand') {
      focusHand();
    } else if (keep) {
      main.querySelector<HTMLElement>(keep)?.focus();
    }
  }

  // Arrow keys move within the hand and within the enemy row; Tab, Enter and Space are native.
  function onKey(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const el = event.target as HTMLElement;
    const group = el.closest('.slice-card') ? '.slice-card' : el.closest('.slice-enemy') ? '.slice-enemy'
      : el.closest('.slice-cast-token') ? '.slice-cast-token' : null;
    if (!group || !main) return;
    const items = [...main.querySelectorAll<HTMLButtonElement>(`${group}:not(:disabled)`)];
    const index = items.indexOf(el.closest(group) as HTMLButtonElement);
    if (index < 0 || items.length < 2) return;
    event.preventDefault();
    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
    const next = items[(index + step + items.length) % items.length]!;
    next.focus();
    next.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }

  return {
    render,
    /** Reduced motion or theme changed: restart or freeze the idle loops. */
    refreshMotion(): void {
      if (main?.isConnected) animate();
    },
    destroy(): void {
      cancelAnimationFrame(frame);
      sizer?.disconnect();
      main = null;
    },
  };
}
