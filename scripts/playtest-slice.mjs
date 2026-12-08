/**
 * Slice playtest kit, agent run. Plays the vertical slice (?slice=1) in a real browser
 * against a production build and fills docs/playtest/slice/REPORT_TEMPLATE.md.
 * See docs/playtest/slice/README.md and PLAYTEST_SCRIPT.md.
 *
 *   npm run build && npm run playtest:slice
 */
import { chromium, firefox, webkit } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { KEY_PREFIX, SliceAgent } from './playtest-slice-agent.mjs';
import { buildResults, compareTraces, digestSave, fillTemplate, parseArgs, reportValues, taipeiClock, taipeiStamp } from './playtest-slice-lib.mjs';

const USAGE = `Usage: node scripts/playtest-slice.mjs [options]

  --serve              serve ./dist with vite preview on a free port (default)
  --url URL            test a site that is already served instead
  --out DIR            where to write report.md, report.json and screenshots/
                       (default test-results/playtest-slice/<Taipei time>)
  --seed N             seed of the runs (default 7)
  --viewport WxH       default 1024x768
  --theme T            light, dark or follow (default follow)
  --browser B          chromium, firefox or webkit (default chromium)
  --headed             show the browser
  --help               this text`;

const TEMPLATE = 'docs/playtest/slice/REPORT_TEMPLATE.md';
const SYMBOL_ORDER = ['ㄅ', 'ㄆ', 'ㄇ', 'ㄊ', 'ㄌ', 'ㄍ', 'ㄎ', 'ㄏ'];

// ------------------------------------------------------------------ server

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

/** vite preview of ./dist on a free port; never reuses another project's port. */
async function startPreview() {
  try {
    await stat('dist/index.html');
  } catch {
    throw Error('dist/index.html is missing; run npm run build first');
  }
  const port = await freePort();
  const child = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/zhuyin-spire/`;
  for (let i = 0; i < 100; i++) {
    if (child.exitCode !== null) throw Error('vite preview exited before it was ready');
    try {
      if ((await fetch(url)).ok) return { child, url };
    } catch {
      // not listening yet
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  child.kill();
  throw Error('vite preview did not start');
}

/** AC13: size of the production bundle, if dist/ is here. */
async function bundleInfo() {
  try {
    const html = await readFile('dist/index.html', 'utf8');
    const files = (await readdir('dist/assets')).filter((file) => /\.(js|css)$/.test(file));
    let totalBytes = 0;
    for (const file of files) totalBytes += (await stat(join('dist/assets', file))).size;
    const entry = html.match(/src="[^"]*\/assets\/([^"/]+\.js)"/);
    const entryGzipBytes = entry ? gzipSync(await readFile(join('dist/assets', entry[1]))).length : null;
    return { totalBytes, entryGzipBytes };
  } catch {
    return { totalBytes: null, entryGzipBytes: null };
  }
}

// -------------------------------------------------------------------- runs

/** Cast policy: the first cast of every run is wrong on purpose (AC5); the faint run goes on wrong. */
function makePlan(fork, { faint = false, reloads = false } = {}) {
  const plan = { fork, reloads, wrongAlways: false };
  plan.wantWrong = (castIndex) => castIndex === 0 || (faint && plan.wrongAlways);
  return plan;
}

const stateOf = (page, id) => page.locator(`[data-node="${id}"]`).getAttribute('data-state');

async function checkEnd(agent, expected) {
  const info = agent.endInfo;
  const symbols = SYMBOL_ORDER.filter((symbol) => info.answeredSymbols.includes(symbol));
  const problems = [];
  if (info.ending !== expected) problems.push(`ending is ${info.ending}`);
  if (!info.playAgain) problems.push('no 再玩一次 button');
  if (expected === 'win' && !info.cheer) problems.push('no 好棒！ cheer');
  if (expected === 'faint' && info.cheer) problems.push('the faint end shows 好棒');
  if (expected === 'faint' && info.heading !== '休息一下') problems.push(`heading is 「${info.heading}」, not 休息一下`);
  const wantPraise = symbols.length ? `你認得了 ${symbols.join(' ')}` : '下次再一起認注音';
  if (info.praise !== wantPraise) problems.push(`praise is 「${info.praise}」, expected 「${wantPraise}」`);
  if (JSON.stringify(info.stickers) !== JSON.stringify(symbols)) problems.push(`stickers ${info.stickers.join('')} do not match the answered symbols ${symbols.join('')}`);
  return problems;
}

/** Fights 1 to 3, rest, boss and end screen, following the plan's choices. */
async function playRun(agent, plan) {
  const checks = (agent.resumeChecks = {});
  await agent.startRun();

  // Steps 2 and 3: the map and fight 1.
  await agent.mapScreen('map');
  const page = agent.page;
  const first = await stateOf(page, 'slimePair');
  const locked = await Promise.all(['swarmFodder', 'tankFodder', 'slimeTriple', 'rest', 'boss'].map((id) => stateOf(page, id)));
  const mapOk = first === 'next' && locked.every((state) => state === 'locked');
  agent.step(2, mapOk ? 'PASS' : 'FAIL', mapOk ? '史萊姆雙人組 is the only node you can pick; the rest read 未解鎖.' : `states: first ${first}, others ${locked.join(',')}`);

  await agent.pickNode('slimePair');
  await agent.look('fight', 'fight-start');
  if ((await agent.fight(plan)) !== 'reward') throw Error('fight 1 did not end in a reward');
  agent.stats.normalWins++;
  const wrong = agent.wrongCast;
  agent.step(3, wrong ? 'PASS' : 'UNSURE', `Fight 1 won in ${agent.stats.casts} casts; the first cast was wrong on purpose and showed the answer.`);

  // Step 4: the reward; step 5: the map after it and the fork.
  const rewardCheck = await agent.reward({ pick: true, shot: 'reward', reloadCheck: plan.reloads });
  if (rewardCheck) checks.reward = rewardCheck;
  agent.step(4, 'PASS', '3 cards offered with 先不要; took the first card.');
  await agent.mapScreen('map-fork');
  if (plan.reloads) {
    const before = digestSave(await agent.save());
    const after = await agent.reloadAndContinue('map');
    const same = compareTraces([before], [after]) === null;
    checks.map = { ok: same, note: same ? 'back on the map at the same step' : 'the map changed after the reload' };
  }
  const forks = await Promise.all(['swarmFodder', 'tankFodder'].map((id) => stateOf(page, id)));
  const forkOk = forks.every((state) => state === 'next');
  agent.step(5, forkOk ? 'PASS' : 'FAIL', forkOk ? '蝠與黏液 and 石怪小隊 are both pickable.' : `fork states ${forks.join(',')}`);

  // Fork fight.
  const other = plan.fork === 'swarmFodder' ? 'tankFodder' : 'swarmFodder';
  await agent.pickNode(plan.fork);
  plan.wrongAlways = true;
  await agent.look('fight', null);
  const afterFork = await agent.fight(plan);
  if (afterFork === 'end') return finishFaint(agent);
  if (afterFork !== 'reward') throw Error(`fork fight ended as ${afterFork}`);
  agent.stats.normalWins++;
  await agent.reward({ pick: false });
  await agent.mapScreen(null);
  const otherState = await stateOf(page, other);

  // Fight 3 (with a mid-fight reload in the resume run).
  await agent.pickNode('slimeTriple');
  if ((await agent.fight(plan, { midFightReload: plan.reloads })) !== 'reward') throw Error('fight 3 did not end in a reward');
  agent.stats.normalWins++;
  if (plan.reloads) checks.midFight = agent.midFightCheck ?? { ok: false, note: 'the mid-fight reload did not happen' };
  agent.step(6, otherState === 'skipped' ? 'PASS' : 'FAIL', `Won the fork fight and 史萊姆小隊; the other fork node reads ${otherState} (expected skipped).`);
  await agent.reward({ pick: false });
  await agent.mapScreen(null);

  // Step 7: rest.
  const restCheck = await agent.rest({ shot: 'rest', reloadCheck: plan.reloads });
  if (restCheck) checks.rest = restCheck;
  const hp = agent.restHp;
  const healOk = hp.after >= hp.before && hp.after <= hp.max;
  agent.step(7, healOk ? 'PASS' : 'FAIL', `生命 ${hp.before} to ${hp.after} of ${hp.max}.`);

  // Steps 8 and 9: boss and keepsake.
  await agent.pickNode('boss');
  await agent.look('fight', 'boss-start');
  const bossEnd = await agent.fight(plan);
  if (bossEnd !== 'boss-won') throw Error(`boss fight ended as ${bossEnd}`);
  agent.stats.bossWon = true;
  await agent.look('boss-won', null);
  agent.step(8, 'PASS', 'The boss fell; the board held until 繼續 ▶.');
  await page.locator('[data-battle="continue"]').click();
  await agent.reward({ pick: true, shot: null });
  agent.step(9, 'PASS', 'Took the keepsake; the end screen followed.');

  // Step 10: win end screen.
  await agent.endScreen('end-win', 'end-win');
  const winProblems = await checkEnd(agent, 'win');
  agent.step(10, winProblems.length ? 'FAIL' : 'PASS', winProblems.length ? winProblems.join('; ') : `Cheer, 今天的音 stickers (${agent.endInfo.stickers.join(' ') || 'none'}), praise 「${agent.endInfo.praise}」, 再玩一次.`);
}

async function finishFaint(agent) {
  await agent.endScreen('end-faint', 'end-faint');
  const problems = await checkEnd(agent, 'faint');
  await agent.page.getByRole('button', { name: '再玩一次' }).click();
  await agent.waitScreen('map');
  const fresh = await agent.save();
  if (fresh.step !== 0 || fresh.hp !== fresh.maxHp) problems.push('再玩一次 did not give a fresh map at full 生命');
  agent.step(11, problems.length ? 'FAIL' : 'PASS', problems.length ? problems.join('; ') : `Faint end: 休息一下, no cheer, praise 「${agent.endInfo.praise}」, 再玩一次 gives a fresh map.`);
}

/** Run one plan in its own browser context; a failure is recorded, not thrown. */
async function runPlan(browser, config, name, plan) {
  const agent = new SliceAgent(browser, { ...config, name });
  await agent.open();
  let failure = null;
  try {
    await playRun(agent, plan);
  } catch (error) {
    failure = error;
    agent.collector.errors.push(`${name}/${agent.screenName}: script stopped: ${error.message}`);
  }
  const keys = await agent.page.evaluate(() => Object.keys(localStorage)).catch(() => []);
  const summary = { ...agent.summary(failure), keys, resumeChecks: plan.reloads ? agent.resumeChecks : null };
  await agent.close();
  return summary;
}

/** AC1: the site with the flag off, then with the storage flag. */
async function checkFlagOff(browser, config, winScripts) {
  const agent = new SliceAgent(browser, { ...config, name: 'flag-off' });
  await agent.open({ withSettings: false });
  await agent.page.goto(config.baseUrl);
  await agent.page.locator('#app button').first().waitFor();
  await agent.page.waitForLoadState('networkidle');
  const page = agent.page;
  const off = {
    shippedTitleShown: (await page.locator('#app button').count()) > 0,
    sliceRoot: await page.locator('#slice-root').count(),
    sliceLinks: await page.locator('a[href*="slice"]').count(),
    sliceText: /垂直切片|slice/i.test(await page.locator('body').innerText()),
    baselineKeys: await page.evaluate(() => Object.keys(localStorage)),
  };
  off.sliceKeys = off.baselineKeys.filter((key) => key.startsWith(KEY_PREFIX));
  off.sliceOnlyChunks = winScripts.filter((script) => !agent.requestedScripts.has(script));
  await agent.close();

  for (const [value, field] of [['1', 'storageFlagOne'], ['true', 'storageFlagTrue']]) {
    const flagged = new SliceAgent(browser, { ...config, name: `flag-${value}` });
    await flagged.open({ withSettings: false, storageFlag: value });
    await flagged.page.goto(config.baseUrl);
    off[field] = await flagged.page.locator('#slice-root').getByRole('button', { name: '開始爬塔' }).waitFor({ timeout: 10_000 }).then(() => true, () => false);
    await flagged.close();
  }
  return off;
}

// -------------------------------------------------------------------- main

async function gitCommit() {
  try {
    return execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'unavailable';
  }
}

/** The same problem seen in three runs is one finding, with its count. */
function uniqueLines(lines) {
  const counts = new Map();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return [...counts].map(([line, count]) => (count > 1 ? `${line} (seen ${count} times)` : line));
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const started = Date.now();
  const out = resolve(options.out ?? `test-results/playtest-slice/${taipeiStamp(new Date())}`);
  const shotDir = join(out, 'screenshots');
  await mkdir(shotDir, { recursive: true });

  let preview = null;
  let browser = null;
  try {
    preview = options.serve ? await startPreview() : null;
    const baseUrl = preview?.url ?? options.url;
    const launcher = { chromium, firefox, webkit }[options.browser];
    browser = await launcher.launch({ headless: !options.headed });

    const collector = { external: [], errors: [], copyHits: [], layoutHits: [], screens: [], shots: [] };
    const config = { baseUrl, viewport: options.viewportSize, theme: options.theme, seed: options.seed, shotDir, collector };

    const win = await runPlan(browser, config, 'win', makePlan('swarmFodder'));
    const faint = await runPlan(browser, config, 'faint', makePlan('tankFodder', { faint: true }));
    const resume = await runPlan(browser, config, 'resume', makePlan('swarmFodder', { reloads: true }));
    const flagOff = await checkFlagOff(browser, config, win.scripts);
    flagOff.queryFlagPersisted = win.queryFlagPersisted === true;

    const runs = [win, faint, resume];
    const badKeys = [...new Set(runs.flatMap((run) => run.keys ?? []))].filter((key) => !key.startsWith(KEY_PREFIX) && !flagOff.baselineKeys.includes(key));
    const evidence = {
      runs: { win, faint, resume },
      flagOff,
      steps: { ...win.steps, 11: faint.steps[11] },
      copyHits: collector.copyHits,
      layoutHits: collector.layoutHits,
      screensScanned: collector.screens,
      errors: collector.errors,
      externalRequests: collector.external,
      badKeys,
      bundle: await bundleInfo(),
    };
    for (const run of runs) delete run.keys;

    const { results, steps } = buildResults(evidence, options);
    const findings = [
      ...collector.errors.map((text) => `Run problem: ${text}`),
      ...collector.copyHits.map((hit) => `Child copy: ${hit.run}/${hit.screen}: ${hit.kind} 「${hit.match}」`),
      ...uniqueLines(collector.layoutHits.map((hit) => `Layout: ${hit.screen}: ${hit.problem}`)),
    ];
    const meta = {
      date: taipeiClock(new Date()),
      version: JSON.parse(await readFile('package.json', 'utf8')).version,
      commit: await gitCommit(),
      buildKind: preview ? 'production build, served from dist/ with vite preview' : 'site at --url (checked for debug tools and the CSP meta tag)',
      url: baseUrl,
      browser: options.browser,
      viewport: options.viewport,
      theme: options.theme,
      seed: options.seed,
      wallTime: `${((Date.now() - started) / 1000).toFixed(0)} s`,
    };

    const values = reportValues({ results, steps, runs, findings, shots: collector.shots.map((shot) => `screenshots/${shot}.png`), meta });
    await writeFile(join(out, 'report.md'), fillTemplate(await readFile(TEMPLATE, 'utf8'), values));
    await writeFile(join(out, 'report.json'), `${JSON.stringify({ meta, results, steps, findings, evidence }, null, 2)}\n`);

    console.table(Object.entries(results).map(([id, { result }]) => ({ row: id, result })));
    console.log(`Report: ${join(out, 'report.md')}`);
    if (Object.values(results).some(({ result }) => result === 'FAIL')) process.exitCode = 1;
  } finally {
    await browser?.close();
    preview?.child.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
