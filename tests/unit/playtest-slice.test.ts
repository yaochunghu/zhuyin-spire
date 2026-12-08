import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildResults,
  childCopyProblems,
  compareTraces,
  digestSave,
  fillTemplate,
  parseArgs,
  reportValues,
  STEP_NAMES,
  formatRuns,
  taipeiClock,
  taipeiStamp,
  wrongTokens,
} from '../../scripts/playtest-slice-lib.mjs';

const template = readFileSync('docs/playtest/slice/REPORT_TEMPLATE.md', 'utf8');
const ids = [...Array.from({ length: 14 }, (_, i) => `AC${i + 1}`), ...Array.from({ length: 6 }, (_, i) => `G${i + 1}`)];

const options = { viewport: '1024x768', theme: 'follow' };

/** Evidence of a clean run; each test breaks one thing. */
function cleanEvidence() {
  const trace = [{ label: 'a', state: { hp: 40 } }, { label: 'b', state: { hp: 38 } }];
  const run = (name: string) => ({ name, done: true, error: null, normalWins: 3, bossWon: true, rests: 1, rewardPicks: 2, casts: 30, wallMs: 40_000, trace, ending: name === 'faint' ? 'faint' : 'win' });
  return {
    runs: {
      win: { ...run('win'), wrongCast: { cardSpent: true, energySpent: true, energyBefore: 3, energyAfter: 2, revealShown: true, againButton: false, tokensStillEnabled: false, timerElements: 0, skipButtons: [], buttons: ['繼續 ▶'] } },
      faint: run('faint'),
      resume: { ...run('resume'), resumeChecks: { map: { ok: true, note: 'same' }, reward: { ok: true, note: 'same' }, rest: { ok: true, note: 'same' }, midFight: { ok: true, note: 'restarted' } } },
    },
    flagOff: { shippedTitleShown: true, sliceRoot: 0, sliceLinks: 0, sliceText: false, sliceKeys: [], sliceOnlyChunks: ['/a.js'], storageFlagOne: true, storageFlagTrue: true, queryFlagPersisted: false },
    steps: Object.fromEntries(STEP_NAMES.map((_, i) => [i + 1, { result: 'PASS', note: 'ok' }])),
    copyHits: [] as { run: string; screen: string; kind: string; match: string }[],
    layoutHits: [] as { run: string; screen: string; problem: string }[],
    screensScanned: ['title', 'map', 'fight', 'cast', 'cast-wrong', 'reward', 'rest', 'end-win', 'end-faint'].map((screen) => `win/${screen}`),
    errors: [] as string[],
    externalRequests: [] as string[],
    badKeys: [] as string[],
    bundle: { totalBytes: 1000, entryGzipBytes: 500 },
  };
}

describe('child copy scan (AC6)', () => {
  it('accepts the shipped end-screen and rest wording', () => {
    for (const text of ['休息一下', '好棒！', '你認得了 ㄅ ㄇ', '答對 3 題，答錯 1 題，認得 2 個音', '注音之塔']) {
      expect(childCopyProblems(text)).toEqual([]);
    }
  });

  it('finds each banned kind', () => {
    const kinds = (text: string) => childCopyProblems(text).map((hit: { kind: string }) => hit.kind);
    expect(kinds('90%')).toEqual(['percent']);
    expect(kinds('Run Over')).toContain('run over');
    expect(kinds('死')).toEqual(['death']);
    expect(kinds('失敗')).toEqual(['failure']);
    expect(kinds('bǎ')).toContain('latin letter');
    expect(kinds('这')).toEqual(['simplified']);
  });
});

describe('saves and traces', () => {
  const save = {
    phase: 'fight', step: 0, encounter: 'slimePair', hp: 10, branchTaken: null, rewards: [],
    combat: { energy: 2, turn: 1, hand: [{ defId: 'bo' }], enemies: [{ id: 'e1', defId: 'slimeWeak', hp: 3, intentIndex: 1 }] },
    prompt: { id: 'p1', answerTokens: ['ㄅ'], choiceTokens: ['ㄅ', 'ㄆ'], cue: { text: '北' }, createdAt: 99 },
  };

  it('digests only what must repeat', () => {
    const digest = digestSave(save);
    expect(digest.hand).toEqual(['bo']);
    expect(digest.enemies).toEqual([{ defId: 'slimeWeak', hp: 3, intent: 1 }]);
    expect(digest.prompt).toEqual({ id: 'p1', answerTokens: ['ㄅ'], choiceTokens: ['ㄅ', 'ㄆ'], cue: { text: '北' } });
    expect(digestSave({ ...save, combat: null, prompt: null }).hand).toEqual([]);
  });

  it('finds the first difference between traces', () => {
    const a = [{ x: 1 }, { x: 2 }];
    expect(compareTraces(a, [{ x: 1 }, { x: 2 }])).toBeNull();
    expect(compareTraces(a, [{ x: 1 }, { x: 3 }])).toEqual({ index: 1, a: { x: 2 }, b: { x: 3 } });
    expect(compareTraces(a, [{ x: 1 }])?.index).toBe(1);
  });

  it('builds a wrong answer of the right length from the choice tokens', () => {
    const prompt = { answerTokens: ['ㄅ', 'ㄟ', 'ˇ'], choiceTokens: ['ㄟ', 'ㄅ', 'ㄆ', 'ㄝ', 'ˊ', 'ˇ'] };
    const wrong = wrongTokens(prompt);
    expect(wrong).toHaveLength(3);
    wrong.forEach((token: string, i: number) => expect(token).not.toBe(prompt.answerTokens[i]));
  });
});

describe('judging the evidence', () => {
  it('passes a clean run and leaves the CI and QA rows as NOT RUN with a pointer', () => {
    const { results, steps } = buildResults(cleanEvidence(), options);
    for (const id of ['AC1', 'AC2', 'AC3', 'AC4', 'AC5', 'AC6', 'AC7', 'AC13']) expect(results[id].result, id).toBe('PASS');
    for (const id of ['AC8', 'AC9', 'AC10', 'AC11', 'AC12', 'AC14', 'G1', 'G2', 'G3', 'G4', 'G5', 'G6']) {
      expect(results[id].result, id).toBe('NOT RUN');
      expect(results[id].notes.length).toBeGreaterThan(10);
    }
    expect(Object.keys(results).sort()).toEqual([...ids].sort());
    expect(steps.map((step: { name: string }) => step.name)).toEqual(STEP_NAMES);
    expect(steps.every((step: { result: string }) => step.result === 'PASS')).toBe(true);
  });

  it('fails AC1 when the slice leaks into the flag-off game', () => {
    const evidence = cleanEvidence();
    evidence.flagOff.sliceLinks = 1;
    expect(buildResults(evidence, options).results.AC1.result).toBe('FAIL');
  });

  it('fails AC2 when the boss was not won, and AC3 when the traces differ', () => {
    const evidence = cleanEvidence();
    evidence.runs.win.bossWon = false;
    evidence.runs.resume.trace = [{ label: 'a', state: { hp: 40 } }, { label: 'b', state: { hp: 37 } }];
    const { results } = buildResults(evidence, options);
    expect(results.AC2.result).toBe('FAIL');
    expect(results.AC3.result).toBe('FAIL');
    expect(results.AC3.notes).toContain('trace step 1');
  });

  it('is UNSURE, not PASS, when a run stopped early', () => {
    const evidence = cleanEvidence();
    evidence.runs.resume.done = false;
    expect(buildResults(evidence, options).results.AC3.result).toBe('UNSURE');
  });

  it('fails AC4 when the restart notice is missing', () => {
    const evidence = cleanEvidence();
    evidence.runs.resume.resumeChecks.midFight = { ok: false, note: 'the restart notice is missing' };
    const { results, steps } = buildResults(evidence, options);
    expect(results.AC4.result).toBe('FAIL');
    expect(steps[11].result).toBe('FAIL');
  });

  it('fails AC5 when a wrong cast offers a retry or a skip', () => {
    const evidence = cleanEvidence();
    evidence.runs.win.wrongCast.againButton = true;
    evidence.runs.win.wrongCast.skipButtons = ['跳過'];
    const { results } = buildResults(evidence, options);
    expect(results.AC5.result).toBe('FAIL');
    expect(results.AC5.notes).toContain('跳過');
  });

  it('fails AC6 on a copy hit and is UNSURE when a screen was never scanned', () => {
    const hit = cleanEvidence();
    hit.copyHits.push({ run: 'win', screen: 'end-win', kind: 'percent', match: '%' });
    expect(buildResults(hit, options).results.AC6.result).toBe('FAIL');
    const gap = cleanEvidence();
    gap.screensScanned = ['win/title'];
    expect(buildResults(gap, options).results.AC6.result).toBe('UNSURE');
  });

  it('fails AC7 on layout trouble and AC13 on a third-party request or a stray key', () => {
    const evidence = cleanEvidence();
    evidence.layoutHits.push({ run: 'win', screen: 'map', problem: 'horizontal overflow' });
    evidence.externalRequests.push('win: https://example.com/x.js');
    expect(buildResults(evidence, options).results.AC7.result).toBe('FAIL');
    expect(buildResults(evidence, options).results.AC13.result).toBe('FAIL');
    const key = cleanEvidence();
    key.badKeys.push('other-key');
    expect(buildResults(key, options).results.AC13.notes).toContain('other-key');
  });

  it('downgrades AC2 to UNSURE when the page logged an error', () => {
    const evidence = cleanEvidence();
    evidence.errors.push('win/map: pageerror: boom');
    expect(buildResults(evidence, options).results.AC2.result).toBe('UNSURE');
  });
});

describe('the report template', () => {
  it('has one row per AC1-AC14 and G1-G6, each with a result and a notes placeholder', () => {
    const keys = [...template.matchAll(/\{\{([^{}]+)\}\}/g)].map((match) => match[1]);
    for (const id of ids) {
      expect(keys.filter((key) => key === `${id}.result`), id).toHaveLength(1);
      expect(keys.filter((key) => key === `${id}.notes`), id).toHaveLength(1);
    }
  });

  it('is fully filled by the values the script produces, and refuses unknown or missing keys', () => {
    const { results, steps } = buildResults(cleanEvidence(), options);
    const meta = { date: taipeiClock(new Date()), version: '0.4.13', commit: 'abc1234', buildKind: 'production', url: 'http://x/', browser: 'chromium', viewport: '1024x768', theme: 'follow', seed: 7, wallTime: '90 s' };
    const runs = [cleanEvidence().runs.win];
    const filled = fillTemplate(template, reportValues({ results, steps, runs, findings: [], shots: [], meta }));
    expect(filled).not.toMatch(/\{\{|\}\}/);
    expect(filled).toContain('| AC1 |');
    expect(() => fillTemplate('{{missing}}', {})).toThrow(/missing/);
  });
});

describe('arguments and time', () => {
  it('parses and validates options', () => {
    const parsed = parseArgs(['--seed', '12', '--viewport', '390x844', '--headed']);
    expect(parsed).toMatchObject({ seed: 12, headed: true, serve: true, viewportSize: { width: 390, height: 844 } });
    expect(parseArgs(['--url', 'https://example.com/']).serve).toBe(false);
    expect(() => parseArgs(['--theme', 'blue'])).toThrow();
    expect(() => parseArgs(['--viewport', '390'])).toThrow();
    expect(() => parseArgs(['--url', 'https://example.com', '--serve'])).toThrow();
    expect(() => parseArgs(['--nope'])).toThrow(/Unknown/);
  });

  it('writes Asia/Taipei time', () => {
    const date = new Date('2026-01-01T16:02:03Z');
    expect(taipeiStamp(date)).toBe('2026-01-02_00-02-03');
    expect(taipeiClock(date)).toBe('2026-01-02 00:02:03 Asia/Taipei');
  });
});

describe('the docs match the kit', () => {
  const script = readFileSync('docs/playtest/slice/PLAYTEST_SCRIPT.md', 'utf8');

  it('numbers the same twelve steps the report lists', () => {
    const titles = [...script.matchAll(/^(\d+)\. \*\*(.+?)\*\*/gm)];
    expect(titles).toHaveLength(STEP_NAMES.length);
    titles.forEach((title, i) => expect(Number(title[1])).toBe(i + 1));
  });

  it('says it is not a family playtest', () => {
    expect(script).toMatch(/not a family playtest/i);
  });

  it('explains both ways to turn the flag on in the README, and that nothing links to it', () => {
    const readme = readFileSync('README.md', 'utf8');
    expect(readme).toContain('?slice=1');
    expect(readme).toContain("localStorage.setItem('zhuyin-spire-slice', '1')");
    expect(readme).toMatch(/Nothing in the shipped game links to it/);
    expect(readme).toContain('npm run playtest:slice');
  });
});

describe('the slice ships no vendored runtime library (VS-13 AC4)', () => {
  it('has no runtime dependencies and no bare imports under src/slice', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(pkg.dependencies).toBeUndefined();
    const bare: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) walk(path);
        else if (/\.ts$/.test(entry.name)) {
          for (const match of readFileSync(path, 'utf8').matchAll(/from '([^'.][^']*)'/g)) bare.push(`${path}: ${match[1]}`);
        }
      }
    };
    walk('src/slice');
    expect(bare).toEqual([]);
  });

  it('states "none" in THIRD_PARTY_NOTICES.md', () => {
    const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8');
    expect(notices).toMatch(/## Vertical slice[\s\S]*no vendored or third-party runtime library/);
  });
});

describe('table cells', () => {
  it('escapes backslashes before pipes so a cell cannot break the table', () => {
    const runs = [{ name: 'a\\', ending: 'win', casts: 1, wallMs: 1000, error: 'x\\|y' }];
    const table = formatRuns(runs);
    expect(table).toContain('a\\\\');
    expect(table).toContain('x\\\\\\|y');
  });
});
