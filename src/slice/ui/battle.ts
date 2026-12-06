/**
 * VS-05 battle board. Renders entirely from the VS-03 SliceRun (run.combat,
 * run.prompt, run.hp) and changes it only through run.ts (playCard, endTurn;
 * the VS-06 cast panel answers with answerCastOutcome / useHint), saving with
 * saveSliceRun after every action. UI-only state (picked target, last cast
 * feedback, whether the restart notice was seen, which prompt already had its
 * voice, enemy HP before an action for the VS-08 hurt and defeated states)
 * lives in this closure; it is never saved and never decides an outcome.
 */
import { getCard } from '../../data/cards';
import { CHARACTERS } from '../../data/characters';
import { ENEMIES } from '../../data/enemies';
import { canPlay, cardTargetType, livingEnemies, type CombatState } from '../../game/combat';
import { endTurn, playCard, type SliceRun } from '../run/run';
import { sliceEncounter } from '../run/map';
import { renderArt, type ArtFigure, type ArtRecipe } from '../render/artTree';
import { createIntentChip } from '../render/chips';
import { col } from '../render/theme';
import {
  bossPhase, cardFace, chipsForEnemy, defeatedBoss, enemyHpSnapshot, enemyName, enemyPose, figureBox, FRAME_LAYOUT,
  FRAME_RECIPES, HERO_RECIPE, hurtEnemyIds, MONSTER_RECIPES, monsterRecipeId, PACKS, type CardFace,
} from './battleModel';
import { fxFrame, lerpXf, poseTransforms, xfString, type FxKeyframe, type NodeXf } from './castModel';
import { createCastPanel } from './castPanel';
import { NEW_VS05_STRINGS, REUSED_VS05, REUSED_VS06, STRINGS } from './strings';
import './battle.css';

const ns = 'http://www.w3.org/2000/svg';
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

type Focus = 'heading' | 'hand' | 'cast' | 'keep' | 'continue' | null;

/** A VS-A04 `states` entry (hurt, defeated); artTree ignores states, the board plays them. */
interface RecipeState { duration: number; keyframes: FxKeyframe[]; reducedMotion?: { pose?: string } }

function recipeState(recipe: ArtRecipe, name: string): RecipeState | null {
  return (recipe as ArtRecipe & { states?: Record<string, RecipeState> }).states?.[name] ?? null;
}

const poseCache = new Map<string, Map<string, NodeXf>>();
function poseXfs(recipe: ArtRecipe, pose: string): Map<string, NodeXf> {
  const key = `${recipe.id}:${pose}`;
  if (!poseCache.has(key)) poseCache.set(key, poseTransforms(recipe, pose));
  return poseCache.get(key)!;
}

interface EnemyFig { fig: ArtFigure; recipe: ArtRecipe; col: HTMLElement; hold: string }
interface Play { fig: ArtFigure; recipe: ArtRecipe; keyframes: FxKeyframe[]; start: number; end(): void }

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
  let feedback: string | null = null;
  let acted = false;
  let figures: ArtFigure[] = [];
  let frame = 0;
  let sizer: ResizeObserver | null = null;
  let main: HTMLElement | null = null;
  let cast: ReturnType<typeof createCastPanel> | null = null;
  /** 老師 opens each prompt once, not again on a redraw. */
  let voicedPrompt: string | null = null;
  /** Enemy HP when the open cast began or before end turn: who to play hurt / defeated on. */
  let hpBefore: Record<string, number> | null = null;
  let enemyFigs = new Map<string, EnemyFig>();
  /** Recipe states being tweened; the idle loop leaves their figures alone. */
  let plays: Play[] = [];
  let timers: number[] = [];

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
      for (const p of [...plays]) p.end();
      for (const f of figures) f.still();
      return;
    }
    const step = (time: number) => {
      if (!main?.isConnected) return;
      for (const p of [...plays]) stepPlay(p, time);
      for (const f of figures) if (!plays.some((p) => p.fig === f)) f.tick(time / 1000);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
  }

  function stepPlay(p: Play, time: number): void {
    if (p.start < 0) p.start = time;
    const f = fxFrame(p.keyframes, time - p.start);
    if (p.fig.pose !== f.to) p.fig.setPose(f.to);
    const a = poseXfs(p.recipe, f.from);
    const b = poseXfs(p.recipe, f.to);
    for (const g of p.fig.svg.querySelectorAll<SVGGElement>('g[data-node]')) {
      const to = b.get(g.dataset.node!);
      if (to) g.setAttribute('transform', xfString(lerpXf(a.get(g.dataset.node!), to, f.u)));
    }
    if (f.done) p.end();
  }

  /**
   * VS-08: play a recipe state on an enemy (hurt: then back to its held pose;
   * defeated: stays down). The svg is absolutely placed and never takes
   * pointer events, so a pose never moves the layout or a hit box. Reduced
   * motion shows the state's static pose for the same beat.
   */
  function playState(id: string, name: 'hurt' | 'defeated'): void {
    const entry = enemyFigs.get(id);
    const state = entry && recipeState(entry.recipe, name);
    if (!entry || !state?.keyframes.length) return;
    const { fig, recipe, col, hold } = entry;
    const last = state.keyframes.at(-1)!.pose;
    const rest = name === 'hurt' ? hold : last;
    if (name === 'hurt') col.dataset.hurt = 'true';
    let ended = false;
    const end = (): void => {
      if (ended) return;
      ended = true;
      plays = plays.filter((p) => p.fig !== fig);
      fig.setPose(rest);
      delete col.dataset.hurt;
    };
    if (host.reducedMotion()) {
      fig.setPose(state.reducedMotion?.pose ?? last);
      if (name === 'hurt') timers.push(window.setTimeout(end, state.duration));
      return;
    }
    // The flinch starts from the pose on screen (the boss may be holding bigHit).
    const keyframes = state.keyframes.map((k, i) => (i === 0 && name === 'hurt' ? { ...k, pose: hold } : k));
    plays = plays.filter((p) => p.fig !== fig);
    const play: Play = { fig, recipe, keyframes, start: -1, end };
    plays.push(play);
    // First frame now (same clock as requestAnimationFrame), so the held pose never flashes.
    stepPlay(play, performance.now());
  }

  /** Hurt on every living enemy that lost HP since `before`, defeated on each one it downed. */
  function playHits(before: Record<string, number> | null): void {
    if (!before) return;
    const c = combat();
    for (const id of hurtEnemyIds(before, c)) playState(id, 'hurt');
    for (const unit of c.enemies) {
      if ((before[unit.id] ?? 0) > 0 && (!unit.alive || unit.hp <= 0)) playState(unit.id, 'defeated');
    }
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

  /**
   * One shared board scale so everything fits; boss stays ~1.67× fodder.
   * With --board-stack (narrow portrait) the hero and the enemies sit on two
   * rows, each with the full width, sharing the height.
   */
  function fitBoard(board: HTMLElement): void {
    const rect = board.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const drop = Number(board.style.getPropertyValue('--fig-drop')) || 0;
    const cols = [...board.querySelectorAll<HTMLElement>('.slice-board-col')];
    const enemies = board.querySelector<HTMLElement>('.slice-enemies');
    const boardStyle = getComputedStyle(board);
    const enemyGaps = enemies ? parseFloat(getComputedStyle(enemies).columnGap) * (enemies.children.length - 1) : 0;
    const stacked = boardStyle.getPropertyValue('--board-stack').trim() === '1';
    const rows = stacked
      ? [{ cols: cols.filter((el) => !enemies?.contains(el)), gaps: 16 }, { cols: cols.filter((el) => enemies?.contains(el)), gaps: enemyGaps + 16 }]
      : [{ cols, gaps: parseFloat(boardStyle.columnGap) * (board.children.length - 1) + enemyGaps + 16 }];
    let scaleW = MAX_BOARD_SCALE;
    // Column height at scale s is fixed + grows * s; a row is its tallest column.
    const heights = rows.map((row) => {
      let sumW = 0;
      let fixedW = 0;
      const parts = row.cols.map((colEl) => {
        const fig = colEl.querySelector<HTMLElement>('.slice-fig')!;
        const body = Number(fig.style.getPropertyValue('--body-h'));
        const figV = fig.offsetHeight + parseFloat(getComputedStyle(fig).marginBottom);
        fixedW += colEl.offsetWidth - fig.offsetWidth;
        sumW += Number(fig.style.getPropertyValue('--box-w'));
        // Chips, stats, padding: everything in the column that does not scale.
        return { fixed: colEl.offsetHeight - figV, grows: body + drop };
      });
      if (sumW) scaleW = Math.min(scaleW, (rect.width - row.gaps - fixedW) / sumW);
      return parts;
    });
    const freeH = rect.height - parseFloat(boardStyle.rowGap) * (rows.length - 1) - 8;
    const boardH = (s: number) => heights.reduce((sum, parts) => sum + Math.max(0, ...parts.map((p) => p.fixed + p.grows * s)), 0);
    // Rows stack, so solve boardH(s) = freeH (it only grows with s).
    let scaleV = 0;
    let hi = MAX_BOARD_SCALE;
    for (let i = 0; i < 24; i++) {
      const mid = (scaleV + hi) / 2;
      if (boardH(mid) <= freeH) scaleV = mid; else hi = mid;
    }
    let scale = Math.max(0.3, Math.min(MAX_BOARD_SCALE, scaleV, scaleW));
    // The estimate assumes each figure sets its column's size; where chips or
    // stats do instead, step down until every column sits inside the board
    // with the feet of each row on one line.
    for (let pass = 0; pass < 8; pass++) {
      board.style.setProperty('--board-scale', String(+scale.toFixed(4)));
      const fits = rows.every((row) => row.cols.every((colEl) => {
        const r = colEl.getBoundingClientRect();
        return r.top >= rect.top - 0.5 && r.bottom <= rect.bottom + 0.5 && r.left >= rect.left - 0.5 && r.right <= rect.right + 0.5
          && Math.abs(r.bottom - row.cols[0]!.getBoundingClientRect().bottom) < 1;
      }));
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
    const before = hpBefore;
    hpBefore = null;
    const s = host.run();
    // VS-08: a won boss fight holds its defeated board until 繼續 ▶ (UI only;
    // the run is already in reward, so a reload shows the reward screen).
    if (s.phase !== 'fight' && !defeatedBoss(s)) {
      host.leftFight();
      return;
    }
    render(s.phase === 'fight' ? 'hand' : 'continue');
    playHits(before);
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
    host.persist();
    render('cast');
  }

  function onEndTurn(): void {
    const s = host.run();
    if (s.prompt || s.phase !== 'fight') return;
    hpBefore = enemyHpSnapshot(combat());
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
    const pose = enemyPose(unit, c);
    // VS-08: the boss column says it is the boss, its phase and the pose it holds.
    if (ENEMIES[unit.defId]?.isBoss) {
      b.dataset.boss = 'true';
      b.dataset.phase = String(bossPhase(unit));
    }
    b.dataset.pose = pose;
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
    const fig = renderArt(recipe, PACKS.monsters, { pose });
    if (!dead) figures.push(fig);
    enemyFigs.set(unit.id, { fig, recipe, col: b, hold: pose });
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

  function hand(c: CombatState, won: boolean): HTMLElement {
    const row = h('div', 'slice-hand');
    row.dataset.battle = 'hand';
    for (const card of c.hand) {
      const face = cardFace(card, c);
      const b = h('button', 'slice-card');
      b.type = 'button';
      b.dataset.uid = card.uid;
      b.dataset.frame = face.frame;
      b.setAttribute('aria-label', face.label);
      const playable = !won && canPlay(c, card.uid);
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

  function render(focus: Focus): void {
    const s = host.run();
    // VS-08: after the boss falls the run is in reward; the board stays until 繼續 ▶.
    const won = !!defeatedBoss(s);
    if ((s.phase !== 'fight' && !won) || !s.combat) return;
    const c = s.combat;
    cancelAnimationFrame(frame);
    sizer?.disconnect();
    cast?.destroy();
    cast = null;
    figures = [];
    enemyFigs = new Map();
    plays = [];
    for (const t of timers) window.clearTimeout(t);
    timers = [];
    if (s.prompt && !hpBefore) hpBefore = enemyHpSnapshot(c);
    const active = document.activeElement as HTMLElement | null;
    const keep = focus === 'keep' && active && container.contains(active)
      ? (active.dataset.uid ? `[data-uid="${active.dataset.uid}"]` : active.dataset.enemy ? `[data-enemy="${active.dataset.enemy}"]` : null)
      : null;

    main = h('main', 'slice-shell slice-battle');
    main.dataset.screen = 'fight';
    if (won) main.dataset.defeated = 'true';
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
    const end = h('button', 'slice-btn slice-btn-primary slice-end-turn', won ? REUSED_VS06.continue : REUSED_VS05.endTurn);
    end.type = 'button';
    if (won) {
      // The one way on from the defeated board: the screens module shows the reward.
      end.dataset.battle = 'continue';
      end.addEventListener('click', () => host.leftFight());
    } else {
      end.dataset.battle = 'end-turn';
      end.disabled = !!s.prompt;
      end.addEventListener('click', onEndTurn);
    }
    side.append(energy, end);
    bottom.append(hand(c, won), side);

    main.append(bar, board, bottom);
    if (s.prompt) {
      for (const part of [bar, board, bottom]) part.inert = true;
      // VS-06: the board stays as it was until the panel's FX finish.
      cast = createCastPanel({
        run: host.run,
        persist: host.persist,
        reducedMotion: host.reducedMotion,
        finished: (outcome, prompt) => {
          feedback = outcome === 'success' ? REUSED_VS05.correct : `${REUSED_VS05.answer} ${prompt.correctSpell}`;
          after();
        },
      }, { voice: voicedPrompt !== s.prompt.id });
      voicedPrompt = s.prompt.id;
      main.append(cast.el);
    }
    main.addEventListener('keydown', onKey);
    container.replaceChildren(main);

    measureDrop(board);
    fitBoard(board);
    sizer = new ResizeObserver(() => fitBoard(board));
    sizer.observe(board);
    animate();

    if (cast) {
      cast.focus();
    } else if (won) {
      main.querySelector<HTMLElement>('[data-battle="continue"]')?.focus();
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
      : el.closest('.slice-cast-token') ? '.slice-cast-token'
        : el.closest('.slice-cast-choice') ? '.slice-cast-choice' : null;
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
      for (const t of timers) window.clearTimeout(t);
      timers = [];
      plays = [];
      sizer?.disconnect();
      cast?.destroy();
      cast = null;
      main = null;
    },
  };
}
