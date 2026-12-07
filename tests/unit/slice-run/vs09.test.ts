import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getCard } from '../../../src/data/cards';
import { ENEMIES } from '../../../src/data/enemies';
import { canPlay } from '../../../src/game/combat';
import { SLICE_MAP, sliceEncounter } from '../../../src/slice/run/map';
import { SLICE_CARD_POOL } from '../../../src/slice/run/rewards';
import * as run from '../../../src/slice/run/run';
import { loadSliceRun, saveSliceRun } from '../../../src/slice/run/save';
import { endScreenModel, isKeepsakePick, restHealAmount, restHealText, rewardChoices } from '../../../src/slice/ui/endModel';
import * as copy from '../../../src/slice/ui/strings';

const glyph = (id: string) => getCard(id).zhuyin;
const pool = new Set(SLICE_CARD_POOL.map(glyph));
function roundtrip(s: run.SliceRun) {
  let raw = '';
  const storage = { setItem: (_: string, value: string) => { raw = value; }, getItem: () => raw };
  expect(saveSliceRun(s, storage)).toBe(true);
  const loaded = loadSliceRun(storage); expect(loaded).not.toBeNull(); return loaded!;
}
// As in VS-08, raise hero HP for deterministic coverage of later encounters.
function winning(seed: number, policy: number, offer?: (s: run.SliceRun) => void) {
  const s = run.createSliceRun(seed); expect(s.phase).toBe('title');
  s.hp = s.maxHp = 1000; run.startRun(s);
  let fights = 0, rests = 0, rewards = 0, boss = 0, keepsake = false;
  for (let actions = 0; s.phase !== 'end' && actions < 3000; actions++) {
    if (s.phase === 'map') {
      const id = run.availableChoices(s)[seed % run.availableChoices(s).length]!;
      run.chooseNode(s, id);
      if (id === 'rest') rests++; else { fights++; if (id === 'boss') boss++; }
    } else if (s.phase === 'fight') {
      const c = s.combat!;
      const card = c.hand.find(x => canPlay(c, x.uid));
      if (card) { const prompt = run.playCard(s, card.uid); expect(run.answerCast(s, prompt.answerTokens)).toBe(true); }
      else run.endTurn(s);
    } else if (s.phase === 'rest') {
      expect(restHealText(roundtrip(s))).toBe(restHealText(s)); run.rest(s);
    } else if (s.phase === 'reward') {
      offer?.(s); rewards++;
      expect(rewardChoices(roundtrip(s))).toEqual(rewardChoices(s));
      const unseen = s.rewards.find(id => !s.deck.some(owned => glyph(owned) === glyph(id)));
      const id = policy === 0 ? unseen ?? s.rewards[0]! : policy === 1 ? s.rewards[0]! : policy === 2 ? 'skip' : (rewards % 2 ? unseen ?? s.rewards[0]! : 'skip');
      if (isKeepsakePick(s)) keepsake = true;
      run.pickReward(s, id);
    }
  }
  expect(s.phase).toBe('end');
  return { s, fights, rests, rewards, boss, keepsake };
}

describe('G5 reward rule', () => {
  it('limits unseen symbols across at least 1,000 offers from real runs', () => {
    let offers = 0, unseenOffers = 0;
    for (let seed = 1; offers < 1000; seed++) winning(seed, seed % 4, s => {
      const choices = rewardChoices(s), owned = new Set(s.deck.map(glyph));
      expect(choices).toHaveLength(3); expect(new Set(choices).size).toBe(3);
      expect(choices.every(id => SLICE_CARD_POOL.includes(id))).toBe(true);
      const unseen = choices.filter(id => !owned.has(glyph(id))).length;
      expect(unseen).toBeLessThanOrEqual(1); offers++; if (unseen === 1) unseenOffers++;
    });
    console.log(`G5 offers: ${offers}; with one unseen symbol: ${unseenOffers}`);
    expect(offers).toBeGreaterThanOrEqual(1000); expect(unseenOffers).toBeGreaterThan(0);
  }, 120000);
});

describe('AC2 run completes, both endings', () => {
  it('completes the full winning loop and round-trips all checkpoint models', () => {
    for (const seed of [1, 7, 42]) {
      const { s, fights, rests, rewards, boss, keepsake } = winning(seed, 0);
      expect({ fights, rests, boss, keepsake }).toEqual({ fights: 4, rests: 1, boss: 1, keepsake: true });
      expect(rewards).toBeGreaterThanOrEqual(2); expect(s.ending).toBe('win'); expect(s.keepsake).not.toBeNull();
      const model = endScreenModel(s); expect(model.stickers.length).toBeGreaterThan(0);
      expect(model.stickers.every(x => pool.has(x))).toBe(true);
      expect(endScreenModel(roundtrip(s))).toEqual(model);
    }
  });
  it('faints on the first fight without any correct answers', () => {
    for (const seed of [1, 7, 42]) {
      const s = run.createSliceRun(seed); run.startRun(s); run.chooseNode(s, run.availableChoices(s)[0]!);
      for (let i = 0; s.phase === 'fight' && i < 100; i++) run.endTurn(s);
      expect(s.phase).toBe('end'); expect(s.ending).toBe('faint');
      expect(endScreenModel(s).stickers).toEqual([]); expect(endScreenModel(roundtrip(s))).toEqual(endScreenModel(s));
    }
  });
});

describe('VS-09 end models', () => {
  it('shows the actual capped rest healing at full, near max, and low HP', () => {
    expect(restHealAmount(40)).toBe(16); expect(restHealAmount(1)).toBe(1);
    for (const [hp, shown] of [[40, 0], [35, 5], [10, 16]]) {
      const s = run.createSliceRun(1); run.startRun(s); s.step = 3; run.chooseNode(s, 'rest'); s.maxHp = 40; s.hp = hp!;
      expect(restHealText(s)).toBe(`+${shown}`); run.rest(s); expect(s.hp - hp!).toBe(shown);
    }
  });
  it('sorts stickers and uses the same order in praise for both endings', () => {
    const s = run.createSliceRun(1); expect(() => endScreenModel(s)).toThrow();
    s.phase = 'end'; s.ending = 'win'; s.keepsake = 'bo'; s.answeredSymbols = ['ㄏ', 'ㄅ', 'ㄌ', 'ㄆ', 'ㄅ', '❓'];
    expect(endScreenModel(s)).toMatchObject({ ending: 'win', artPose: 'cheer', heroPose: 'idle', message: copy.REUSED_CHEER, stickers: ['ㄅ', 'ㄆ', 'ㄌ', 'ㄏ'], praise: '你認得了 ㄅ ㄆ ㄌ ㄏ', keepsake: 'bo' });
    s.answeredSymbols = ['ㄏ', 'ㄎ', 'ㄍ', 'ㄌ', 'ㄊ', 'ㄇ', 'ㄆ', 'ㄅ'];
    expect(endScreenModel(s).stickers).toEqual(['ㄅ', 'ㄆ', 'ㄇ', 'ㄊ', 'ㄌ', 'ㄍ', 'ㄎ', 'ㄏ']);
    s.ending = 'faint'; expect(endScreenModel(s)).toMatchObject({ artPose: 'faint', heroPose: 'faint', message: run.FAINT_TEXT, praise: '你認得了 ㄅ ㄆ ㄇ ㄊ ㄌ ㄍ ㄎ ㄏ', keepsake: null });
    s.answeredSymbols = []; expect(endScreenModel(s).praise).toBe('下次再一起認注音');
    s.ending = 'win'; expect(endScreenModel(s).praise).toBe('下次再一起認注音');
  });
  it('counts real correct and wrong casts for the adult line', () => {
    const s = run.createSliceRun(1); run.startRun(s); run.chooseNode(s, run.availableChoices(s)[0]!);
    let card = s.combat!.hand.find(x => canPlay(s.combat!, x.uid))!;
    let prompt = run.playCard(s, card.uid); expect(run.answerCast(s, prompt.answerTokens)).toBe(true);
    card = s.combat!.hand.find(x => canPlay(s.combat!, x.uid))!;
    prompt = run.playCard(s, card.uid); expect(run.answerCast(s, ['❓'])).toBe(false);
    s.phase = 'end'; s.ending = 'faint';
    const model = endScreenModel(s);
    expect(model.adult).toEqual({ label: '給大人看', text: `答對 1 題，答錯 1 題，認得 ${model.stickers.length} 個音`, right: 1, wrong: 1, known: model.stickers.length });
  });
  it('returns ordered reward copies and recognizes only the boss reward', () => {
    const s = run.createSliceRun(1); expect(() => rewardChoices(s)).toThrow(); expect(isKeepsakePick(s)).toBe(false);
    s.phase = 'reward'; s.rewards = ['bo', 'mo', 'po']; const choices = rewardChoices(s); choices.pop(); expect(s.rewards).toHaveLength(3);
    expect(isKeepsakePick(s)).toBe(false); s.step = SLICE_MAP.length - 1; expect(isKeepsakePick(s)).toBe(true);
    run.pickReward(s, 'skip'); expect(endScreenModel(s).keepsake).toBeNull();
  });
  it('checks every VS-09 source line', () => {
    const source = readFileSync('src/slice/ui/strings.ts', 'utf8');
    const block = source.slice(source.indexOf('export const REUSED_VS09'), source.indexOf('/* VS-06'));
    const cites = [...block.matchAll(/\/\/ (src\/[\w/.]+):(\d+)[^\n]*\n\s*(\w+): '([^']+)'/g)];
    expect(cites.map(m => m[3]).sort()).toEqual(Object.keys(copy.REUSED_VS09).sort());
    for (const [, file, line, key, value] of cites) {
      expect(value).toBe(copy.REUSED_VS09[key as keyof typeof copy.REUSED_VS09]);
      expect(readFileSync(file!, 'utf8').split('\n')[Number(line) - 1], `${file}:${line}`).toContain(value);
    }
  });
});

describe('AC6 child copy', () => {
  it('keeps slice strings and shipped slice content gentle and Traditional', () => {
    const encounters = SLICE_MAP.flat().filter(n => n.kind !== 'rest').map(n => sliceEncounter(n.id)!);
    const content = [
      ...Object.values(copy.STRINGS), ...Object.values(copy.NEW_VS05_STRINGS), ...Object.values(copy.NEW_VS06_STRINGS), ...Object.values(copy.NEW_VS09_STRINGS).filter((value): value is string => typeof value === 'string'),
      ...Object.values(copy.REUSED_TITLE_LABELS), ...Object.values(copy.REUSED_VS05), ...Object.values(copy.REUSED_VS06), ...Object.values(copy.REUSED_VS09), copy.REUSED_CHEER, run.FAINT_TEXT,
      restHealText(run.createSliceRun(1)), ...SLICE_CARD_POOL.flatMap(id => [getCard(id).name, getCard(id).description]),
      ...encounters.flatMap(e => [e.name, ...e.enemyIds.map(id => ENEMIES[id]!.name)]),
    ];
    const s = run.createSliceRun(1); s.phase = 'end';
    for (const ending of ['win', 'faint'] as const) { s.ending = ending; const model = endScreenModel(s); content.push(model.message, model.praise, model.adult.label, model.adult.text); }
    s.answeredSymbols = ['ㄏ', 'ㄅ']; content.push(endScreenModel(s).praise, copy.NEW_VS09_STRINGS.adultLine(2, 1, 2));
    const forbidden = /[%％]|run over|死|失敗|等第|分數|成績|名次|第一名|你好棒|[A-Za-z\u00c0-\u024f]|[们这个来时说么对开关东车学战斗处声体点胜败场级选择张让还没画]/i;
    for (const value of content) expect(value, value).not.toMatch(forbidden);
    expect(copy.NEW_VS09_STRINGS).toMatchObject({ stickerLabel: '今天的音', praisePrefix: '你認得了', praiseNone: '下次再一起認注音', adultLabel: '給大人看' });
    expect(copy.NEW_VS09_STRINGS.adultLine(2, 1, 2)).toBe('答對 2 題，答錯 1 題，認得 2 個音');
  });
});

describe('VS-09 replaces the reward and rest stubs', () => {
  it('leaves no stub string, key or branch in the slice', () => {
    expect(Object.keys(copy.STRINGS).filter(k => k.startsWith('stub'))).toEqual([]);
    for (const file of ['src/slice/ui/strings.ts', 'src/slice/ui/screens.ts', 'src/slice/ui/endings.ts']) {
      const source = readFileSync(file, 'utf8');
      expect(source, file).not.toContain('還沒做好');
      expect(source, file).not.toMatch(/STUB \(VS-0[59]/);
      expect(source, file).not.toContain('skip-reward');
    }
  });
});

describe('VS-A08 rev1 end-screen wiring', () => {
  it('shows 今天的音 once as the gifts heading, then praise, then stickers; no per-sticker label', () => {
    const source = readFileSync('src/slice/ui/endings.ts', 'utf8');
    // The heading reuses stickerLabel: no new kid-facing string.
    expect(copy.NEW_VS09_STRINGS.stickerLabel).toBe('今天的音');
    expect(source).toMatch(/h\('p', 'slice-end-heading', NEW_VS09_STRINGS\.stickerLabel\)/);
    expect(source).toMatch(/dataset\.end = 'heading'/);
    // Heading is created only when there are stickers; the zero case has praise alone.
    expect(source).toMatch(/if \(model\.stickers\.length\) \{[\s\S]*?giftsHeading = h\('p', 'slice-end-heading'/);
    expect(source).toMatch(/if \(giftsHeading\) side\.append\(giftsHeading\);\s*side\.append\(praise\);/);
    // DOM order when stickers exist: heading, praise, then the gifts box.
    expect(source).toMatch(/side\.append\(praise\);\s*if \(gifts\.childElementCount\) side\.append\(gifts\);/);
    // Stickers carry only the live glyph.
    expect(source).not.toMatch(/slots\.label/);
    expect(source).not.toMatch(/'label'/);
    const css = readFileSync('src/slice/ui/endings.css', 'utf8');
    const heading = /\.slice-end-heading \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(heading).toMatch(/font-size: 14px;/);
    expect(heading).toMatch(/font-weight: 700;/);
    expect(heading).toMatch(/color: var\(--r-ink\);/);
    expect(css).toMatch(/\.slice-sticker \{[^}]*aspect-ratio: 160 \/ 164;/);
    expect(css).not.toMatch(/160 \/ 204/);
  });
});
