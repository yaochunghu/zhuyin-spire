import { describe, expect, it } from 'vitest';
import * as run from '../../../src/slice/run/run';
import { loadSliceRun, saveSliceRun } from '../../../src/slice/run/save';
import { deriveMapNodes } from '../../../src/slice/ui/nodeState';
import { chipsForEnemy, monsterRecipeId } from '../../../src/slice/ui/battleModel';
import { intentForUnit } from '../../../src/game/combat';
import { intentTotalLabel } from '../../../src/data/enemies';

const packs = { swarmFodder: ['bat', 'slimeWeak'], tankFodder: ['rock', 'slimeWeak'], slimeTriple: ['slimeWeak', 'slimeWeak', 'slimeWeak'] } as const;
function win(s: run.SliceRun) {
  for (let i = 0; s.phase === 'fight' && i < 200; i++) {
    const c = s.combat!;
    const card = c.hand.find(x => x.defId === 'bo' && c.energy >= 1);
    if (card) { const p = run.playCard(s, card.uid); run.answerCast(s, p.answerTokens); }
    else run.endTurn(s);
  }
  expect(s.phase).toBe('reward');
}
function fork(seed: number) {
  const s = run.createSliceRun(seed); run.startRun(s); run.chooseNode(s, 'slimePair'); win(s); run.pickReward(s, 'skip'); return s;
}
function roundtrip(s: run.SliceRun) {
  let raw = ''; const storage = { setItem: (_: string, v: string) => { raw = v; }, getItem: () => raw };
  expect(saveSliceRun(s, storage)).toBe(true); const loaded = loadSliceRun(storage); expect(loaded).not.toBeNull(); return loaded!;
}
function snapshot(s: run.SliceRun) {
  const c = s.combat!;
  const enemies = c.enemies.map(e => ({ id: e.id, defId: e.defId, hp: e.hp, intent: intentForUnit(e, c) }));
  const hand = c.hand.map(x => ({ uid: x.uid, defId: x.defId }));
  const prompt = run.playCard(s, c.hand[0]!.uid);
  return { enemies, hand, prompt };
}
describe('VS-07 fork and reproducible packs', () => {
  for (const branch of ['swarmFodder', 'tankFodder'] as const) {
    it(`${branch}: both fresh runs and saved map replay identically`, () => {
      for (const seed of [0, 1, 2, 7, 42, 99]) {
        const a = fork(seed), b = fork(seed), c = roundtrip(fork(seed));
        for (const s of [a, b, c]) { expect(run.availableChoices(s)).toEqual(['swarmFodder', 'tankFodder']); run.chooseNode(s, branch); }
        const snapshots = [a, b, c].map(snapshot);
        expect(snapshots[0]).toEqual(snapshots[1]); expect(snapshots[0]).toEqual(snapshots[2]);
        expect(snapshots[0]!.enemies.map(e => e.defId)).toEqual(packs[branch]);
        for (const s of [a, b, c]) { run.answerCast(s, s.prompt!.answerTokens); win(s); run.pickReward(s, 'skip'); }
        const states = Object.fromEntries(deriveMapNodes(a).map(n => [n.id, n.state]));
        expect(states[branch]).toBe('done'); expect(states[branch === 'tankFodder' ? 'swarmFodder' : 'tankFodder']).toBe('skipped');
        expect(states.slimeTriple).toBe('next');
        for (const s of [a, b, c]) run.chooseNode(s, 'slimeTriple');
        const third = [a, b, c].map(snapshot);
        expect(third[0]).toEqual(third[1]); expect(third[0]).toEqual(third[2]);
        expect(a.combat!.enemies.map(e => e.defId)).toEqual(packs.slimeTriple);
      }
    });
  }
  it('uses the delivered recipes', () => {
    expect(['bat', 'rock', 'slimeWeak'].map(monsterRecipeId)).toEqual(['monster.bat', 'monster.rock', 'monster.slime']);
  });
});
describe('VS-07 intent resolution', () => {
  for (const pack of Object.keys(packs) as (keyof typeof packs)[]) it(`${pack}: chips agree with damage and block over four turns`, () => {
    const s = fork(7);
    if (pack === 'slimeTriple') { run.chooseNode(s, 'tankFodder'); win(s); run.pickReward(s, 'skip'); }
    run.chooseNode(s, pack);
    const c = s.combat!; c.heroHp = 100; c.heroMaxHp = 100;
    c.enemies[0]!.vulnerableTurns = 5;
    for (let turn = 0; turn < 4; turn++) {
      c.block = turn === 1 ? 5 : 0;
      const before = c.heroHp, block = c.block;
      const chips = c.enemies.map(e => chipsForEnemy(e, c)[0]!);
      const expected = pack === 'swarmFodder' ? [[4, 3], [6, 3], [4, 4], [4, 3]] : pack === 'tankFodder' ? [[7, 3], [4, 3], [6, 4], [5, 3]] : [[3, 3, 3], [3, 3, 3], [4, 4, 4], [3, 3, 3]];
      expect(chips.map(chip => Number(chip.value))).toEqual(expected[turn]);
      for (let i = 0; i < chips.length; i++) {
        expect(chips[i]!.label).toBe(intentTotalLabel(intentForUnit(c.enemies[i]!, c)));
        expect(chips[i]!.label).not.toMatch(/\d\s*[×xX*＊]\s*\d/);
      }
      const damage = chips.filter(x => x.kind !== 'block').reduce((n, x) => n + Number(x.value), 0);
      run.endTurn(s);
      expect(before - c.heroHp).toBe(Math.max(0, damage - block));
      c.enemies.forEach((e, i) => expect(e.block).toBe(chips[i]!.kind === 'block' ? Number(chips[i]!.value) : 0));
    }
  });
});
