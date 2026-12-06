import { describe, expect, it } from 'vitest';
import { ENEMIES, intentTotalLabel } from '../../../src/data/enemies';
import { RELICS } from '../../../src/data/relics';
import { beginPlay, createCombat, endTurn as engineEnd, intentForUnit, intentStepForUnit, resolveCastSuccess, type CombatCard } from '../../../src/game/combat';
import { runRandomFloat } from '../../../src/game/runRng';
import { SLICE_CONFIG } from '../../../src/slice/run/config';
import { SLICE_MAP } from '../../../src/slice/run/map';
import * as run from '../../../src/slice/run/run';
import { loadSliceRun, saveSliceRun } from '../../../src/slice/run/save';
import { bossPhase, chipsForEnemy, defeatedBoss, enemyHpSnapshot, enemyPose, hurtEnemyIds, MONSTER_RECIPES, monsterRecipeId } from '../../../src/slice/ui/battleModel';

function atRest(seed = 1) {
  const s = run.createSliceRun(seed); run.startRun(s); s.step = 3; run.chooseNode(s, 'rest'); return s;
}
function boss(seed = 1) { const s = atRest(seed); run.rest(s); run.chooseNode(s, 'boss'); return s; }
function roundtrip(s: run.SliceRun) {
  let raw = ''; const storage = { setItem: (_: string, v: string) => { raw = v; }, getItem: () => raw };
  expect(saveSliceRun(s, storage)).toBe(true); const loaded = loadSliceRun(storage); expect(loaded).not.toBeNull(); return loaded!;
}
function cast(s: run.SliceRun, uid: string) { const p = run.playCard(s, uid); expect(run.answerCast(s, p.answerTokens)).toBe(true); }
function engine(s: run.SliceRun) {
  const rng = structuredClone(s.rng.combat); let enemyCounter = 0, counter = 0;
  const factory = (source: string | { uid: string; defId: string; upgradeLevel: 0 | 1 }): CombatCard => {
    const i = ++counter; return { uid: `c${i}`, sourceUid: typeof source === 'string' ? `d${i}` : source.uid, defId: typeof source === 'string' ? source : source.defId, upgradeLevel: typeof source === 'string' ? 0 : source.upgradeLevel, temporaryCostReduction: 0, basicOverride: false };
  };
  const c = createCombat(s.deck, ['boss1'], s.hp, s.maxHp, s.relics.map(id => RELICS[id]!), undefined, undefined, () => runRandomFloat(rng), factory, () => `e${++enemyCounter}`);
  return { c, rng, nextId: () => `e${++enemyCounter}` };
}
function row(s: run.SliceRun) { return s.combat!.enemies.map(e => ({ ...e })); }

describe('VS-08 boss pattern matches engine boss1', () => {
  it('locks slice and direct engine together for multiple seeds and play scripts', () => {
    expect(SLICE_CONFIG.enemyHp.boss1).toBe(ENEMIES.boss1!.maxHp);
    expect(SLICE_CONFIG.enemyHp.slimeWeak).toBe(ENEMIES.slimeWeak!.maxHp);
    for (const seed of [1, 7, 42]) for (const attack of [false, true]) {
      const restState = atRest(seed); run.rest(restState); const direct = engine(restState); run.chooseNode(restState, 'boss');
      const s = restState, c = s.combat!, d = direct.c;
      c.heroHp = d.heroHp = 1000; c.heroMaxHp = d.heroMaxHp = 1000;
      for (let turn = 0; turn < 18 && s.phase === 'fight'; turn++) {
        if (attack) {
          const card = c.hand.find(x => x.defId === 'bo' && c.energy >= 1);
          if (card) { cast(s, card.uid); const def = beginPlay(d, card.uid, []); resolveCastSuccess(d, def); }
        }
        if (s.phase !== 'fight') break;
        expect(intentStepForUnit(c.enemies[0]!, 0).step).toEqual(intentStepForUnit(d.enemies[0]!, 0).step);
        d.shuffleRng = () => runRandomFloat(direct.rng); d.nextEnemyId = direct.nextId;
        run.endTurn(s); engineEnd(d); delete d.shuffleRng; delete d.nextEnemyId;
        expect(row(s)).toEqual(d.enemies);
        expect({ hp: c.heroHp, block: c.block, hand: c.hand }).toEqual({ hp: d.heroHp, block: d.block, hand: d.hand });
      }
    }
  });
  it('resolves the sequence derived from enemy data and honors the displayed tells', () => {
    const s = boss(7), c = s.combat!, b = c.enemies[0]!, def = ENEMIES.boss1!, phase = def.phases![0]!;
    c.heroHp = c.heroMaxHp = 1000;
    let stage: 'base' | 'enter' | 'phase' = 'base', index = 0, crossed = false, entered = false, heavy = false, summoned = false;
    for (let turn = 0; turn < 14 && s.phase === 'fight'; turn++) {
      const start = c.enemies.filter(e => e.alive).map(e => [e.id, chipsForEnemy(e, c)] as const);
      // One correct attack per turn crosses the threshold without ending the fight early.
      if (!crossed) {
        const card = c.hand.find(x => x.defId === 'bo' && c.energy >= 1);
        if (card) { const hp = b.hp; cast(s, card.uid); if (hp > phase.belowHp && b.hp <= phase.belowHp) crossed = true; }
      }
      expect(c.enemies.filter(e => e.alive).map(e => [e.id, chipsForEnemy(e, c)])).toEqual(start);
      const expected = stage === 'enter' ? phase.enter : (stage === 'phase' ? phase.pattern : def.pattern)[index % (stage === 'phase' ? phase.pattern.length : def.pattern.length)]!;
      const chips = start.flatMap(([, v]) => v), bossChips = start[0]![1];
      expect(bossChips[0]!.label).toBe(intentTotalLabel(intentForUnit(b, c)));
      expect(bossChips[0]!.label).not.toMatch(/\d\s*[×xX*＊]\s*\d/);
      expect(enemyPose(b, c)).toBe(expected.kind === 'heavy' ? 'bigHit' : 'idle');
      if (expected.kind === 'heavy') { heavy = true; expect(bossChips[0]!.value).toBe('10'); }
      if (stage === 'enter') { entered = true; expect(bossChips[0]!.value).toBe('8'); }
      const hp = c.heroHp, block = c.block, count = c.enemies.length, fxStart = c.pendingFx.length;
      const damage = chips.filter(x => !['block', 'summon'].includes(x.kind)).reduce((n, x) => n + Number(x.value), 0);
      run.endTurn(s);
      expect(hp - c.heroHp).toBe(Math.max(0, damage - block));
      expect(b.block).toBe(expected.kind === 'block' ? expected.value : 0);
      const spawned = c.enemies.length > count;
      expect(spawned).toBe(bossChips.some(x => x.kind === 'summon'));
      const fx = c.pendingFx.slice(fxStart).filter(f => (f.type === 'enemyStrike' || f.type === 'enemyBlock') && f.enemyId === b.id);
      expect(fx).toHaveLength(1);
      if (expected.kind !== 'block') expect(fx[0]).toMatchObject({ type: 'enemyStrike', hits: expected.hits ?? 1 });
      if (spawned) { summoned = true; expect(c.enemies.at(-1)!.defId).toBe('slimeWeak'); expect(c.pendingFx.slice(fxStart).some(f => 'enemyId' in f && f.enemyId === c.enemies.at(-1)!.id)).toBe(false); }
      if (stage === 'enter') { stage = 'phase'; index = 0; }
      else if (stage === 'base' && b.hp <= phase.belowHp) stage = 'enter'; else index++;
    }
    expect({ crossed, entered, heavy, summoned }).toEqual({ crossed: true, entered: true, heavy: true, summoned: true });
  });
});

describe('VS-08 boss board helpers', () => {
  it('binds step five to the guardian recipe', () => {
    expect(SLICE_MAP[4]![0]).toMatchObject({ id: 'boss', kind: 'boss', enemyId: 'boss1' });
    const s = boss(), e = s.combat!.enemies[0]!;
    expect(s.combat!.enemies).toHaveLength(1); expect(e).toMatchObject({ defId: 'boss1', hp: 42, maxHp: 42 });
    expect(ENEMIES[e.defId]!.name).toBe('塔守護獸'); expect(monsterRecipeId(e.defId)).toBe('monster.guardian');
    for (const pose of ['idle', 'hurt', 'bigHit', 'defeated']) expect(MONSTER_RECIPES['monster.guardian'].poses![pose]).toBeDefined();
  });
  it('tracks living hurt units and phase entry', () => {
    const s = boss(), c = s.combat!, e = c.enemies[0]!, before = enemyHpSnapshot(c);
    expect(bossPhase(e)).toBe(1); e.hp--; expect(hurtEnemyIds(before, c)).toEqual([e.id]);
    e.phase = 1; expect(bossPhase(e)).toBe(2); e.hp = 0; e.alive = false; expect(hurtEnemyIds(before, c)).toEqual([]);
    e.alive = true; e.hp = 1; expect(hurtEnemyIds({}, c)).toEqual([]);
  });
  it('retains the defeated boss through reward and save/load only', () => {
    const s = boss(), c = s.combat!; expect(defeatedBoss(s)).toBeNull(); s.maxHp = c.heroHp = c.heroMaxHp = 1000;
    for (let i = 0; i < 100 && s.phase === 'fight'; i++) {
      const card = c.hand.find(x => x.defId === 'bo' && c.energy >= 1);
      if (card) cast(s, card.uid); else run.endTurn(s);
    }
    expect(s.phase).toBe('reward');
    for (const state of [s, roundtrip(s)]) { const e = defeatedBoss(state); expect(e).toMatchObject({ hp: 0, alive: false }); expect(enemyPose(e!, state.combat!)).toBe('defeated'); expect(chipsForEnemy(e!, state.combat!)).toEqual([]); }
    s.encounter = 'slimePair'; expect(defeatedBoss(s)).toBeNull();
  });
  it('replays the same fight from fresh and saved rest states', () => {
    function log(s: run.SliceRun) { run.rest(s); run.chooseNode(s, 'boss'); const c = s.combat!; c.heroHp = c.heroMaxHp = 1000; const out = []; for (let i = 0; i < 12 && s.phase === 'fight'; i++) { const card = c.hand.find(x => x.defId === 'bo' && c.energy >= 1); if (card) cast(s, card.uid); out.push(JSON.stringify({ enemies: c.enemies, hand: c.hand, hp: c.heroHp })); if (s.phase === 'fight') run.endTurn(s); } return out; }
    expect(log(atRest(42))).toEqual(log(atRest(42))); expect(log(atRest(42))).toEqual(log(roundtrip(atRest(42))));
  });
});
