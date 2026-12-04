import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as run from '../../../src/slice/run/run';
import type { EnemyUnit } from '../../../src/game/combat';
import { cardFace, chipsForEnemy, effectLines, enemyPose, ENEMY_RECIPE, frameFor, monsterRecipeId } from '../../../src/slice/ui/battleModel';
import { NEW_VS05_STRINGS, REUSED_VS05, STRINGS } from '../../../src/slice/ui/strings';

const N_TIMES_M = /\d\s*[×xX*＊]\s*\d/;

function fight(seed: number): run.SliceRun {
  const s = run.createSliceRun(seed);
  run.startRun(s);
  run.chooseNode(s, 'slimePair');
  return s;
}

function unit(over: Partial<EnemyUnit>): EnemyUnit {
  return {
    id: 'e1', defId: 'slimeWeak', hp: 10, maxHp: 10, block: 0, intentIndex: 0, alive: true,
    vulnerableTurns: 0, weakTurns: 0, strength: 0, bankedStrength: 0, armedSoothe: 0, pendingSoothe: 0,
    phase: 0, queuedEnter: false, summoned: false, justSummoned: false, ...over,
  };
}

describe('VS-05 intent chips', () => {
  it('maps attack, multi (total only), weak and block', () => {
    const s = fight(1);
    const c = s.combat!;
    // 軟軟史萊姆: atk 3, atk 3, multi 2×2.
    expect(chipsForEnemy(unit({}), c)).toEqual([{ kind: 'attack', value: '3', label: '⚔️ 3' }]);
    const multi = chipsForEnemy(unit({ intentIndex: 2 }), c);
    expect(multi).toEqual([{ kind: 'multiHit', value: '4', label: '⚔️ 4' }]);
    expect(JSON.stringify(multi)).not.toMatch(N_TIMES_M);
    // Weak: each hit is floor(value × 0.75), so 2×2 → 1×2 = 2.
    expect(chipsForEnemy(unit({ intentIndex: 2, weakTurns: 1 }), c)[0]!.value).toBe('2');
    expect(chipsForEnemy(unit({ weakTurns: 1 }), c)[0]!.value).toBe('2');
    expect(chipsForEnemy(unit({ alive: false, hp: 0 }), c)).toEqual([]);
    // 小石怪 guards.
    const rock = [0, 1, 2, 3].map((i) => chipsForEnemy(unit({ defId: 'rock', intentIndex: i }), c)[0]!);
    const guard = rock.find((chip) => chip.kind === 'block');
    expect(guard?.value).toMatch(/^\d+$/);
    expect(guard?.label).toBe(`🛡️ +${guard?.value}`);
  });

  it('maps heavy and adds a summon chip for the boss, which holds bigHit while heavy shows', () => {
    const s = fight(1);
    const c = s.combat!;
    const seen = new Set<string>();
    for (let i = 0; i < 8; i++) {
      for (const phase of [0, 1]) {
        const boss = unit({ defId: 'boss1', hp: 42, maxHp: 42, intentIndex: i, phase });
        const chips = chipsForEnemy(boss, c);
        chips.forEach((chip) => seen.add(chip.kind));
        const summon = chips.find((chip) => chip.kind === 'summon');
        if (summon) {
          expect(summon.value).toBeUndefined();
          expect(summon.label).toBe('叫朋友來');
          expect(chipsForEnemy({ ...boss, summoned: true }, c).some((chip) => chip.kind === 'summon')).toBe(false);
        }
        expect(enemyPose(boss, c)).toBe(chips[0]!.kind === 'heavy' ? 'bigHit' : 'idle');
      }
    }
    expect(seen.has('heavy')).toBe(true);
    expect(seen.has('summon')).toBe(true);
    expect(enemyPose(unit({ alive: false, hp: 0 }), c)).toBe('defeated');
    expect(enemyPose(unit({}), c)).toBe('idle');
  });

  it('binds enemies to the VS-A04 recipes, unknown ids to the slime', () => {
    expect(ENEMY_RECIPE).toEqual({
      slimeWeak: 'monster.slime', bat: 'monster.bat', rock: 'monster.rock', boss1: 'monster.guardian', boss: 'monster.guardian',
    });
    expect(monsterRecipeId('somethingElse')).toBe('monster.slime');
  });
});

describe('VS-05 card faces', () => {
  it('maps cards to frames: five attacks, 音波盾/厚實音牆 block, 翻譜 skill', () => {
    for (const id of ['bo', 'po', 'he', 'ge', 'te']) expect(frameFor(id), id).toBe('attack');
    expect(frameFor('mo')).toBe('block');
    expect(frameFor('ke')).toBe('block');
    expect(frameFor('le')).toBe('skill');
  });

  it('fills the slots with live text from shipped data', () => {
    const s = fight(1);
    const c = s.combat!;
    const card = c.hand.find((x) => x.defId === 'bo')!;
    expect(cardFace(card, c)).toEqual({
      frame: 'attack', cost: '1', typeLabel: '攻擊', glyph: 'ㄅ',
      effect: ['打三點。這是基本招。'], label: '注音 ㄅ，音波擊，能量 1',
    });
    const mo = { ...card, defId: 'mo' };
    expect(cardFace(mo, c).typeLabel).toBe('防守');
    expect(effectLines('打兩點，加兩回合易傷。')).toEqual(['打兩點，', '加兩回合易傷。']);
    expect(effectLines('擋四點。')).toEqual(['擋四點。']);
    expect(effectLines('打兩次，每次兩點。這是基本招。')).toEqual(['打兩次，每次兩點。', '這是基本招。']);
  });
});

describe('VS-05 strings', () => {
  it('lists every new kid-facing string, each passing the AC6 check', () => {
    expect(Object.keys(NEW_VS05_STRINGS)).toEqual(['restartNotice']);
    const simplified = [...'开继续战斗觉样点层选个这来时间过关锁标题图护兽胜复头还没画奖获结发败让难无场开从'];
    for (const [key, value] of Object.entries({ ...NEW_VS05_STRINGS, ...REUSED_VS05 })) {
      expect(value.trim(), key).not.toBe('');
      expect(value, key).not.toMatch(/[%％]|死|失敗|Run over|[A-Za-z]|[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/);
      expect(value, key).not.toMatch(/[一二三四五六]年級/);
      for (const ch of simplified) expect(value.includes(ch), `${key}: ${ch}`).toBe(false);
    }
  });

  it('cites a shipped source line for every reused string, and the line still has it', () => {
    const source = readFileSync('src/slice/ui/strings.ts', 'utf8');
    const block = source.slice(source.indexOf('export const REUSED_VS05'));
    const cites = [...block.matchAll(/\/\/ (src\/[\w/.]+):(\d+)[^\n]*\n\s*(\w+): '([^']+)'/g)];
    expect(cites.map((m) => m[3]).sort()).toEqual(Object.keys(REUSED_VS05).sort());
    for (const [, file, line, key, value] of cites) {
      expect(value).toBe(REUSED_VS05[key as keyof typeof REUSED_VS05]);
      const text = readFileSync(file!, 'utf8').split('\n')[Number(line) - 1] ?? '';
      expect(text, `${key} at ${file}:${line}`).toContain(value);
    }
  });

  it('removes the fight stub and keeps the rest and reward stubs (VS-09)', () => {
    expect('stubFight' in STRINGS).toBe(false);
    expect(STRINGS.stubRest).toBe('休息的畫面還沒做好');
    expect(STRINGS.stubReward).toBe('獎勵的畫面還沒做好');
    const screens = readFileSync('src/slice/ui/screens.ts', 'utf8');
    expect(screens).not.toContain('leave-fight');
    expect(screens).not.toContain('stubFight');
  });
});

describe('VS-05 intents match resolution (A-6), headless', () => {
  for (const seed of [1, 2, 3, 7, 11, 42]) {
    it(`seed ${seed}: every chip is exactly what the enemy turn does`, () => {
      const s = fight(seed);
      let turns = 0;
      let wrong = 0;
      while (s.phase === 'fight' && turns < 60) {
        const c = s.combat!;
        // Play what the energy allows; answer some casts wrong so fizzles happen too.
        for (let k = 0; k < 6 && s.phase === 'fight'; k++) {
          const card = s.combat!.hand.find((x) => s.combat!.energy >= 1 && ['bo', 'mo', 'te', 'ge'].includes(x.defId));
          if (!card) break;
          const prompt = run.playCard(s, card.uid);
          const miss = (turns + k + seed) % 4 === 0;
          if (miss) wrong++;
          run.answerCast(s, miss ? ['?'] : prompt.answerTokens);
        }
        if (s.phase !== 'fight') break;
        if (turns === 2 && seed === 7) c.enemies.find((e) => e.alive)!.weakTurns = 1;
        const living = c.enemies.filter((e) => e.alive && e.hp > 0);
        const chips = new Map(living.map((e) => [e.id, chipsForEnemy(e, c)]));
        const attack = [...chips.values()].flat()
          .filter((chip) => chip.kind !== 'block' && chip.kind !== 'summon')
          .reduce((sum, chip) => sum + Number(chip.value), 0);
        for (const list of chips.values()) for (const chip of list) expect(chip.label).not.toMatch(N_TIMES_M);
        const hpBefore = c.heroHp;
        const blockBefore = c.block;
        run.endTurn(s);
        const hpAfter = s.combat!.heroHp;
        expect(hpBefore - hpAfter, `turn ${turns + 1}`).toBe(Math.min(hpBefore, Math.max(0, attack - blockBefore)));
        if (s.phase === 'fight') {
          for (const enemy of living) {
            const guard = chips.get(enemy.id)!.find((chip) => chip.kind === 'block');
            const now = s.combat!.enemies.find((e) => e.id === enemy.id)!;
            expect(now.block, `enemy ${enemy.id} block`).toBe(guard ? Number(guard.value) : 0);
          }
        }
        turns++;
      }
      expect(['reward', 'end']).toContain(s.phase);
      expect(wrong).toBeGreaterThan(0);
    });
  }
});
