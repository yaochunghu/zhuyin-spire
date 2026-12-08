/**
 * The browser side of the slice playtest kit: one SliceAgent drives one browser context
 * through the slice using real clicks, as a player would. It reads the expected answer
 * of a cast from the game's own saved run (localStorage), exactly as
 * tests/e2e/slice-smoke.spec.ts does, so a production build needs no hook.
 */
import { join } from 'node:path';
import { childCopyProblems, digestSave, wrongTokens } from './playtest-slice-lib.mjs';

export const RUN_KEY = 'zhuyin-spire-slice-run-v1';
export const SETTINGS_KEY = 'zhuyin-spire-slice-settings-v1';
export const FLAG_KEY = 'zhuyin-spire-slice';
export const KEY_PREFIX = 'zhuyin-spire-slice-';

/** Button words, quoted from the shipped game (src/slice/ui/strings.ts). */
const WORDS = {
  start: '開始爬塔',
  resume: '繼續爬塔',
  restHeal: '休息一下，把心補回來',
  next: '繼續 ▶',
  playAgain: '再玩一次',
  restartNotice: '這一場重新開始了',
};

/** Finite document animations only, so a screenshot is not taken mid-flight. */
async function settle(page) {
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((animation) => {
      if (animation.playState !== 'running' && animation.playState !== 'pending') return false;
      if (animation.timeline && animation.timeline.constructor.name !== 'DocumentTimeline') return false;
      const timing = animation.effect?.getComputedTiming();
      return timing && Number.isFinite(Number(timing.iterations)) && Number.isFinite(timing.endTime);
    });
    await Promise.all(finite.map((animation) => animation.finished.catch(() => {})));
  });
}

/** Runs in the page: visible text and labels of <main> (collapsed adult text excluded), plus layout trouble. */
function inspectPage() {
  const main = document.querySelector('main');
  if (!main) return { texts: [], problems: ['no <main> on the page'] };
  const hidden = (el) => !el.checkVisibility() || el.closest('details:not([open]) > :not(summary)');

  const texts = [];
  const walker = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const parent = walker.currentNode.parentElement;
    if (parent && !hidden(parent)) texts.push(walker.currentNode.textContent);
  }
  for (const el of main.querySelectorAll('[aria-label]')) {
    if (!hidden(el)) texts.push(el.getAttribute('aria-label'));
  }

  const problems = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth) problems.push(`horizontal overflow (${root.scrollWidth} > ${root.clientWidth})`);

  const name = (el) => (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 14);
  // An open cast panel is a modal dialog: the board under it is covered on purpose, so only the dialog is checked.
  const scope = document.querySelector('[role="dialog"][aria-modal="true"]') ?? main;
  const boxes = [...scope.querySelectorAll('button:not(.slice-card):not(.slice-cast-token), h2, summary')]
    .filter((el) => !hidden(el))
    .map((el) => ({ el, box: el.getBoundingClientRect() }))
    .filter(({ box }) => box.width > 0 && box.height > 0);
  for (const { el, box } of boxes) {
    const outside = box.left < -1 || box.right > root.clientWidth + 1 || box.top < -1 || box.bottom > root.clientHeight + 1;
    if (outside) problems.push(`「${name(el)}」 is outside the viewport`);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const overlapX = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
      const overlapY = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
      if (overlapX > 1 && overlapY > 1) problems.push(`「${name(a.el)}」 overlaps 「${name(b.el)}」`);
    }
  }
  return { texts, problems };
}

export class SliceAgent {
  /**
   * @param browser a Playwright browser
   * @param config { name, baseUrl, viewport, theme, seed, shotDir, collector }
   */
  constructor(browser, config) {
    this.browser = browser;
    this.config = config;
    this.collector = config.collector;
    this.name = config.name;
    this.trace = [];
    this.stats = { normalWins: 0, bossWon: false, rests: 0, rewardPicks: 0, casts: 0 };
    this.castIndex = 0;
    this.steps = {};
    this.started = Date.now();
  }

  // -------------------------------------------------------------- browser

  async open({ withSettings = true, storageFlag = null } = {}) {
    const { viewport, theme } = this.config;
    this.context = await this.browser.newContext({
      viewport,
      colorScheme: theme === 'dark' ? 'dark' : 'light',
      reducedMotion: 'reduce',
    });
    if (withSettings) {
      await this.context.addInitScript(([key, value]) => localStorage.setItem(key, JSON.stringify({ theme: value, pencil: 'on' })), [SETTINGS_KEY, theme]);
    }
    if (storageFlag) {
      await this.context.addInitScript(([key, value]) => localStorage.setItem(key, value), [FLAG_KEY, storageFlag]);
    }
    this.page = await this.context.newPage();
    this.screenName = 'boot';
    this.requestedScripts = new Set();
    const origin = new URL(this.config.baseUrl).origin;
    this.page.on('request', (request) => {
      const url = new URL(request.url());
      if (['data:', 'blob:'].includes(url.protocol)) return;
      if (url.origin !== origin) this.collector.external.push(`${this.name}: ${request.url()}`);
      if (request.resourceType() === 'script') this.requestedScripts.add(url.pathname);
    });
    this.page.on('pageerror', (error) => this.logError(`pageerror: ${error.message}`));
    this.page.on('console', (message) => {
      if (message.type() === 'error') this.logError(`console: ${message.text()}`);
    });
  }

  async close() {
    await this.context?.close();
  }

  logError(text) {
    this.collector.errors.push(`${this.name}/${this.screenName}: ${text}`);
  }

  slicePageUrl() {
    const url = new URL(this.config.baseUrl);
    url.searchParams.set('slice', '1');
    url.searchParams.set('seed', String(this.config.seed));
    return url.href;
  }

  async save() {
    return this.page.evaluate((key) => JSON.parse(localStorage.getItem(key)), RUN_KEY);
  }

  screen() {
    return this.page.evaluate(() => document.querySelector('main')?.dataset.screen ?? null);
  }

  async waitScreen(screen) {
    await this.page.locator(`main[data-screen="${screen}"]`).waitFor();
  }

  // ------------------------------------------------------------- evidence

  /** Scan the current screen for child copy and layout, and optionally take a screenshot. */
  async look(label, shot = null) {
    this.screenName = label;
    const { texts, problems } = await this.page.evaluate(inspectPage);
    for (const text of texts) {
      for (const hit of childCopyProblems(text)) {
        this.collector.copyHits.push({ run: this.name, screen: label, kind: hit.kind, match: hit.match });
      }
    }
    for (const problem of problems) this.collector.layoutHits.push({ run: this.name, screen: label, problem });
    this.collector.screens.push(`${this.name}/${label}`);
    if (shot && !this.collector.shots.includes(shot)) {
      await settle(this.page);
      await this.page.screenshot({ path: join(this.config.shotDir, `${shot}.png`) });
      this.collector.shots.push(shot);
    }
  }

  async record(label) {
    this.trace.push({ label, state: digestSave(await this.save()) });
  }

  step(number, result, note) {
    this.steps[number] = { result, note };
  }

  // ----------------------------------------------------------------- flow

  /** Open the slice, prove the build is production, and press 開始爬塔. */
  async startRun() {
    await this.page.goto(this.slicePageUrl());
    const root = this.page.locator('#slice-root');
    await root.getByRole('button', { name: WORDS.start }).waitFor();
    const production = await this.page.evaluate(() => ({
      debugHook: window.__zsDebug !== undefined,
      debugPanel: document.querySelector('#zhuyin-debug-root') !== null,
      viteOverlay: document.querySelector('vite-error-overlay') !== null,
      csp: document.querySelector('meta[http-equiv="Content-Security-Policy"]') !== null,
    }));
    this.production = production;
    if (production.debugHook || production.debugPanel || production.viteOverlay || !production.csp) {
      throw Error(`this is not a production build: ${JSON.stringify(production)}`);
    }
    await this.look('title', 'title');
    this.queryFlagPersisted = await this.page.evaluate((key) => localStorage.getItem(key) !== null, FLAG_KEY);
    this.step(1, 'PASS', `Slice title with ${WORDS.start}; production build (no debug hook or panel, no error overlay, Content-Security-Policy meta present).`);
    await root.getByRole('button', { name: WORDS.start }).click();
    await this.waitScreen('map');
  }

  async pickNode(id) {
    await this.page.locator(`[data-node="${id}"][data-state="next"]`).click();
    await this.record(`node:${id}`);
  }

  /** Reload the page and continue the saved run; return the digest of what resumed. */
  async reloadAndContinue(expectedScreen) {
    await this.page.reload();
    await this.page.locator('#slice-root').getByRole('button', { name: WORDS.resume }).click();
    await this.waitScreen(expectedScreen);
    return digestSave(await this.save());
  }

  async mapScreen(shot) {
    await this.waitScreen('map');
    await this.look('map', shot);
  }

  /**
   * Play one fight to its end. Returns 'reward', 'end' or 'boss-won' (the won boss
   * board, which waits for 繼續 ▶).
   * @param plan { wantWrong(castIndex): boolean }
   * @param options { midFightReload: boolean }
   */
  async fight(plan, { midFightReload = false } = {}) {
    const startIndex = this.trace.length;
    const startCastIndex = this.castIndex;
    const startState = digestSave(await this.save());
    let reloaded = null;

    for (let i = 0; i < 400; i++) {
      const screen = await this.screen();
      if (screen !== 'fight') return screen;
      if (await this.page.locator('main[data-defeated="true"]').count()) return 'boss-won';

      if (await this.page.locator('[data-battle="cast"]').count()) {
        await this.cast(plan);
      } else if (midFightReload && !reloaded && (await this.save()).combat.discardPile.length > 0) {
        reloaded = await this.reloadMidFight(startState);
        this.midFightCheck = reloaded;
        this.trace.length = startIndex;
        this.castIndex = startCastIndex;
      } else {
        await this.playOrEndTurn();
      }
    }
    throw Error('a fight did not end after 400 steps');
  }

  /** The agent's card policy is a function of the page alone, so every run plays the same. */
  async playOrEndTurn() {
    const attack = this.page.locator('.slice-card[data-frame="attack"]:not(:disabled)').first();
    const any = this.page.locator('.slice-card:not(:disabled)').first();
    const save = await this.save();
    const card = (await attack.count()) ? attack : (await any.count()) ? any : null;
    if (card) {
      this.beforeCard = { energy: save.combat.energy };
      await card.click();
      // AC5: every card play asks a cast. A card that does not open the panel fails the run.
      await this.page.locator('[data-battle="cast"]').waitFor({ timeout: 5_000 });
    } else {
      await this.record('end-turn');
      await this.page.locator('[data-battle="end-turn"]').click();
    }
  }

  async cast(plan) {
    const panel = this.page.locator('[data-battle="cast"]');
    const before = await this.save();
    const prompt = before.prompt;
    await this.record('prompt');
    await this.look('cast', 'cast');

    const wrong = plan.wantWrong(this.castIndex++);
    const tokens = wrong ? wrongTokens(prompt) : prompt.answerTokens;
    for (const token of tokens) {
      await panel.locator(`.slice-cast-token[data-token="${token}"]:not(:disabled)`).first().click();
    }
    await panel.locator('[data-battle="submit"]').click();
    this.stats.casts++;

    if (wrong) {
      await panel.locator('[data-cast="reveal"]').waitFor();
      if (!this.wrongCast) this.wrongCast = await this.checkWrongCast(before);
      await this.look('cast-wrong', 'cast-wrong');
      await panel.getByRole('button', { name: WORDS.next }).click();
    }
    await panel.waitFor({ state: 'detached' });
  }

  /** AC5: what a wrong cast leaves behind. Called once, while the reveal is open. */
  async checkWrongCast(before) {
    const panel = this.page.locator('[data-battle="cast"]');
    const after = await this.save();
    const uid = before.combat.pending.uid;
    const buttons = await panel.locator('button').evaluateAll((all) => all.map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim()));
    return {
      cardSpent: after.combat.discardPile.some((card) => card.uid === uid) && !after.combat.hand.some((card) => card.uid === uid),
      energyBefore: this.beforeCard?.energy ?? null,
      energyAfter: after.combat.energy,
      energySpent: this.beforeCard ? after.combat.energy < this.beforeCard.energy : false,
      revealShown: (await panel.locator('[data-cast="answer-label"]').textContent())?.includes('正確答案') ?? false,
      againButton: (await panel.locator('[data-battle="again"]').count()) > 0,
      tokensStillEnabled: (await panel.locator('.slice-cast-token:not(:disabled)').count()) > 0,
      timerElements: await panel.locator('[role="timer"], [class*="timer"], [data-cast="timer"], progress, meter').count(),
      skipButtons: buttons.filter((label) => /跳過|略過|skip/i.test(label)),
      buttons,
    };
  }

  /** AC4: reload in the middle of a fight; it must restart from its start and say so. */
  async reloadMidFight(startState) {
    const resumed = await this.reloadAndContinue('fight');
    const notice = await this.page.locator('[data-battle="notice"][data-restart="true"]').textContent();
    const noticeShown = notice?.trim() === WORDS.restartNotice;
    const sameStart = JSON.stringify(resumed) === JSON.stringify(startState);
    await this.look('fight-restarted', null);
    return {
      ok: noticeShown && sameStart,
      note: `${noticeShown ? 'the board says 這一場重新開始了' : 'the restart notice is missing'}; ${sameStart ? 'the fight is back at its start state' : 'the fight did not return to its start state'}`,
    };
  }

  /** After a won fight: reward screen. Pick the first card, or skip. */
  async reward({ pick, shot, reloadCheck = false }) {
    await this.waitScreen('reward');
    await this.look('reward', shot);
    const offer = await this.page.locator('.slice-reward-card').evaluateAll((all) => all.map((card) => card.getAttribute('aria-label')));
    await this.record('reward');
    let resumeCheck = null;
    if (reloadCheck) {
      const resumed = await this.reloadAndContinue('reward');
      const sameOffer = JSON.stringify(await this.page.locator('.slice-reward-card').evaluateAll((all) => all.map((card) => card.getAttribute('aria-label')))) === JSON.stringify(offer);
      resumeCheck = { ok: sameOffer && resumed.phase === 'reward', note: sameOffer ? 'the same offer after the reload' : 'the offer changed after the reload' };
    }
    if (pick) {
      await this.page.locator('.slice-reward-card[data-reward]').first().click();
      this.stats.rewardPicks++;
    } else {
      await this.page.locator('[data-reward="skip"]').click();
    }
    return resumeCheck;
  }

  /** The rest node: heal and return to the map. */
  async rest({ shot, reloadCheck = false }) {
    await this.page.locator('[data-node="rest"][data-state="next"]').click();
    await this.waitScreen('rest');
    await this.look('rest', shot);
    const before = await this.save();
    await this.record('rest');
    let resumeCheck = null;
    if (reloadCheck) {
      const resumed = await this.reloadAndContinue('rest');
      const same = resumed.phase === 'rest' && resumed.hp === before.hp;
      resumeCheck = { ok: same, note: same ? 'back on the rest screen with the same 生命' : 'the rest screen or 生命 changed after the reload' };
    }
    await this.page.getByRole('button', { name: WORDS.restHeal }).click();
    await this.waitScreen('map');
    const after = await this.save();
    this.stats.rests++;
    this.restHp = { before: before.hp, after: after.hp, max: after.maxHp };
    return resumeCheck;
  }

  /** The end screen: look, and read what it shows. */
  async endScreen(label, shot) {
    await this.waitScreen('end');
    await this.look(label, shot);
    const save = await this.save();
    const page = this.page;
    this.endInfo = {
      ending: await page.locator('main').getAttribute('data-ending'),
      heading: (await page.locator('h2').first().textContent())?.trim(),
      praise: (await page.locator('[data-end="praise"]').textContent())?.trim(),
      stickers: await page.locator('.slice-sticker').evaluateAll((all) => all.map((el) => el.getAttribute('aria-label'))),
      answeredSymbols: save.answeredSymbols,
      playAgain: (await page.getByRole('button', { name: WORDS.playAgain }).count()) > 0,
      cheer: (await page.locator('main').innerText()).includes('好棒'),
    };
    await this.record(`end:${this.endInfo.ending}`);
    return this.endInfo;
  }

  summary(error = null) {
    return {
      name: this.name,
      done: error === null,
      error: error?.message ?? null,
      ending: this.endInfo?.ending ?? null,
      ...this.stats,
      wallMs: Date.now() - this.started,
      trace: this.trace,
      steps: this.steps,
      wrongCast: this.wrongCast ?? null,
      restHp: this.restHp ?? null,
      endInfo: this.endInfo ?? null,
      production: this.production ?? null,
      queryFlagPersisted: this.queryFlagPersisted ?? null,
      scripts: [...this.requestedScripts],
      midFightCheck: this.midFightCheck ?? null,
    };
  }
}
