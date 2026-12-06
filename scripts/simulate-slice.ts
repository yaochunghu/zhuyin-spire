import { getCard, resolveCard } from '../src/data/cards';
import { ENEMIES, intentTotalDamage } from '../src/data/enemies';
import {
  CHILD_PERSONAS,
  SLICE_SIM_PERSONA_IDS,
  childDecisionSeed,
  chooseCombatAction,
  chooseMapNode,
  chooseReward,
  createChildRng,
  decideCast,
  castAskFromPrompt,
  printedCardScore,
  type ChildPersonaId,
} from '../src/debug/childModel';
import { canPlay, intentForUnit, livingEnemies } from '../src/game/combat';
import { SLICE_CONFIG } from '../src/slice/run/config';
import { SLICE_BOSS_ENEMY, sliceEncounter } from '../src/slice/run/map';
import {
  answerCast,
  availableChoices,
  chooseNode,
  createSliceRun,
  endTurn,
  pickReward,
  playCard,
  rest,
  startRun,
  useHint,
} from '../src/slice/run/run';
import { loadSliceRun, saveSliceRun } from '../src/slice/run/save';

function assert(ok: unknown, message: string): asserts ok {
  if (!ok) throw Error(message);
}

function simulate(seed: number, personaId: ChildPersonaId, roundtrip: boolean, earlyCheckpoint = false) {
  let s = createSliceRun(seed);
  startRun(s);
  const random = createChildRng(childDecisionSeed(seed));
  const persona = CHILD_PERSONAS[personaId];
  let steps = 0;
  let casts = 0;
  let streak = 0;
  let maxStreak = 0;
  let ms = 0;
  let fights = 0;
  let rests = 0;
  let rewards = 0;
  let played = 0;
  let lastTurn = 0;
  const log: string[] = [];
  let resumed = false;
  let checkpointReached = false;
  let branch: string | null = null;
  while (s.phase !== 'end' && steps < 2000) {
    steps++;
    const checkpoint = ['map', 'reward', 'rest'].includes(s.phase);
    if (checkpoint && steps > 3) checkpointReached = true;
    if (roundtrip && !resumed && checkpoint && (steps > 3 || earlyCheckpoint)) {
      let raw = '';
      const storage = {
        setItem: (_k: string, v: string) => {
          raw = v;
        },
        getItem: () => raw,
      };
      assert(saveSliceRun(s, storage), 'save failed');
      const loaded = loadSliceRun(storage);
      assert(loaded, 'load failed');
      s = loaded;
      resumed = true;
    }
    if (s.phase === 'map') {
      const choices = availableChoices(s);
      const options = choices.map((id) => ({
        id,
        kind: id === SLICE_CONFIG.lineup.boss ? 'boss' : id === SLICE_CONFIG.lineup.rest ? 'rest' : 'fight',
        leadsToElite: false,
        leadsToRest: false,
        leadsToShop: false,
      }));
      const id = chooseMapNode(options, {
        elitesFought: 0,
        hpFraction: s.hp / s.maxHp,
        gold: 0,
        shopsVisited: 0,
      }, random);
      assert(id, 'no node');
      chooseNode(s, id);
      if (choices.length > 1) {
        branch = id;
        assert(JSON.stringify(s.combat!.enemies.map((e) => e.defId)) === JSON.stringify(sliceEncounter(id)!.enemyIds), `wrong pack: ${id}`);
      }
      if (id !== SLICE_CONFIG.lineup.rest) fights++;
      log.push(`node:${id}`);
      played = 0;
      lastTurn = 0;
    } else if (s.phase === 'rest') {
      rest(s);
      rests++;
      log.push('rest');
    } else if (s.phase === 'reward') {
      rewards++;
      const id = chooseReward(
        s.rewards.map((id) => ({ id, score: printedCardScore(getCard(id)) })),
        random,
      ) ?? 'skip';
      log.push(`reward:${s.rewards.join(',')}:${id}`);
      pickReward(s, id);
    } else if (s.phase === 'fight') {
      const c = s.combat!;
      if (c.turn !== lastTurn) {
        played = 0;
        lastTurn = c.turn;
      }
      const incoming = livingEnemies(c).reduce(
        (sum, enemy) => sum + intentTotalDamage(intentForUnit(enemy, c), enemy.weakTurns > 0),
        0,
      );
      const views = c.hand.filter((card) => canPlay(c, card.uid)).map((card) => {
        const def = resolveCard(card.defId, card.upgradeLevel);
        return {
          uid: card.uid,
          type: def.type,
          damage: def.type === 'attack' ? def.value * (def.hits || 1) : 0,
          block: def.type === 'block' ? def.value : def.bonusBlock ?? 0,
          draw: def.draw ?? 0,
        };
      });
      const action = chooseCombatAction(persona, views, incoming, c.block, played, random);
      if (action.kind === 'end') {
        log.push(`end:${c.turn}`);
        endTurn(s);
      } else {
        const prompt = playCard(s, action.uid);
        const decision = decideCast(persona, castAskFromPrompt(prompt, !c.parentHintUsed), random);
        if (decision.hint) useHint(s);
        casts++;
        streak = nextWrongStreak(streak, decision.correct);
        maxStreak = Math.max(maxStreak, streak);
        ms += decision.responseMs;
        played++;
        log.push(`cast:${action.uid}:${JSON.stringify(prompt)}:${JSON.stringify(decision.attempt)}`);
        answerCast(s, decision.attempt);
      }
    } else {
      throw Error(`Unexpected phase ${s.phase}`);
    }
  }
  if (roundtrip) assert(resumed, `no checkpoint: ${personaId} ${seed}`);
  assert(s.phase === 'end' && s.ending, `stuck: ${personaId} ${seed}`);
  if (s.ending === 'win') {
    assert(fights === 4 && rests === 1 && rewards === 4, 'invalid winning shape');
  }
  log.push(JSON.stringify(s));
  return { log: JSON.stringify(log), ending: s.ending, steps, casts, ms, maxStreak, checkpointReached, branch };
}

export function nextWrongStreak(streak: number, correct: boolean): number {
  return correct ? 0 : streak + 1;
}

function median(values: number[]): number {
  const a = [...values].sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid]! : (a[mid - 1]! + a[mid]!) / 2;
}

export function main(): string {
  const lines: string[] = [];
  const args: string[] = JSON.parse(process.env.ZS_SLICE_ARGS ?? '[]');
  const index = args.indexOf('--seeds');
  const n = index < 0 ? 200 : Number(args[index + 1]);
  assert(Number.isInteger(n) && n > 0, 'Invalid --seeds');
  const ids = new Set(
    [SLICE_CONFIG.lineup.firstFight, ...SLICE_CONFIG.lineup.fork, SLICE_CONFIG.lineup.thirdFight]
      .flatMap((id) => sliceEncounter(id)!.enemyIds)
      .concat(SLICE_BOSS_ENEMY),
  );
  for (const id of ids) {
    assert(ENEMIES[id]!.pattern.some((intent) => intentTotalDamage(intent) > 0), `${id} has no damaging move`);
  }
  lines.push(`Seeds per persona: ${n}; replay runs each seed twice with a JSON save/load at the first map/reward/rest checkpoint after initial actions (initial map if a run faints before another checkpoint) and compares byte-for-byte.`);
  lines.push('Minutes include sampled cast response time only; no per-action time is specified in the child model.');
  lines.push('persona\tn\twin %\tfaint %\tmedian steps\tmedian minutes\tmedian casts\tmax wrong streak\tmedian max wrong streak');
  for (const id of SLICE_SIM_PERSONA_IDS) {
    const label = CHILD_PERSONAS[id].balanceAlias;
    const runs = Array.from({ length: n }, (_, seed) => {
      const a = simulate(seed, id, false);
      const b = simulate(seed, id, true, !a.checkpointReached);
      assert(a.log === b.log, `replay mismatch ${id} ${seed}`);
      return a;
    });
    lines.push(`fork ${label}: ${SLICE_CONFIG.lineup.fork.map((branch) => `${branch}=${runs.filter((r) => r.branch === branch).length}`).join(' ')} (runs reaching fork)`);
    const wins = runs.filter((r) => r.ending === 'win').length;
    lines.push(
      `${label}\t${n}\t${(100 * wins / n).toFixed(1)}\t${(100 * (n - wins) / n).toFixed(1)}` +
      `\t${median(runs.map((r) => r.steps)).toFixed(1)}\t${(median(runs.map((r) => r.ms)) / 60000).toFixed(2)}` +
      `\t${median(runs.map((r) => r.casts)).toFixed(1)}\t${Math.max(...runs.map((r) => r.maxStreak))}` +
      `\t${median(runs.map((r) => r.maxStreak)).toFixed(1)}`,
    );
  }
  return lines.join('\n');
}
