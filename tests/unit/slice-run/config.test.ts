import { afterEach, describe, expect, it, vi } from 'vitest';
import { HERO_MAX_HP, REST_HEAL_FRACTION } from '../../../src/data/balance';
import { ENCOUNTERS } from '../../../src/data/encounters';
import { ENEMIES } from '../../../src/data/enemies';
import { CHARACTERS } from '../../../src/data/characters';
import { applyEnemyHp } from '../../../src/slice/run/enemyHp';
import { SLICE_CONFIG } from '../../../src/slice/run/config';
import { chooseNode, createSliceRun, endTurn, startRun } from '../../../src/slice/run/run';

afterEach(() => {
  vi.resetModules();
});

describe('slice tuning', () => {
  it('starts with the specified lineup and values matching shipped content', () => {
    expect(SLICE_CONFIG.heroMaxHp).toBe(HERO_MAX_HP);
    expect(SLICE_CONFIG.restHealFraction).toBe(REST_HEAL_FRACTION);
    expect(SLICE_CONFIG.lineup).toEqual({
      firstFight: 'slimePair',
      fork: ['swarmFodder', 'tankFodder'],
      thirdFight: 'slimeTriple',
      rest: 'rest',
      boss: 'boss',
    });
    expect(SLICE_CONFIG.relics).toEqual([CHARACTERS.echoMage.startingRelicId]);
    expect(SLICE_CONFIG.rewards).toEqual({
      offerSize: 3,
      maxUnseen: 1,
      cardPool: ['bo', 'mo', 'po', 'he', 'ge', 'ke', 'te', 'le'],
    });
    expect(SLICE_CONFIG.boss).toEqual({
      primary: { enemyId: 'boss1', hp: ENEMIES.boss1!.maxHp },
      fallback: { enemyId: 'eliteBee', hp: ENEMIES.eliteBee!.maxHp },
      useFallbackBoss: false,
    });
    const ids = [
      SLICE_CONFIG.lineup.firstFight,
      ...SLICE_CONFIG.lineup.fork,
      SLICE_CONFIG.lineup.thirdFight,
    ].flatMap((id) => ENCOUNTERS[id]!.enemyDefIds);
    const summons = ENEMIES.boss1!.phases!.flatMap((phase) =>
      [phase.enter, ...phase.pattern].flatMap((step) => step.summon ? [step.summon] : []),
    );
    for (const id of new Set([...ids, ...summons, 'boss1', 'eliteBee'])) {
      expect(SLICE_CONFIG.enemyHp[id]).toBe(ENEMIES[id]!.maxHp);
    }
  });

  it('applies configured HP only to new enemies and updates the primary mirror', () => {
    const s = createSliceRun(123);
    startRun(s);
    chooseNode(s, SLICE_CONFIG.lineup.firstFight);
    const combat = s.combat!;
    const first = combat.enemies[0]!;
    const second = combat.enemies[1]!;
    applyEnemyHp(combat, new Set([second.id]), { slimeWeak: 19 });
    expect([first.hp, first.maxHp, combat.enemyHp, combat.enemyMaxHp]).toEqual([19, 19, 19, 19]);
    expect([second.hp, second.maxHp]).toEqual([10, 10]);
    first.hp = 4;
    applyEnemyHp(combat, new Set([first.id, second.id]), { slimeWeak: 19 });
    expect(first.hp).toBe(4);
  });

  it('applies tuned HP to a boss summon without resetting existing units', () => {
    const original = SLICE_CONFIG.enemyHp.slimeWeak;
    try {
      SLICE_CONFIG.enemyHp.slimeWeak = 19;
      const s = createSliceRun(9);
      startRun(s);
      s.step = 4;
      chooseNode(s, SLICE_CONFIG.lineup.boss);
      const boss = s.combat!.enemies[0]!;
      boss.hp = 20;
      boss.phase = 1;
      boss.intentIndex = 1;
      endTurn(s);
      expect(boss.hp).toBe(20);
      expect(s.combat!.enemies[1]).toMatchObject({ defId: 'slimeWeak', hp: 19, maxHp: 19 });
    } finally {
      SLICE_CONFIG.enemyHp.slimeWeak = original!;
    }
  });

  it('uses the fallback switch for a 25 HP eliteBee fight', async () => {
    vi.resetModules();
    const { SLICE_CONFIG: config } = await import('../../../src/slice/run/config');
    config.boss.useFallbackBoss = true;
    try {
      const fresh = await import('../../../src/slice/run/run');
      const s = fresh.createSliceRun(1);
      fresh.startRun(s);
      s.step = 4;
      fresh.chooseNode(s, config.lineup.boss);
      expect(s.combat!.enemies).toHaveLength(1);
      expect(s.combat!.enemies[0]).toMatchObject({ defId: 'eliteBee', hp: 25, maxHp: 25 });
      expect(s.combat!.enemyHp).toBe(25);
      expect(s.combat!.enemyMaxHp).toBe(25);
    } finally {
      config.boss.useFallbackBoss = false;
    }
  });
});
