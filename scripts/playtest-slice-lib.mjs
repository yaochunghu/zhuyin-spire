/**
 * Pure helpers for the slice playtest kit (scripts/playtest-slice.mjs). Nothing here
 * touches a browser, the network or the disk, so tests/unit/playtest-slice.test.ts can
 * cover it. The browser side is in playtest-slice-agent.mjs.
 */

export const PASS = 'PASS';
export const FAIL = 'FAIL';
export const UNSURE = 'UNSURE';
export const NOT_RUN = 'NOT RUN';

/** The twelve steps of docs/playtest/slice/PLAYTEST_SCRIPT.md, in order. */
export const STEP_NAMES = [
  'Title',
  'Map',
  'Fight 1 (史萊姆雙人組)',
  'Reward',
  'Map again, the fork',
  'Normal fights',
  'Rest',
  'Boss (塔守護獸)',
  'Boss reward (keepsake)',
  'End screen, win',
  'End screen, faint',
  'Resume and determinism',
];

/** Rows of the report this kit does not check, and who does. */
export const NOT_RUN_ROWS = {
  AC8: 'CI: tests/e2e/slice-vs12.spec.ts',
  AC9: 'CI: tests/e2e/slice-vs12.spec.ts',
  AC10: 'CI: tests/e2e/slice-vs12.spec.ts',
  AC11: 'CI: tests/e2e/slice-shell.spec.ts',
  AC12: 'QA checks this by hand (whole run by keyboard; labels).',
  AC14: 'CI: tests/e2e/slice-vs12.spec.ts (Chromium, 4x CPU throttle)',
  G1: 'CI: tests/gates/slice-content-gates.test.ts',
  G2: 'Stage 2 (VS-14, with 琉); not in the slice yet.',
  G3: 'CI: tests/gates/slice-content-gates.test.ts',
  G4: 'CI: tests/gates/slice-content-gates.test.ts',
  G5: 'CI: tests/gates/slice-content-gates.test.ts',
  G6: 'QA checks Art\'s monster and boss recipes once, at handoff.',
};

const SCREENS_FOR_COPY = ['title', 'map', 'fight', 'cast', 'cast-wrong', 'reward', 'rest', 'end-win', 'end-faint'];

// ---------------------------------------------------------------- arguments

export function parseArgs(argv) {
  const options = { serve: true, seed: 7, viewport: '1024x768', theme: 'follow', browser: 'chromium', headed: false };
  const valueFlags = new Set(['url', 'out', 'seed', 'viewport', 'theme', 'browser']);
  let explicitServe = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help') {
      options.help = true;
    } else if (arg === '--headed') {
      options.headed = true;
    } else if (arg === '--serve') {
      explicitServe = true;
    } else if (arg.startsWith('--') && valueFlags.has(arg.slice(2))) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) throw Error(`Missing value for ${arg}`);
      options[arg.slice(2)] = value;
    } else {
      throw Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.url && explicitServe) throw Error('--url and --serve are mutually exclusive');
  if (options.url) options.serve = false;

  if (!/^\d+$/.test(String(options.seed)) || Number(options.seed) > 4294967295) throw Error('Invalid seed');
  options.seed = Number(options.seed);
  const size = /^(\d+)x(\d+)$/.exec(options.viewport);
  if (!size || !Number(size[1]) || !Number(size[2])) throw Error('Invalid viewport, expected WIDTHxHEIGHT');
  options.viewportSize = { width: Number(size[1]), height: Number(size[2]) };
  if (!['light', 'dark', 'follow'].includes(options.theme)) throw Error('Invalid theme');
  if (!['chromium', 'firefox', 'webkit'].includes(options.browser)) throw Error('Invalid browser');
  if (options.url && !['http:', 'https:'].includes(new URL(options.url).protocol)) throw Error('Invalid URL');
  return options;
}

// -------------------------------------------------------------- child copy

/** AC6: percent, "Run over", 死, 失敗, any Latin letter (pinyin), common Simplified-only characters. */
const COPY_RULES = [
  ['percent', /[%％]/gu],
  ['run over', /run over/giu],
  ['death', /死/gu],
  ['failure', /失敗/gu],
  ['latin letter', /\p{Script=Latin}/gu],
  ['simplified', /[这个们说没来对过还时会为开关学觉从国爱乐]/gu],
];

export function childCopyProblems(text) {
  return COPY_RULES.flatMap(([kind, pattern]) => [...text.matchAll(pattern)].map((hit) => ({ kind, match: hit[0] })));
}

// ------------------------------------------------------------ saves, traces

/** A wrong answer of the right length, built from the prompt's own choice tokens. */
export function wrongTokens(prompt) {
  const pool = [...prompt.choiceTokens];
  return prompt.answerTokens.map((want) => {
    const pick = pool.find((token) => token !== want) ?? pool[0];
    pool.splice(pool.indexOf(pick), 1);
    return pick;
  });
}

/** The parts of a saved slice run that must repeat for the same seed and choices. */
export function digestSave(save) {
  const combat = save.combat;
  return {
    phase: save.phase,
    step: save.step,
    encounter: save.encounter,
    hp: save.hp,
    branchTaken: save.branchTaken ?? null,
    rewards: save.rewards ?? [],
    energy: combat?.energy ?? null,
    turn: combat?.turn ?? null,
    hand: combat?.hand?.map((card) => card.defId) ?? [],
    enemies: combat?.enemies?.map((enemy) => ({
      defId: enemy.defId,
      hp: enemy.hp,
      intent: enemy.intentIndex,
    })) ?? [],
    prompt: save.prompt
      ? { id: save.prompt.id, answerTokens: save.prompt.answerTokens, choiceTokens: save.prompt.choiceTokens, cue: save.prompt.cue }
      : null,
  };
}

/** The first place two traces differ, or null when they are equal. */
export function compareTraces(a, b) {
  const length = Math.max(a.length, b.length);
  for (let i = 0; i < length; i++) {
    if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return { index: i, a: a[i] ?? null, b: b[i] ?? null };
  }
  return null;
}

// ------------------------------------------------------------------ judging

const row = (result, notes) => ({ result, notes });
const list = (items, max = 6) => items.slice(0, max).join('; ') + (items.length > max ? `; and ${items.length - max} more` : '');

function judgeFlag(evidence) {
  const off = evidence.flagOff;
  if (!off) return row(UNSURE, 'The flag-off check did not run.');
  const problems = [];
  if (!off.shippedTitleShown) problems.push('the shipped title did not show');
  if (off.sliceRoot) problems.push('#slice-root exists');
  if (off.sliceLinks) problems.push(`${off.sliceLinks} link(s) point at the slice`);
  if (off.sliceText) problems.push('the title mentions the slice');
  if (off.sliceKeys.length) problems.push(`slice storage keys written: ${off.sliceKeys.join(', ')}`);
  if (!off.sliceOnlyChunks.length) problems.push('the slice code is in the main bundle, not a separate chunk, so it loads with the flag off');
  if (!off.storageFlagOne) problems.push("localStorage zhuyin-spire-slice = '1' did not turn the slice on");
  if (!off.storageFlagTrue) problems.push("localStorage zhuyin-spire-slice = 'true' did not turn the slice on");
  if (off.queryFlagPersisted) problems.push('?slice=1 wrote the storage flag (the README says it does not)');
  if (problems.length) return row(FAIL, list(problems));
  return row(PASS, `Flag off: the shipped title shows, no #slice-root, no slice link or text, no slice storage key; the slice code is ${off.sliceOnlyChunks.length} separate chunk(s) that only the flag loads. The storage flag ('1' and 'true') turns the slice on; ?slice=1 does not write it.`);
}

function judgeComplete(evidence) {
  const { win, faint } = evidence.runs;
  if (!win || !faint) return row(UNSURE, 'The win or faint run did not run.');
  const problems = [];
  if (!win.done) problems.push(`win run stopped: ${win.error}`);
  if (!faint.done) problems.push(`faint run stopped: ${faint.error}`);
  if (win.done && win.ending !== 'win') problems.push(`win run ended as ${win.ending}`);
  if (faint.done && faint.ending !== 'faint') problems.push(`faint run ended as ${faint.ending}`);
  if (win.normalWins < 3) problems.push(`only ${win.normalWins} normal fights won`);
  if (!win.bossWon) problems.push('the boss was not won');
  if (win.rests < 1) problems.push('no rest taken');
  if (win.rewardPicks < 1) problems.push('no reward card taken');
  if (problems.length) return row(FAIL, list(problems));
  return row(PASS, `Win run: ${win.normalWins} normal fights, the boss, ${win.rests} rest, ${win.rewardPicks} card picks (one is the keepsake), ${win.casts} casts. Faint run reached the faint ending. The "12 minutes for a child" clause is not judged: wall time here is script speed (${(win.wallMs / 1000).toFixed(0)} s).`);
}

function judgeDeterministic(evidence) {
  const { win, resume } = evidence.runs;
  if (!win?.done || !resume?.done) return row(UNSURE, 'The win or resume run did not finish, so the traces cannot be compared.');
  const diff = compareTraces(win.trace, resume.trace);
  if (diff) return row(FAIL, `First difference at trace step ${diff.index}: win ${JSON.stringify(diff.a)} vs resume ${JSON.stringify(diff.b)}`);
  return row(PASS, `The win run and the resume run (fresh page boots, four reloads) match on all ${win.trace.length} trace steps: enemies, intents, hands, rewards and cast prompts.`);
}

function judgeResume(evidence) {
  const checks = evidence.runs.resume?.resumeChecks;
  if (!checks) return row(UNSURE, 'The resume run did not run.');
  const missing = ['map', 'reward', 'rest', 'midFight'].filter((key) => !checks[key]);
  if (missing.length) return row(UNSURE, `Not reached: ${missing.join(', ')}. ${evidence.runs.resume.error ?? ''}`.trim());
  const failed = Object.entries(checks).filter(([, check]) => !check.ok);
  if (failed.length) return row(FAIL, list(failed.map(([key, check]) => `${key}: ${check.note}`)));
  return row(PASS, list(Object.entries(checks).map(([key, check]) => `${key}: ${check.note}`)));
}

function judgeCasts(evidence) {
  const wrong = evidence.runs.win?.wrongCast;
  if (!wrong) return row(UNSURE, 'The deliberate wrong cast was not reached.');
  const problems = [];
  if (!wrong.cardSpent) problems.push('the card was not moved to the discard');
  if (!wrong.energySpent) problems.push('Energy did not go down');
  if (!wrong.revealShown) problems.push('the right answer was not shown');
  if (wrong.againButton) problems.push('a retry (再算一次) button is present on a 注音 cast');
  if (wrong.tokensStillEnabled) problems.push('the answer tokens can still be tapped (a retry)');
  if (wrong.timerElements) problems.push(`${wrong.timerElements} timer-like element(s) on the cast panel`);
  if (wrong.skipButtons.length) problems.push(`skip-like button(s): ${wrong.skipButtons.join(', ')}`);
  if (problems.length) return row(FAIL, list(problems));
  return row(PASS, `A wrong cast spent the card (now in the discard) and Energy (${wrong.energyBefore} to ${wrong.energyAfter}), showed 💡 正確答案, offered no retry, and the panel has no timer and no skip button (buttons: ${wrong.buttons.join(', ')}). Every card play in the three runs asked a cast.`);
}

function judgeCopy(evidence) {
  const hits = evidence.copyHits;
  if (hits.length) return row(FAIL, list(hits.map((hit) => `${hit.run}/${hit.screen}: ${hit.kind} 「${hit.match}」`)));
  const seen = new Set(evidence.screensScanned);
  const missing = SCREENS_FOR_COPY.filter((screen) => ![...seen].some((key) => key.endsWith(`/${screen}`)));
  if (missing.length) return row(UNSURE, `No hits, but these screens were not scanned: ${missing.join(', ')}.`);
  return row(PASS, `Visible text and labels on ${seen.size} screen views (${SCREENS_FOR_COPY.join(', ')}) have no percent, "Run over", 死, 失敗, Latin letters or Simplified-only characters. Collapsed adult text is not scanned; the adult line is gate G3.`);
}

function judgeLayout(evidence, options) {
  const where = `at ${options.viewport}, theme ${options.theme}`;
  const scope = 'This run only; the five-size, three-theme matrix is CI (tests/e2e/slice-vs09.spec.ts, slice-vs12.spec.ts).';
  if (evidence.layoutHits.length) {
    return row(FAIL, `${list(evidence.layoutHits.map((hit) => `${hit.run}/${hit.screen}: ${hit.problem}`))} (${where}). ${scope}`);
  }
  return row(PASS, `No horizontal overflow, control outside the viewport, or overlap between buttons and headings on ${new Set(evidence.screensScanned).size} screen views ${where}. ${scope}`);
}

function judgePrivacy(evidence) {
  const problems = [];
  if (evidence.externalRequests.length) problems.push(`third-party requests: ${list(evidence.externalRequests)}`);
  if (evidence.badKeys.length) problems.push(`storage keys without the slice prefix: ${evidence.badKeys.join(', ')}`);
  if (problems.length) return row(FAIL, problems.join('. '));
  const bundle = evidence.bundle;
  const size = bundle.totalBytes == null ? 'bundle size unavailable' : `dist JS+CSS ${bundle.totalBytes} bytes, entry chunk ${bundle.entryGzipBytes ?? '?'} bytes gzip`;
  return row(PASS, `Every request in all runs went to the site's own origin; the slice wrote only zhuyin-spire-slice- keys (the shipped game's zhuyin-spire-learner-profiles-v1 is written by its own boot with the flag off too, so it is the baseline). ${size}; delta against a previous build is not computed. Privacy reset is not checked here.`);
}

/** Turn the evidence an agent run collected into the report's rows and steps. */
export function buildResults(evidence, options) {
  const results = {};
  for (const [id, note] of Object.entries(NOT_RUN_ROWS)) results[id] = row(NOT_RUN, note);

  Object.assign(results, {
    AC1: judgeFlag(evidence),
    AC2: judgeComplete(evidence),
    AC3: judgeDeterministic(evidence),
    AC4: judgeResume(evidence),
    AC5: judgeCasts(evidence),
    AC6: judgeCopy(evidence),
    AC7: judgeLayout(evidence, options),
    AC13: judgePrivacy(evidence),
  });

  // A page error means the run did not go cleanly: a PASS becomes UNSURE and the error goes to Findings.
  if (evidence.errors.length && results.AC2.result === PASS) {
    results.AC2 = row(UNSURE, `${results.AC2.notes} Page errors were logged; see Findings.`);
  }

  const steps = STEP_NAMES.map((name, i) => evidence.steps[i + 1] ?? { result: FAIL, note: 'Not reached.' });
  steps[11] = { result: results.AC3.result === PASS && results.AC4.result === PASS ? PASS : results.AC3.result === FAIL || results.AC4.result === FAIL ? FAIL : UNSURE, note: `AC3: ${results.AC3.result}, AC4: ${results.AC4.result}.` };
  return { results, steps: steps.map((step, i) => ({ name: STEP_NAMES[i], ...step })) };
}

export function summarize(results) {
  const counts = {};
  for (const { result } of Object.values(results)) counts[result] = (counts[result] ?? 0) + 1;
  const parts = [PASS, FAIL, UNSURE, NOT_RUN].filter((word) => counts[word]).map((word) => `${counts[word]} ${word}`);
  return `${parts.join(', ')} of ${Object.keys(results).length} rows.`;
}

// ------------------------------------------------------------------- report

export function fillTemplate(template, values) {
  return template.replace(/\{\{([^{}]+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key) || values[key] == null) throw Error(`Unknown or unfilled placeholder: ${key}`);
    return String(values[key]);
  });
}

const taipeiParts = (date) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
};

/** 2026-12-08_16-30-05, safe in a folder name. */
export function taipeiStamp(date) {
  const t = taipeiParts(date);
  return `${t.year}-${t.month}-${t.day}_${t.hour}-${t.minute}-${t.second}`;
}

/** 2026-12-08 16:30:05 Asia/Taipei, for the report. */
export function taipeiClock(date) {
  const t = taipeiParts(date);
  return `${t.year}-${t.month}-${t.day} ${t.hour}:${t.minute}:${t.second} Asia/Taipei`;
}

// Backslashes first, so a backslash already in the text cannot undo the escape of a pipe.
const cell = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\n/g, ' ');

export const formatSteps = (steps) => steps.map((step, i) => `${i + 1}. **${step.name}**: ${step.result}. ${step.note}`).join('\n');

export function formatRuns(runs) {
  const header = '| Run | Outcome | Casts | Wall time | Notes |\n|---|---|---|---|---|';
  const rows = runs.map((run) => `| ${cell(run.name)} | ${cell(run.ending ?? 'did not finish')} | ${run.casts} | ${(run.wallMs / 1000).toFixed(0)} s | ${cell(run.error ?? '')} |`);
  return [header, ...rows].join('\n');
}

export const formatFindings = (findings) => (findings.length ? findings.map((finding) => `- ${finding}`).join('\n') : 'None.');

export const formatScreenshots = (shots) => (shots.length ? shots.map((shot) => `- ${shot}`).join('\n') : 'None.');

/** The values for every placeholder in REPORT_TEMPLATE.md. */
export function reportValues({ results, steps, runs, findings, shots, meta }) {
  const values = {
    'run.date': meta.date,
    'build.version': meta.version,
    'build.commit': meta.commit,
    'build.kind': meta.buildKind,
    'run.url': meta.url,
    'run.browser': meta.browser,
    'run.viewport': meta.viewport,
    'run.theme': meta.theme,
    'run.seed': meta.seed,
    'run.wallTime': meta.wallTime,
    summary: summarize(results),
    steps: formatSteps(steps),
    runs: formatRuns(runs),
    findings: formatFindings(findings),
    screenshots: formatScreenshots(shots),
  };
  for (const [id, { result, notes }] of Object.entries(results)) {
    values[`${id}.result`] = result;
    values[`${id}.notes`] = cell(notes);
  }
  return values;
}
