import { describe, expect, it, vi } from 'vitest';
import { restHealAmount } from '../../../src/data/balance';
import * as run from '../../../src/slice/run/run';
import {
  loadSliceRun,
  saveSliceRun,
  SLICE_RUN_KEY,
  MAX_SLICE_SAVE_SIZE,
} from '../../../src/slice/run/save';
import { SLICE_KEY_PREFIX } from '../../../src/slice/shell/settings';

function memory() {
  let raw = '';
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    setRaw: (value: string) => {
      raw = value;
    },
  };
}

function fight(s: run.SliceRun) {
  let count = 0;
  while (s.phase === 'fight' && count++ < 200) {
    const c = s.combat!;
    const card = c.hand.find((x) => x.defId === 'bo' && c.energy >= 1);
    if (card) {
      const p = run.playCard(s, card.uid);
      run.answerCast(s, p.answerTokens);
    } else {
      run.endTurn(s);
    }
  }
}

describe('slice run', () => {
  it('replays and restarts a fight after save', () => {
    const s = run.createSliceRun(42);
    run.startRun(s);
    run.chooseNode(s, 'slimePair');
    const original = structuredClone(s);
    const card = s.combat!.hand[0]!;
    const prompt = run.playCard(s, card.uid);
    run.answerCast(s, prompt.answerTokens);
    const storage = memory();
    expect(saveSliceRun(s, storage)).toBe(true);
    const restored = loadSliceRun(storage)!;
    expect(restored.restartedFight).toBe(true);
    restored.restartedFight = false;
    expect(restored).toEqual(original);
    const p1 = run.playCard(original, card.uid);
    const p2 = run.playCard(restored, card.uid);
    expect(p1).toEqual(p2);
    run.answerCast(original, p1.answerTokens);
    run.answerCast(restored, p2.answerTokens);
    expect(original).toEqual(restored);
  });

  it('continues after fresh module import and JSON round trip', async () => {
    const a = run.createSliceRun(123);
    run.startRun(a);
    run.chooseNode(a, 'slimePair');
    const b = JSON.parse(JSON.stringify(a)) as run.SliceRun;
    vi.resetModules();
    const fresh = await import('../../../src/slice/run/run');
    const id = a.combat!.hand[0]!.uid;
    const p = run.playCard(a, id);
    const q = fresh.playCard(b, id);
    expect(p).toEqual(q);
    run.answerCast(a, p.answerTokens);
    fresh.answerCast(b, q.answerTokens);
    expect(a).toEqual(b);
  });

  it('replays fight creation, rewards and subsequent encounters across module reload', async () => {
    const a = run.createSliceRun(91);
    run.startRun(a);
    run.chooseNode(a, 'slimePair');
    fight(a);
    expect(a.phase).toBe('reward');
    const b = JSON.parse(JSON.stringify(a)) as run.SliceRun;
    vi.resetModules();
    const fresh = await import('../../../src/slice/run/run');
    run.pickReward(a, 'skip');
    fresh.pickReward(b, 'skip');
    run.chooseNode(a, 'tankFodder');
    fresh.chooseNode(b, 'tankFodder');
    expect(b).toEqual(a);
    const id = a.combat!.hand[0]!.uid;
    const p = run.playCard(a, id);
    const q = fresh.playCard(b, id);
    expect(q).toEqual(p);
    run.answerCast(a, p.answerTokens);
    fresh.answerCast(b, q.answerTokens);
    expect(b).toEqual(a);
  });

  it('saves map, reward and rest; heals and reaches both endings', () => {
    const s = run.createSliceRun(1);
    run.startRun(s);
    expect(s.relics).toEqual(['tuningFork']);
    const storage = memory();
    const check = () => {
      expect(saveSliceRun(s, storage)).toBe(true);
      expect(loadSliceRun(storage)).toEqual(s);
    };
    check();
    run.chooseNode(s, 'slimePair');
    fight(s);
    expect(s.phase).toBe('reward');
    check();
    run.pickReward(s, 'skip');
    run.chooseNode(s, 'swarmFodder');
    fight(s);
    expect(s.phase).toBe('reward');
    run.pickReward(s, 'skip');
    run.chooseNode(s, 'slimeTriple');
    fight(s);
    expect(s.phase).toBe('reward');
    run.pickReward(s, 'skip');
    run.chooseNode(s, 'rest');
    check();
    const hp = s.hp;
    run.rest(s);
    expect(s.hp).toBe(Math.min(s.maxHp, hp + restHealAmount(s.maxHp)));
    s.hp = s.maxHp;
    run.chooseNode(s, 'boss');
    s.combat!.enemies[0]!.hp = 1;
    fight(s);
    expect(s.phase).toBe('reward');
    run.pickReward(s, 'skip');
    expect(s.ending).toBe('win');
    const faint = run.createSliceRun(2);
    run.startRun(faint);
    run.chooseNode(faint, 'slimePair');
    faint.combat!.heroHp = 1;
    while (faint.phase === 'fight') run.endTurn(faint);
    expect(faint.ending).toBe('faint');
    expect(run.FAINT_TEXT).toBe('休息一下');
    expect(run.FAINT_TEXT).not.toMatch(/Run over|死|失敗/);
  });

  it('spends a card and energy on a wrong cast without touching profile storage', () => {
    const writes: string[] = [];
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw Error('unexpected profile read');
      },
      setItem: (key: string) => writes.push(key),
    });
    try {
      const s = run.createSliceRun(4);
      run.startRun(s);
      run.chooseNode(s, 'slimePair');
      const card = s.combat!.hand.find((x) => x.defId === 'bo')!;
      const before = s.combat!.energy;
      const prompt = run.playCard(s, card.uid);
      expect(s.combat!.energy).toBe(before - 1);
      expect(run.answerCast(s, [...prompt.answerTokens, 'x'])).toBe(false);
      expect(s.combat!.discardPile.some((x) => x.uid === card.uid)).toBe(true);
      expect(writes).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects corrupt, oversized and inaccessible saves', () => {
    const m = memory();
    m.setRaw('{');
    expect(loadSliceRun(m)).toBeNull();
    m.setRaw(JSON.stringify({ ...run.createSliceRun(1), history: { bad: {} } }));
    expect(loadSliceRun(m)).toBeNull();
    m.setRaw('x'.repeat(MAX_SLICE_SAVE_SIZE + 1));
    expect(loadSliceRun(m)).toBeNull();
    const bad = {
      getItem: () => {
        throw Error();
      },
      setItem: () => {
        throw Error();
      },
    };
    expect(loadSliceRun(bad)).toBeNull();
    expect(saveSliceRun(run.createSliceRun(1), bad)).toBe(false);
    expect(SLICE_RUN_KEY.startsWith(SLICE_KEY_PREFIX)).toBe(true);
  });
});
