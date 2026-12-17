/**
 * VS-06 cast panel. Opens over the battle board when run.ts playCard has set
 * run.prompt (the shipped zhuyinProvider prompt, with the G1 bank). It answers
 * only through run.ts (answerCastOutcome, useHint) and saves with the host's
 * persist after every run change. UI-only state (tapped tokens, FX playing,
 * whether the read-aloud line shows, the speaker pose) lives in this closure;
 * it is never saved and never decides an outcome.
 *
 * Every control is a real DOM <button> with a VS-A06 face behind it; every
 * glyph, word and label is live HTML text on the recipe's slot box.
 * Behaviour mirrors the shipped panel (src/ui/castView.ts): cue pane by mode,
 * answer slots, the bank, ⌫ 🗑️ ✓, 💡 once per fight, 🔊 replay, the answer
 * reveal with 繼續 ▶ after a miss. There is no close, skip or Escape.
 */
import { speakCue } from '../../game/speech';
import { speakableMathQuestion } from '../../game/casting/math/speech';
import type { CastingPrompt } from '../../game/casting/types';
import { renderArt, type ArtFigure } from '../render/artTree';
import { col } from '../render/theme';
import { answerCastOutcome, useHint, type CastOutcome, type SliceRun } from '../run/run';
import {
  aimWrongFx, CAST_PACK, CAST_RECIPES, fitSlotFont, fxFrame, lerpXf, poseTransforms, showPicture, slotOffset, slotRole,
  TOKEN_RECIPE, tokenKind, xfString, type CastRecipe, type NodeXf,
} from './castModel';
import {
  isFallbackForPrompt, readAloudAtOpen, sayCueWord, SPEECH_FALLBACK_EVENT, stopCastVoice, voiceCastOpen, voiceReplayCue,
} from './castVoice';
import { REUSED_VS05, REUSED_VS06 } from './strings';
import './cast.css';

export interface CastPanelHost {
  run(): SliceRun;
  /** Save the run (saveSliceRun) after a run change. */
  persist(): void;
  reducedMotion(): boolean;
  /** The cast is over and its FX are done: the board may re-render now. */
  finished(outcome: Exclude<CastOutcome, 'retry'>, prompt: CastingPrompt): void;
}

type RecipeKey = keyof typeof CAST_RECIPES;
type Phase = 'ask' | 'retry' | 'right' | 'wrong';

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function vars(el: HTMLElement, values: Record<string, number>): void {
  for (const [k, v] of Object.entries(values)) el.style.setProperty(k, String(+v.toFixed(3)));
}

/** A recipe face on a box the size of its hit target; the svg may reach past it (shadow, halo). */
function faceBox(key: RecipeKey, pose: string): { box: HTMLElement; fig: ArtFigure; recipe: CastRecipe } {
  const recipe = CAST_RECIPES[key];
  const hit = recipe.hitTarget?.box ?? recipe.faceBox;
  const box = h('span', 'slice-cast-facebox');
  vars(box, { '--vw': recipe.viewBox[2], '--vh': recipe.viewBox[3], '--hx': hit[0], '--hy': hit[1], '--hw': hit[2], '--hh': hit[3] });
  const fig = renderArt(recipe, CAST_PACK, { pose, params: 'merge' });
  fig.svg.classList.add('slice-cast-face');
  fig.svg.setAttribute('aria-hidden', 'true');
  fig.svg.setAttribute('focusable', 'false');
  box.append(fig.svg);
  return { box, fig, recipe };
}

/** 聲調 marks sit high in the em box: drop the ink this many token units (on top of selectedOffset). */
const TONE_GLYPH_NUDGE = 5;
/** Art: ˇ reads heavy at the recipe's 700. */
const TONE_GLYPH_WEIGHT = 600;

/** Live text on a slot box, positioned in the face box's own units (moves with the face). */
function slotText(recipe: CastRecipe, slotName: string, text: string, state: string, cls = ''): HTMLElement {
  const slot = recipe.slots[slotName]!;
  const [ox, oy] = slotOffset(slot, state);
  const tone = cls.includes('slice-cast-tone-glyph');
  const span = h('span', `slice-cast-slottext ${cls}`.trim(), text);
  vars(span, {
    '--sx': slot.box[0], '--sy': slot.box[1], '--sw': slot.box[2], '--sh': slot.box[3],
    '--fs': slot.fontSize ?? 24, '--ox': ox, '--oy': oy,
    ...(tone ? { '--tone-nudge': TONE_GLYPH_NUDGE } : {}),
  });
  span.style.color = col(slotRole(slot, state));
  span.style.fontWeight = String(tone ? TONE_GLYPH_WEIGHT : slot.fontWeight ?? 700);
  span.dataset.glyph = '';
  span.dataset.slot = slotName;
  span.dataset.state = state;
  span.setAttribute('aria-hidden', 'true');
  return span;
}

/** VS-15: a count question that opens with 11..20 of one icon, split into rows of five; else null. */
export function countRows(question: string): { rows: string[][]; rest: string } | null {
  const chars = [...question];
  const icon = chars[0];
  if (!icon || !/\p{Extended_Pictographic}/u.test(icon)) return null;
  let n = 0;
  while (chars[n] === icon) n++;
  if (n < 11 || n > 20) return null;
  const rows: string[][] = [];
  for (let i = 0; i < n; i += 5) rows.push(chars.slice(i, Math.min(n, i + 5)));
  // The rest keeps its leading space, so the paragraph's textContent is still the whole question.
  return { rows, rest: chars.slice(n).join('') };
}

export function createCastPanel(host: CastPanelHost, opts: { voice: boolean }) {
  let prompt = structuredClone(host.run().prompt!);
  let phase: Phase = 'ask';
  let tapped: { index: number; token: string }[] = [];
  let readAloud = readAloudAtOpen(prompt);
  let speaking = false;
  let fxDone = false;
  let raf = 0;
  let timers: number[] = [];
  let stopOpen: () => void = () => {};
  let speaker: ArtFigure | null = null;
  const figs = new Map<HTMLElement, { fig: ArtFigure; rest: string }>();

  const backdrop = h('div', 'slice-cast-backdrop');
  const panel = h('div', 'slice-cast');
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', REUSED_VS05.spell);
  panel.tabIndex = -1;
  panel.dataset.battle = 'cast';
  backdrop.append(panel);

  const single = (): boolean => prompt.inputMode === 'singleChoice';
  const needed = (): number => (single() ? 1 : prompt.answerTokens.length);
  // Like the shipped session.hintSpell: set when 💡 returned the spelling for this prompt.
  let hintShown = !!prompt.hintRevealedAnswer;
  const hinted = (): boolean => hintShown;
  const hintUsed = (): boolean => !!host.run().combat?.parentHintUsed;

  function speakerPose(): string {
    return readAloud ? 'unavailable' : speaking ? 'playing' : 'idle';
  }

  function syncSpeaker(): void {
    speaker?.setPose(speakerPose());
    const line = panel.querySelector<HTMLElement>('[data-cast="read-aloud"]');
    if (line) line.hidden = !readAloud;
  }

  function speakingUntil(): () => void {
    speaking = true;
    syncSpeaker();
    return () => {
      speaking = false;
      syncSpeaker();
    };
  }

  function onFallback(event: Event): void {
    if (!isFallbackForPrompt(prompt, (event as CustomEvent<{ text?: string }>).detail?.text)) return;
    readAloud = true;
    syncSpeaker();
  }
  window.addEventListener(SPEECH_FALLBACK_EVENT, onFallback);

  /* ---------- pieces ---------- */

  function speakerEl(): HTMLElement {
    const recipe = CAST_RECIPES.speaker;
    const wrap = h('div', 'slice-cast-speaker');
    vars(wrap, {
      '--vw': recipe.viewBox[2], '--vh': recipe.viewBox[3],
      '--hx': recipe.hitTarget!.box[0], '--hy': recipe.hitTarget!.box[1], '--hw': recipe.hitTarget!.box[2], '--hh': recipe.hitTarget!.box[3],
    });
    const fig = renderArt(recipe, CAST_PACK, { pose: speakerPose(), params: 'merge' });
    fig.svg.classList.add('slice-cast-speaker-art');
    fig.svg.setAttribute('aria-hidden', 'true');
    fig.svg.setAttribute('focusable', 'false');
    speaker = fig;
    const button = h('button', 'slice-cast-speaker-btn');
    button.type = 'button';
    button.dataset.key = 'speaker';
    button.dataset.cast = 'speaker';
    button.setAttribute('aria-label', REUSED_VS06.replay);
    button.addEventListener('click', () => {
      if (prompt.gateId === 'math') sayCueWord(prompt, false, speakingUntil());
      else voiceReplayCue(prompt, speakingUntil());
    });
    // Adult read-aloud line in the speaker's readAloud slot (VS-A06), shown when speech fails.
    const slot = recipe.slots.readAloud!;
    const text = `${REUSED_VS06.readAloud}「${prompt.cue.text}」`;
    const line = h('p', 'slice-cast-read-aloud', text);
    line.dataset.cast = 'read-aloud';
    line.dataset.glyph = '';
    line.setAttribute('role', 'status');
    line.hidden = !readAloud;
    vars(line, { '--sx': slot.box[0], '--sy': slot.box[1], '--sw': slot.box[2], '--sh': slot.box[3], '--fs': fitSlotFont(slot, text.length) });
    line.style.color = col(slot.role);
    line.style.fontWeight = String(slot.fontWeight ?? 600);
    wrap.append(fig.svg, button, line);
    return wrap;
  }

  function pictureEl(): HTMLElement {
    const recipe = CAST_RECIPES.pictureFrame;
    const wrap = h('div', 'slice-cast-picture');
    wrap.dataset.cast = 'picture';
    vars(wrap, { '--vw': recipe.viewBox[2], '--vh': recipe.viewBox[3] });
    const fig = renderArt(recipe, CAST_PACK, { pose: 'idle', params: 'merge' });
    fig.svg.classList.add('slice-cast-picture-art');
    fig.svg.setAttribute('aria-hidden', 'true');
    fig.svg.setAttribute('focusable', 'false');
    const place = (name: string, text: string, fs: number): HTMLElement => {
      const slot = recipe.slots[name]!;
      const span = h('span', `slice-cast-picture-slot`, text);
      vars(span, { '--sx': slot.box[0], '--sy': slot.box[1], '--sw': slot.box[2], '--sh': slot.box[3], '--fs': fs });
      span.style.color = col(slot.role);
      span.dataset.slot = name;
      span.dataset.glyph = '';
      return span;
    };
    const emoji = place('picture', prompt.cue.emoji, 64);
    emoji.setAttribute('aria-hidden', 'true');
    const word = place('word', prompt.cue.text, recipe.slots.word!.fontSize ?? 22);
    word.dataset.cast = 'word';
    wrap.append(fig.svg, emoji, word);
    return wrap;
  }

  function kidLine(): HTMLElement {
    const p = h('p', 'slice-cast-kid');
    p.dataset.cast = 'kid';
    if (phase === 'wrong') {
      p.textContent = REUSED_VS05.answer;
      p.dataset.cast = 'answer-label';
    } else if (prompt.gateId === 'math') {
      const text = prompt.retry ? `${prompt.cue.text} 再數數看` : prompt.cue.text;
      const groups = countRows(prompt.cue.text);
      if (groups) {
        // VS-15: 11..20 icons in rows of five (the first ten as one block), then the question.
        p.setAttribute('role', 'img');
        p.setAttribute('aria-label', text);
        p.dataset.countRows = String(groups.rows.length);
        const block = h('span', 'slice-cast-count');
        block.setAttribute('aria-hidden', 'true');
        for (const icons of groups.rows) {
          const row = h('span', 'slice-cast-count-row');
          row.dataset.countRow = String(icons.length);
          for (const icon of icons) {
            const span = h('span', 'slice-cast-count-icon', icon);
            span.setAttribute('aria-hidden', 'true');
            row.append(span);
          }
          block.append(row);
        }
        const rest = h('span', 'slice-cast-count-text', prompt.retry ? `${groups.rest} 再數數看` : groups.rest);
        rest.setAttribute('aria-hidden', 'true');
        p.append(block, rest);
      } else {
        p.textContent = text;
      }
      p.dataset.glyph = '';
    } else if (prompt.gateId === 'zhuyin') {
      // castView.ts:320 (👉 拼注音) for recognize, :326 (👂 拼注音) for the listen modes.
      p.textContent = prompt.mode === 'recognize' ? `👉 ${REUSED_VS05.spell}` : REUSED_VS06.listen;
    }
    return p;
  }

  function slotsEl(): HTMLElement {
    const row = h('div', 'slice-cast-slots');
    row.setAttribute('aria-label', REUSED_VS05.spellArea);
    row.dataset.battle = 'slots';
    const reveal = phase === 'wrong';
    const shown = reveal ? prompt.answerTokens : tapped.map((t) => t.token);
    if (reveal) {
      row.dataset.cast = 'reveal';
      row.setAttribute('aria-label', `${REUSED_VS05.answer} ${prompt.correctSpell}`);
    }
    for (let i = 0; i < Math.max(needed(), shown.length); i++) {
      const slot = h('span', 'slice-cast-slot', shown[i]);
      slot.dataset.glyph = '';
      if (shown[i]) slot.dataset.filled = 'true';
      else {
        // role=img so the 空格 name is exposed; a bare span's aria-label is often ignored.
        slot.setAttribute('role', 'img');
        slot.setAttribute('aria-label', REUSED_VS06.emptySlot);
      }
      if (shown[i] && tokenKind(shown[i]!) === 'tone') {
        slot.dataset.kind = 'tone';
        // ˙ (U+02D9) already sits at the optical center; the high-mark nudge would drop it to a period.
        vars(slot, { '--tone-nudge': shown[i] === '˙' ? 0 : TONE_GLYPH_NUDGE });
      }
      row.append(slot);
    }
    return row;
  }

  function hintTarget(): number {
    if (!hinted() || phase !== 'ask' || single()) return -1;
    const want = prompt.answerTokens[tapped.length];
    return prompt.choiceTokens.findIndex((t, i) => t === want && !tapped.some((x) => x.index === i));
  }

  function tokenButton(token: string, index: number, lit: number): HTMLButtonElement {
    const kind = single() ? null : tokenKind(token);
    const used = tapped.some((t) => t.index === index);
    const full = tapped.length >= needed();
    const state = used && !single() ? 'selected' : index === lit ? 'hint' : 'idle';
    const key: RecipeKey = kind ? TOKEN_RECIPE[kind] : 'choice';
    const { box, fig, recipe } = faceBox(key, state);
    box.append(slotText(recipe, kind ? 'glyph' : 'option', token, state, kind === 'tone' ? 'slice-cast-tone-glyph' : ''));
    const b = h('button', kind ? 'slice-cast-token' : 'slice-cast-choice');
    b.type = 'button';
    b.dataset.token = token;
    b.dataset.key = `t${index}`;
    if (kind) b.dataset.kind = kind;
    b.dataset.state = state;
    // castView.ts:454 (`聲調 ${sym}` for tone keys).
    b.setAttribute('aria-label', kind === 'tone' ? `${REUSED_VS05.tone} ${token}` : token);
    if (used) b.setAttribute('aria-pressed', 'true');
    const off = phase !== 'ask' || used || (full && !single());
    if (off) {
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
    }
    b.append(box);
    figs.set(b, { fig, rest: state });
    pressable(b, box, recipe, kind ? 'glyph' : 'option');
    b.addEventListener('click', () => onToken(index, token));
    return b;
  }

  /** Pointer press: the face sinks (VS-A06 pressed) and its text moves with it. */
  function pressable(b: HTMLButtonElement, box: HTMLElement, recipe: CastRecipe, slotName: string): void {
    const set = (pressed: boolean): void => {
      const entry = figs.get(b);
      if (!entry || b.disabled) return;
      const state = pressed ? 'pressed' : entry.rest;
      entry.fig.setPose(state);
      const old = box.querySelector('.slice-cast-slottext');
      if (old) old.replaceWith(slotText(recipe, slotName, old.textContent ?? '', state, old.classList.contains('slice-cast-tone-glyph') ? 'slice-cast-tone-glyph' : ''));
      b.dataset.state = state;
    };
    b.addEventListener('pointerdown', () => set(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => set(false));
  }

  function bankEl(): HTMLElement {
    const bank = h('div', single() ? 'slice-cast-choices' : 'slice-cast-bank');
    bank.dataset.cast = 'bank';
    const lit = hintTarget();
    prompt.choiceTokens.forEach((token, index) => bank.append(tokenButton(token, index, lit)));
    return bank;
  }

  function ctrl(face: string, label: string, key: string, onClick: () => void, primary = false): HTMLButtonElement {
    const b = h('button', `slice-btn slice-cast-ctrl${primary ? ' slice-btn-primary' : ''}`, face);
    b.type = 'button';
    b.dataset.battle = key;
    b.dataset.key = key;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', onClick);
    return b;
  }

  function controlsEl(): HTMLElement {
    const row = h('div', 'slice-cast-controls');
    row.dataset.cast = 'controls';
    if (phase === 'wrong') {
      if (fxDone) {
        // castView.ts:92: the reveal waits for 繼續 ▶ (no timer here).
        const next = h('button', 'slice-btn slice-btn-primary slice-cast-ctrl slice-cast-continue', REUSED_VS06.continue);
        next.type = 'button';
        next.dataset.battle = 'continue';
        next.dataset.key = 'continue';
        next.addEventListener('click', () => host.finished('fizzle', prompt));
        row.append(next);
      }
      return row;
    }
    if (phase === 'retry') {
      const { box, fig, recipe } = faceBox('again', 'idle');
      box.append(slotText(recipe, 'label', REUSED_VS06.again, 'idle'));
      const b = h('button', 'slice-cast-again');
      b.type = 'button';
      b.dataset.battle = 'again';
      b.dataset.key = 'again';
      b.setAttribute('aria-label', REUSED_VS06.again);
      b.append(box);
      figs.set(b, { fig, rest: 'idle' });
      pressable(b, box, recipe, 'label');
      b.addEventListener('click', () => {
        phase = 'ask';
        tapped = [];
        draw('t0');
      });
      row.append(b);
      return row;
    }
    if (single()) return row;
    const busy = phase !== 'ask';
    const back = ctrl('⌫', REUSED_VS06.back, 'back', () => {
      tapped.pop();
      draw(tapped.length ? 'back' : 'first');
    });
    back.disabled = busy || tapped.length === 0;
    const clear = ctrl('🗑️', REUSED_VS05.clear, 'clear', () => {
      tapped = [];
      draw('first');
    });
    clear.disabled = busy || tapped.length === 0;
    const submit = ctrl('✓', REUSED_VS05.submit, 'submit', onSubmit, true);
    submit.disabled = busy || tapped.length !== needed();
    row.append(back, clear, submit);
    return row;
  }

  function hintEl(): HTMLElement {
    const row = h('div', 'slice-cast-hint-row');
    const used = hintUsed();
    const { box, fig } = faceBox('hint', used ? 'off' : 'available');
    const b = h('button', 'slice-cast-hint');
    b.type = 'button';
    b.dataset.battle = 'hint';
    b.dataset.key = 'hint';
    b.dataset.pose = fig.pose;
    // castView.ts:552-556, 注音 in a fight: 家長協助（顯示完整拼法，本場一次） / 家長協助已用完.
    const label = used ? REUSED_VS06.hintUsed : `${REUSED_VS06.hintLabel}（${REUSED_VS06.hintNote}${REUSED_VS06.hintOnce}）`;
    b.setAttribute('aria-label', label);
    const text = h('span', 'slice-cast-hint-label slice-cast-adult', label);
    b.append(box, text);
    if (used || phase !== 'ask') {
      b.disabled = true;
      b.setAttribute('aria-disabled', 'true');
    }
    b.addEventListener('click', () => {
      if (phase !== 'ask' || !useHint(host.run())) return;
      hintShown = true;
      host.persist();
      prompt = structuredClone(host.run().prompt!);
      draw('first');
    });
    row.append(b);
    if (hinted() && phase !== 'wrong') {
      const reveal = h('p', 'slice-cast-hint-answer');
      reveal.dataset.cast = 'hint-answer';
      reveal.append(h('span', 'slice-cast-adult', REUSED_VS06.hintAnswer), h('span', 'slice-cast-hint-spell', prompt.correctionText));
      row.append(reveal);
    }
    return row;
  }

  /* ---------- draw ---------- */

  function focusKey(key: string | null): void {
    if (!key) {
      panel.focus({ preventScroll: true });
      return;
    }
    const pick = (sel: string) => panel.querySelector<HTMLButtonElement>(`${sel}:not(:disabled)`);
    const target = key === 'first'
      ? pick('.slice-cast-token, .slice-cast-choice')
      : pick(`[data-key="${key}"]`);
    (target ?? pick('[data-key="submit"]') ?? pick('.slice-cast-token, .slice-cast-choice') ?? pick('button'))?.focus({ preventScroll: true });
  }

  function draw(focus: string | null): void {
    figs.clear();
    const showPic = prompt.gateId === 'zhuyin' && showPicture(prompt.mode);
    panel.dataset.mode = prompt.mode;
    panel.dataset.gate = prompt.gateId;
    panel.dataset.picture = String(showPic);
    if (phase === 'ask' || phase === 'retry') delete panel.dataset.fx;
    else panel.dataset.fx = fxDone ? 'done' : phase;
    const parts: HTMLElement[] = [speakerEl()];
    if (showPic) parts.push(pictureEl());
    parts.push(kidLine(), slotsEl(), bankEl(), controlsEl());
    if (!single()) parts.push(hintEl());
    panel.replaceChildren(...parts);
    focusKey(focus);
  }

  function onToken(index: number, token: string): void {
    if (phase !== 'ask') return;
    if (single()) {
      tapped = [{ index, token }];
      onSubmit();
      return;
    }
    if (tapped.some((t) => t.index === index) || tapped.length >= needed()) return;
    tapped.push({ index, token });
    if (tapped.length >= needed()) {
      draw('submit');
      return;
    }
    // Keep focus in the bank: the next enabled token after this one.
    const after = prompt.choiceTokens.findIndex((_, i) => i > index && !tapped.some((t) => t.index === i));
    draw(after >= 0 ? `t${after}` : 'first');
  }

  function onSubmit(): void {
    if (phase !== 'ask' || tapped.length !== needed()) return;
    stopOpen();
    stopCastVoice();
    const outcome = answerCastOutcome(host.run(), tapped.map((t) => t.token));
    host.persist();
    if (outcome === 'retry') {
      prompt = structuredClone(host.run().prompt!);
      phase = 'retry';
      tapped = [];
      draw('again');
      if (opts.voice) speakCue('再數數看', { onEnd: speakingUntil() });
      return;
    }
    phase = outcome === 'success' ? 'right' : 'wrong';
    draw(null);
    if (phase === 'wrong') {
      // Show and speak the right answer: the word again, by its clip or Web Speech.
      if (prompt.gateId === 'zhuyin') sayCueWord(prompt, false, speakingUntil());
      else if (opts.voice) speakCue(speakableMathQuestion(prompt.correctionText), { onEnd: speakingUntil() });
      playFx('wrong', () => {
        fxDone = true;
        draw('continue');
      });
    } else {
      playFx('right', () => host.finished('success', prompt));
    }
  }

  /* ---------- FX ---------- */

  function playFx(kind: 'right' | 'wrong', done: () => void): void {
    const recipe = kind === 'right' ? CAST_RECIPES.fxRight : CAST_RECIPES.fxWrong;
    const state = recipe.states[kind]!;
    const keyframes = state.keyframes ?? [];
    const reduced = host.reducedMotion() || keyframes.length < 2;
    const fig = renderArt(recipe, CAST_PACK, { pose: reduced ? 'static' : keyframes[0]!.pose, params: 'merge' });
    fig.svg.setAttribute('aria-hidden', 'true');
    fig.svg.setAttribute('focusable', 'false');
    fig.svg.classList.add('slice-cast-fx-art');
    const layer = h('div', 'slice-cast-fx');
    layer.dataset.fxKind = kind;
    layer.append(fig.svg);
    backdrop.append(layer);
    // Size from CSS (--fx-size), centred on the answer (right) or aimed at it (wrong).
    const size = layer.getBoundingClientRect().width || 160;
    const k = size / recipe.viewBox[2];
    const center = (recipe as CastRecipe & { anchor?: { center?: [number, number] } }).anchor?.center ?? [100, 100];
    const target = panel.querySelector('[data-battle="slots"]')!.getBoundingClientRect();
    const answer = { x: target.left + target.width / 2, y: target.top + target.height / 2 };
    let at = answer;
    let rot = 0;
    if (kind === 'wrong') {
      // Beside the answer, never on the child's tokens: up-left when there is room, else down-left.
      const vw = document.documentElement.clientWidth;
      const vh = document.documentElement.clientHeight;
      const up = answer.y - size * 1.1 >= 0;
      at = {
        x: Math.min(vw - size / 2, Math.max(size / 2, answer.x - size * 0.95)),
        y: Math.min(vh - size / 2, Math.max(size / 2, answer.y + (up ? -1 : 1) * size * 0.55)),
      };
      rot = aimWrongFx(at, answer, k);
    }
    layer.style.left = `${at.x - center[0] * k}px`;
    layer.style.top = `${at.y - center[1] * k}px`;
    layer.style.transformOrigin = `${center[0] * k}px ${center[1] * k}px`;
    layer.style.transform = `rotate(${rot}deg)`;
    layer.dataset.rot = String(rot);
    if (reduced) {
      layer.style.opacity = '1';
      const hold = kind === 'right' ? state.reducedMotion?.holdMs ?? 500 : 0;
      timers.push(window.setTimeout(done, hold));
      return;
    }
    const cache = new Map<string, Map<string, NodeXf>>();
    const xfs = (pose: string) => {
      if (!cache.has(pose)) cache.set(pose, poseTransforms(recipe, pose));
      return cache.get(pose)!;
    };
    let start = -1;
    const step = (now: number): void => {
      if (!backdrop.isConnected) return;
      if (start < 0) start = now;
      const f = fxFrame(keyframes, now - start);
      if (fig.pose !== f.to) fig.setPose(f.to);
      const a = xfs(f.from);
      const b = xfs(f.to);
      for (const g of fig.svg.querySelectorAll<SVGGElement>('g[data-node]')) {
        const to = b.get(g.dataset.node!);
        if (to) g.setAttribute('transform', xfString(lerpXf(a.get(g.dataset.node!), to, f.u)));
      }
      layer.style.opacity = String(+f.opacity.toFixed(3));
      if (f.done) {
        done();
        return;
      }
      raf = requestAnimationFrame(step);
    };
    layer.style.opacity = String(keyframes[0]!.opacity ?? 1);
    raf = requestAnimationFrame(step);
  }

  /* ---------- open ---------- */

  draw(null);
  if (opts.voice) {
    const end = speakingUntil();
    if (prompt.gateId === 'math') sayCueWord(prompt, false, end);
    else stopOpen = voiceCastOpen(prompt, end);
  }

  return {
    el: backdrop,
    /** Focus goes to the first token when the panel opens. */
    focus(): void {
      focusKey('first');
    },
    destroy(): void {
      stopOpen();
      cancelAnimationFrame(raf);
      for (const t of timers) window.clearTimeout(t);
      timers = [];
      window.removeEventListener(SPEECH_FALLBACK_EVENT, onFallback);
    },
  };
}
