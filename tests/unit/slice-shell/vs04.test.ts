import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as run from '../../../src/slice/run/run';
import { SLICE_CONFIG } from '../../../src/slice/run/config';
import { canContinue, deriveMapNodes, nodeLabel, type NodeState } from '../../../src/slice/ui/nodeState';
import { STRINGS } from '../../../src/slice/ui/strings';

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

function states(s: Parameters<typeof deriveMapNodes>[0]): Record<string, NodeState> {
  return Object.fromEntries(deriveMapNodes(s).map((n) => [n.id, n.state]));
}

function started(seed = 1): run.SliceRun {
  const s = run.createSliceRun(seed);
  run.startRun(s);
  return s;
}

function win(s: run.SliceRun, id: string) {
  run.chooseNode(s, id);
  fight(s);
  expect(s.phase).toBe('reward');
  run.pickReward(s, 'skip');
}

describe('VS-04 map node states', () => {
  it('step 0: first fight is next, everything else locked', () => {
    expect(states(started())).toEqual({
      slimePair: 'next', swarmFodder: 'locked', tankFodder: 'locked', slimeTriple: 'locked', rest: 'locked', boss: 'locked',
    });
  });

  it('marks the node in play current during a fight and the reward', () => {
    const s = started();
    run.chooseNode(s, 'slimePair');
    expect(states(s).slimePair).toBe('current');
    fight(s);
    expect(s.phase).toBe('reward');
    expect(states(s).slimePair).toBe('current');
  });

  it('fork: both branches next, then the chosen one current and its sibling locked', () => {
    const s = started();
    win(s, 'slimePair');
    expect(states(s)).toMatchObject({ slimePair: 'done', swarmFodder: 'next', tankFodder: 'next', slimeTriple: 'locked' });
    run.chooseNode(s, 'tankFodder');
    expect(states(s)).toMatchObject({ tankFodder: 'current', swarmFodder: 'locked' });
  });

  it('third fight, rest and boss follow the step; a passed fork column reads as done', () => {
    const s = started();
    win(s, 'slimePair');
    win(s, 'swarmFodder');
    // VS-03 does not record the branch taken, so the whole passed column is done.
    expect(states(s)).toMatchObject({ swarmFodder: 'done', tankFodder: 'done', slimeTriple: 'next', rest: 'locked' });
    win(s, 'slimeTriple');
    expect(states(s)).toMatchObject({ slimeTriple: 'done', rest: 'next', boss: 'locked' });
    run.chooseNode(s, 'rest');
    expect(states(s)).toMatchObject({ rest: 'current', boss: 'locked' });
    run.rest(s);
    expect(states(s)).toMatchObject({ rest: 'done', boss: 'next' });
  });

  it('end: a win marks every column done; a faint marks the fight current', () => {
    const base = { step: 4, encounter: 'boss' } as const;
    expect(Object.values(states({ ...base, phase: 'end', ending: 'win' }))).toEqual(Array(6).fill('done'));
    expect(states({ ...base, phase: 'end', ending: 'faint' }).boss).toBe('current');
    expect(states({ step: 1, encounter: 'swarmFodder', phase: 'end', ending: 'faint' }))
      .toMatchObject({ slimePair: 'done', swarmFodder: 'current', tankFodder: 'locked', boss: 'locked' });
  });

  it('reads only the SliceRun, so a plain JSON copy gives the same result', () => {
    const s = started();
    win(s, 'slimePair');
    const json = JSON.parse(JSON.stringify(s)) as run.SliceRun;
    expect(deriveMapNodes(json)).toEqual(deriveMapNodes(s));
    const { phase, step, encounter, ending } = s;
    expect(deriveMapNodes({ phase, step, encounter, ending })).toEqual(deriveMapNodes(s));
    // The node list is fixed; the run decides states. The map has no state of its own.
    expect(deriveMapNodes(s).map((n) => run.availableChoices(s).includes(n.id))).toEqual(
      deriveMapNodes(s).map((n) => n.state === 'next'),
    );
  });

  it('labels and names come from shipped data and the strings file', () => {
    const nodes = deriveMapNodes(started());
    expect(nodes.find((n) => n.id === 'slimePair')!.name).toBe('史萊姆雙人組');
    expect(nodes.find((n) => n.id === 'boss')!.name).toBe('塔守護獸');
    expect(nodes.find((n) => n.id === 'rest')!.name).toBeNull();
    expect(nodeLabel(nodes[0]!)).toBe('戰鬥 史萊姆雙人組，可選');
    expect(nodeLabel(nodes.find((n) => n.id === 'rest')!)).toBe('休息，未解鎖');
  });

  it('continues only runs that have not ended', () => {
    expect(canContinue(null)).toBe(false);
    expect(canContinue({ phase: 'end' })).toBe(false);
    for (const phase of ['map', 'fight', 'reward', 'rest'] as const) expect(canContinue({ phase })).toBe(true);
  });
});

describe('VS-04 strings', () => {
  it('are non-empty and use no Simplified-only characters', () => {
    // Characters whose Traditional form differs (e.g. 开/開, 继/繼, 战/戰).
    const simplified = [...'开继续战斗觉样点层选个这来时间过关锁标题图护兽胜复头还没画奖获结发败让难无'];
    for (const [key, value] of Object.entries(STRINGS)) {
      expect(value.trim(), key).not.toBe('');
      for (const ch of simplified) expect(value.includes(ch), `${key}: ${ch}`).toBe(false);
    }
  });

  it('marks every dev-only stub string', () => {
    const source = readFileSync('src/slice/ui/strings.ts', 'utf8');
    for (const key of Object.keys(STRINGS).filter((k) => k.startsWith('stub'))) {
      expect(source).toMatch(new RegExp(`// STUB \\(VS-05/VS-09\\), removed when the real screen lands\\n\\s*${key}:`));
    }
  });
});

describe('VS-04 leaves slice config alone', () => {
  it('keeps the VS-03 numbers', () => {
    expect(SLICE_CONFIG.heroMaxHp).toBe(40);
    expect(SLICE_CONFIG.restHealFraction).toBe(0.4);
    expect(SLICE_CONFIG.boss.primary.hp).toBe(42);
    expect(SLICE_CONFIG.boss.fallback.hp).toBe(25);
    expect(SLICE_CONFIG.rewards.offerSize).toBe(3);
  });
});

describe('VS-04 reused title labels', () => {
  it('match the shipped title screen word for word', async () => {
    const { REUSED_TITLE_LABELS } = await import('../../../src/slice/ui/strings');
    const shipped = readFileSync('src/ui/screens.ts', 'utf8');
    for (const label of Object.values(REUSED_TITLE_LABELS)) {
      expect(shipped, label).toContain(`setAttribute('aria-label', '${label}')`);
    }
  });
});
