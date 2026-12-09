import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CastingPrompt } from '../../../src/game/casting/types';
import { phraseClipKey } from '../../../src/game/phraseClipLookup';
import { PHRASE_CLIPS } from '../../../src/data/phraseClips';
import {
  aimWrongFx, CAST_RECIPES, fitSlotFont, fxFrame, showPicture, slotOffset, slotRole, TOKEN_RECIPE, tokenKind,
  WRONG_ARROW_DEG, wrongArrowHead, wrongFxRotation, ZHUYIN_INITIALS,
} from '../../../src/slice/ui/castModel';
import { castOpenFrameKey, cueWordVoiceKey, isFallbackForPrompt, readAloudAtOpen } from '../../../src/slice/ui/castVoice';
import { NEW_VS06_STRINGS, REUSED_VS05, REUSED_VS06 } from '../../../src/slice/ui/strings';

describe('VS-06 strings', () => {
  it('adds no new kid-facing string; every reused one passes the AC6 check', () => {
    expect(Object.keys(NEW_VS06_STRINGS)).toEqual([]);
    const simplified = [...'开继续战斗觉样点层选个这来时间过关锁标题图护兽胜复头还没画奖获结发败让难无场开从'];
    for (const [key, value] of Object.entries({ ...NEW_VS06_STRINGS, ...REUSED_VS06 }) as [string, string][]) {
      expect(value.trim(), key).not.toBe('');
      expect(value, key).not.toMatch(/[%％]|死|失敗|[A-Za-z]|[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/);
      for (const ch of simplified) expect(value.includes(ch), `${key}: ${ch}`).toBe(false);
    }
  });

  it('cites a shipped source line for every reused string, and the line still has it', () => {
    const source = readFileSync('src/slice/ui/strings.ts', 'utf8');
    const start = source.indexOf('export const REUSED_VS06');
    const block = source.slice(start, source.indexOf('export const', start + 1));
    const cites = [...block.matchAll(/\/\/ (src\/[\w/.]+):(\d+)[^\n]*\n\s*(\w+): '([^']+)'/g)];
    expect(cites.map((m) => m[3]).sort()).toEqual(Object.keys(REUSED_VS06).sort());
    for (const [, file, line, key, value] of cites) {
      expect(value).toBe(REUSED_VS06[key as keyof typeof REUSED_VS06]);
      const text = readFileSync(file!, 'utf8').split('\n')[Number(line) - 1] ?? '';
      expect(text, `${key} at ${file}:${line}`).toContain(value);
    }
  });

  it('composes the 💡 label and the recognize kid line exactly as castView.ts does', () => {
    const castView = readFileSync('src/ui/castView.ts', 'utf8').split('\n');
    expect(castView[567]).toContain('家長協助（${hintNote}');
    expect(`${REUSED_VS06.hintLabel}（${REUSED_VS06.hintNote}${REUSED_VS06.hintOnce}）`).toBe('家長協助（顯示完整拼法，本場一次）');
    expect(castView[321]).toContain('👉 ${kidLine}');
    expect(castView[315]).toContain(`'${REUSED_VS05.spell}'`);
    expect(castView[55]).toContain('請大人念：「${cast.prompt.cue.text}」');
  });

  it('removes the VS-05 cast stub', () => {
    const battle = readFileSync('src/slice/ui/battle.ts', 'utf8');
    expect(battle).not.toContain('STUB (VS-06)');
    expect(readFileSync('src/slice/ui/battle.css', 'utf8')).not.toContain('STUB (VS-06)');
    expect(battle).toContain('createCastPanel');
  });
});

describe('VS-06 picture mode', () => {
  it('shows the picture only in recognize, as castView.ts:315-334 shows emoji and word', () => {
    expect(showPicture('recognize')).toBe(true);
    expect(showPicture('listen')).toBe(false);
    expect(showPicture('listenHard')).toBe(false);
    const castView = readFileSync('src/ui/castView.ts', 'utf8').split('\n').slice(314, 335).join('\n');
    // Only recognize shows the word; listen hides it (？), listenHard hides the emoji too (👂).
    expect(castView.match(/cue-word adult-read-aloud/g)).toHaveLength(1);
    expect(castView.match(/cue-word listen-hidden">？/g)).toHaveLength(2);
  });
});

describe('VS-06 token kinds', () => {
  it('splits 聲母, 韻母 and 聲調', () => {
    expect(ZHUYIN_INITIALS.size).toBe(21);
    for (const t of 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙ') expect(tokenKind(t), t).toBe('initial');
    for (const t of 'ㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦㄧㄨㄩ') expect(tokenKind(t), t).toBe('final');
    for (const t of 'ˊˇˋ˙') expect(tokenKind(t), t).toBe('tone');
    expect(TOKEN_RECIPE).toEqual({ initial: 'tokenInitial', final: 'tokenFinal', tone: 'tokenTone' });
    expect(CAST_RECIPES.tokenTone.id).toBe('cast.token.tone');
  });

  it('moves slot text with the face (pressed 3, selected 2) and uses ink.onPrimary only when selected', () => {
    for (const key of ['tokenInitial', 'tokenFinal', 'tokenTone'] as const) {
      const slot = CAST_RECIPES[key].slots.glyph!;
      expect(slotOffset(slot, 'idle')).toEqual([0, 0]);
      expect(slotOffset(slot, 'hint')).toEqual([0, 0]);
      expect(slotOffset(slot, 'pressed')).toEqual([0, 3]);
      expect(slotOffset(slot, 'selected')).toEqual([0, 2]);
      expect(['idle', 'pressed', 'hint'].map((st) => slotRole(slot, st))).toEqual(['ink', 'ink', 'ink']);
      expect(slotRole(slot, 'selected')).toBe('ink.onPrimary');
    }
    // The tone slot's authored size is 32: the panel caps the rendered size at 32 CSS px.
    expect(CAST_RECIPES.tokenTone.slots.glyph!.fontSize).toBe(32);
    const css = readFileSync('src/slice/ui/cast.css', 'utf8');
    expect(css).toMatch(/\.slice-cast-tone-glyph \{ font-size: min\(32px,/);
  });

  it('fits the read-aloud line inside its slot', () => {
    const slot = CAST_RECIPES.speaker.slots.readAloud!;
    expect(fitSlotFont(slot, 9)).toBeLessThanOrEqual(22);
    expect(fitSlotFont(slot, 9)).toBeGreaterThanOrEqual(14);
    expect(fitSlotFont(slot, 200)).toBe(14);
  });
});

describe('VS-06 FX', () => {
  it('right: 620 ms gather → burst → spread, fades in and out; wrong: 700 ms ending on settle', () => {
    const right = CAST_RECIPES.fxRight.states.right!.keyframes!;
    expect(right.at(-1)!.t).toBe(620);
    expect(fxFrame(right, 0)).toMatchObject({ from: 'gather', opacity: 0, done: false });
    expect(fxFrame(right, 300)).toMatchObject({ from: 'burst', to: 'spread', done: false });
    expect(fxFrame(right, 700)).toMatchObject({ from: 'spread', to: 'spread', opacity: 0, done: true });
    const wrong = CAST_RECIPES.fxWrong.states.wrong!.keyframes!;
    expect(wrong.at(-1)!.t).toBe(700);
    expect(fxFrame(wrong, 800)).toMatchObject({ to: 'settle', opacity: 1, done: true });
    expect(CAST_RECIPES.fxRight.states.right!.reducedMotion!.pose).toBe('static');
    expect(CAST_RECIPES.fxWrong.states.wrong!.reducedMotion!.pose).toBe('static');
  });

  it('turns fx.wrong so its arrowhead points at the answer', () => {
    expect(WRONG_ARROW_DEG).toBeCloseTo(-38.29, 2);
    expect(wrongFxRotation({ x: 0, y: 0 }, { x: 10, y: -10 * Math.tan((38.29 * Math.PI) / 180) })).toBeCloseTo(0, 1);
    // Straight left is 180°: turn by 180 + 38.29, i.e. −141.71.
    expect(wrongFxRotation({ x: 0, y: 0 }, { x: -10, y: 0 })).toBeCloseTo(-141.71, 1);
    const k = 0.8;
    for (const [center, target] of [
      [{ x: 100, y: 300 }, { x: 260, y: 120 }],
      [{ x: 300, y: 120 }, { x: 120, y: 260 }],
      [{ x: 200, y: 400 }, { x: 200, y: 150 }],
    ] as const) {
      const rot = aimWrongFx(center, target, k);
      const head = wrongArrowHead(center, rot, k);
      const toTarget = (Math.atan2(target.y - head.y, target.x - head.x) * 180) / Math.PI;
      let diff = toTarget - (WRONG_ARROW_DEG + rot);
      diff = ((diff % 360) + 540) % 360 - 180;
      expect(Math.abs(diff)).toBeLessThan(1);
    }
  });
});

const prompt = (over: Partial<CastingPrompt>): CastingPrompt => ({
  id: 'p', contentId: 'c', gateId: 'zhuyin', lessonFamilyId: 'initial:ㄅ', focusGlyph: 'ㄅ', inputMode: 'sequence',
  mode: 'recognize', cue: { text: '北', word: '北', emoji: '🧭', speechText: '北', spell: 'ㄅㄟˇ' },
  answerTokens: ['ㄅ', 'ㄟ', 'ˇ'], choiceTokens: [], correctSpell: 'ㄅㄟˇ', correctParts: ['ㄅ', 'ㄟ', 'ˇ'],
  symbolBank: [], correctionText: 'ㄅㄟˇ', ambientMana: { id: 'clear', icon: '✨', label: '' }, speechFallback: false,
  createdAt: 0, ...over,
});

describe('VS-06 voice (castVoice.ts mirrors voiceDirector.ts)', () => {
  it('opens with the shipped frame line for the mode', () => {
    expect(castOpenFrameKey({ mode: 'recognize' })).toBe('zy.recognize');
    expect(castOpenFrameKey({ mode: 'listen' })).toBe('zy.listen');
    expect(castOpenFrameKey({ mode: 'listenHard' })).toBe('zy.listenHard');
  });

  it('plays the shipped clip for a cue word with one, else null (Web Speech); never for math', () => {
    const [key, [, word, zhuyin]] = Object.entries(PHRASE_CLIPS)[0]!;
    const spell = zhuyin.split(' ')[0]!;
    const withClip = prompt({ cue: { text: word, word, emoji: '', speechText: word, spell } });
    expect(cueWordVoiceKey(withClip)).toBe(phraseClipKey(word, spell));
    expect(cueWordVoiceKey(withClip)).toBe(key);
    expect(cueWordVoiceKey(prompt({ cue: { text: '無此詞', word: '無此詞', emoji: '', speechText: '無此詞', spell: 'ㄨˊ' } }))).toBeNull();
    expect(cueWordVoiceKey({ ...withClip, gateId: 'math' })).toBeNull();
  });

  it('shows the read-aloud line without Web Speech, for a speech-fallback prompt, or on the matching event', () => {
    expect(readAloudAtOpen(prompt({}), true)).toBe(false);
    expect(readAloudAtOpen(prompt({}), false)).toBe(true);
    expect(readAloudAtOpen(prompt({ speechFallback: true }), true)).toBe(true);
    expect(isFallbackForPrompt(prompt({}), '北')).toBe(true);
    expect(isFallbackForPrompt(prompt({}), '南')).toBe(false);
    expect(isFallbackForPrompt(prompt({}), undefined)).toBe(false);
  });
});

describe('VS-06 imports', () => {
  /** Every module the slice reaches through relative imports. */
  function reach(entry: string, seen = new Set<string>()): Set<string> {
    if (seen.has(entry)) return seen;
    seen.add(entry);
    // `import type` is erased at build time, so it pulls nothing into the slice.
    const src = readFileSync(entry, 'utf8').replace(/import type\s*\{[^}]*\}\s*from\s*['"][^'"]+['"];?/g, '');
    for (const m of src.matchAll(/(?:import|export)[^'"]*?from\s*['"](\.[^'"]+)['"]|import\s*\(\s*['"](\.[^'"]+)['"]\s*\)|import\s+['"](\.[^'"]+)['"]/g)) {
      const spec = m[1] ?? m[2] ?? m[3]!;
      const base = normalize(join(dirname(entry), spec));
      const file = [`${base}.ts`, base, join(base, 'index.ts')].find((f) => f.endsWith('.ts') && existsSync(f));
      if (file) reach(file, seen);
    }
    return seen;
  }

  it('never pulls the shipped run state, voiceDirector, castView or runtime into the slice', () => {
    const all = reach('src/slice/ui/screens.ts');
    expect(all.has('src/slice/ui/castPanel.ts')).toBe(true);
    expect(all.has('src/game/voice.ts')).toBe(true);
    expect(all.has('src/game/speech.ts')).toBe(true);
    for (const banned of ['src/game/state.ts', 'src/ui/voiceDirector.ts', 'src/ui/castView.ts', 'src/ui/runtime.ts']) {
      expect(all.has(banned), banned).toBe(false);
    }
  });

  it('keeps colours to VS-A01 roles: no hex, rgb or hsl in the new panel files', () => {
    for (const file of ['src/slice/ui/castPanel.ts', 'src/slice/ui/castModel.ts', 'src/slice/ui/castVoice.ts', 'src/slice/ui/cast.css', 'src/slice/run/castBank.ts']) {
      expect(readFileSync(file, 'utf8'), file).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(?:rgb|rgba|hsl|hsla)\(/);
    }
  });
});
