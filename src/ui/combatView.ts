import { createModalShell, showModalShell, dismissModalShell, lockPageScroll } from './modal';
import { CARDS, getCard, resolveCard } from '../data/cards';
import { ACT_PLACE_NAMES } from '../data/map';
import {
  ENEMIES,
  intentIsUrgent,
  intentLabel,
  intentMultiHint,
  intentNextHint,
  intentTotalDamage,
  intentTotalLabel,
} from '../data/enemies';
import { drinkAimedPotion, renderPotionBelt } from './potionBelt';
import {
  intentCueIcon,
  intentCues,
  intentCueTitle,
  isNewArrival,
  noteArrivals,
  strengthBadge,
  takeEntrance,
  type ArrivalLog,
  type IntentCue,
} from './enemyCues';
import { renderRelicBadges } from './relicBadges';
import {
  canPlay,
  effectiveCost,
  intentForUnit,
  intentStepForUnit,
  isEligibleHandChoice,
  livingEnemies,
  nextIntentForUnit,
  weakTurnsAfterEnemyAction,
  type CombatCard,
  type CombatState,
  type EnemyUnit,
} from '../game/combat';
import { cardTargetType } from '../game/battle/effects';
import {
  canTutorialEndTurn,
  canTutorialPlayCard,
  consumeCombatFx,
  getOwnedRelics,
  playerEndTurn,
  selectCombatEnemy,
  tryPlayCard,
} from '../game/state';
import { sfx } from '../game/audio';
import { gameplayMs } from '../game/settings';
import { playCombatFxBatch, queryCombatAnchors } from './cardFx';
import { cardAriaLabel, cardFaceHtml } from './cards';
import { bindCardDrag, cleanupDragUi, collectDropTargets } from './dragPlay';
import { teachingTimers } from './pauseTimers';
import { isPhoneLayout } from './responsive';
import {
  appendCoach,
  app,
  clearFloatSoon,
  playOutcomeOverlay,
  render,
  run,
  session,
  showFlash,
} from './runtime';
import { resolveArt } from './artLookup';
import { artImageHtml, preloadCardArt } from './artView';
import { codeArtSlotHtml } from './codeArtHost';
import { intentArtHtml, optionalCodeArt } from './codeArtMarkup';
import {
  enemyArtKeyForHp,
  enemyStageArtKeys,
  freshArtKeyFor,
  heroBaseArtKey,
  heroCombatArtKeys, heroRestingCodePose,
} from './damageStage';
import { flashHeroPose, preloadArt, takeQueuedHeroPose } from './heroPose';
import { combatVoiceSnapshot, voiceButton, voiceEnemyTurnResolved } from './voiceDirector';

function activePowerLabels(ids: string[]): string {
  return ids.map((id) => {
    const card = Object.values(CARDS).find((entry) => entry.designId === id);
    return card?.name ?? id;
  }).join('、');
}

/** Group pile cards by defId for a compact grid (×N badge). */
/** Inspect draw or discard pile (kid-friendly grid). */
function renderPileViewer(kind: 'draw' | 'discard', cards: CombatCard[]): HTMLElement {
  const overlay = document.createElement('div');
  overlay.className = 'deck-viewer pile-viewer';

  const title = kind === 'draw' ? '📚 抽牌' : '🗑️ 棄牌';
  overlay.setAttribute('aria-label', title);
  const shell = createModalShell(title);
  const finish = () => {
    session.pileViewer = null;
    dismissModalShell(shell);
    app().querySelector<HTMLButtonElement>('.combat-pile-btn')?.focus();
  };

  const head = document.createElement('div');
  head.className = 'deck-viewer-head';
  head.innerHTML = `
    <div class="kid-prompt">${title} ×${cards.length}</div>
    <p class="adult-text">${
      kind === 'draw'
        ? '抽牌堆裡現在有這些牌。下一張從後面抽出。'
        : '已經用過、棄掉的牌'
    }</p>
  `;
  overlay.appendChild(head);

  const grid = document.createElement('div');
  grid.className = 'deck-viewer-grid';
  if (cards.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'adult-text center';
    empty.textContent = '（空的）';
    grid.appendChild(empty);
  } else {
    for (const card of cards) {
      const def = resolveCard(card.defId, card.upgradeLevel);
      const cell = document.createElement('div');
      cell.className = `deck-viewer-card card ${def.type}`;
      cell.innerHTML = cardFaceHtml(def);
      grid.appendChild(cell);
    }
  }
  overlay.appendChild(grid);

  const close = document.createElement('button');
  close.className = 'btn-primary btn-kid-main';
  close.innerHTML = `<span class="btn-emoji">✅</span>`;
  close.setAttribute('aria-label', '關閉');
  close.addEventListener('click', () => {
    sfx.click();
    finish();
  });
  overlay.appendChild(close);
  shell.appendChild(overlay);
  queueMicrotask(() => {
    if (shell.isConnected) { showModalShell(shell, finish); close.focus(); }
  });
  return shell;
}

export async function playPendingCombatFx(): Promise<void> {
  // Never consume a second batch while the current one is still playing.
  // A render can be requested by a timer during FX; consuming first would
  // silently drop the queued animation.
  if (session.combatFxPlaying) return;
  const leadPose = takeQueuedHeroPose();
  const batch = consumeCombatFx(run());
  if (batch.length === 0) {
    if (leadPose) requestAnimationFrame(() => flashHeroPose(leadPose, app()));
    return;
  }

  session.combatFxPlaying = true;
  syncCombatInteractionState();
  app().querySelector('.combat-screen')?.classList.add('fx-playing');

  // Wait for 1080p stage scale + layout so pile/hand rects are real (not 0,0)
  await new Promise<void>((r) => {
    requestAnimationFrame(() => requestAnimationFrame(() => r()));
  });
  const anchors = queryCombatAnchors(app());
  // The card's pose leads; strike / block / hurt FX re-pose as they play.
  if (leadPose) flashHeroPose(leadPose, app());

  try {
    await playCombatFxBatch(batch, anchors, (defId) => cardFaceHtml(getCard(defId)));
  } finally {
    session.combatFxPlaying = false;
    app().querySelector('.combat-screen')?.classList.remove('fx-playing');
    // The post-action combat DOM was already rendered before FX started.
    // Re-enable it in place so the battlefield, hand, and background do not
    // flash from a second full-screen remount after every play/draw/discard.
    syncCombatInteractionState();
  }
}

function slainThisBlow(): string[] {
  const ids: string[] = [];
  for (const fx of run().lastCombatFx) {
    if (fx.type !== 'playerStrike') continue;
    for (const impact of fx.impacts) {
      if (impact.killed) ids.push(impact.enemyId);
    }
  }
  return ids;
}

function endingFoe(): { emoji: string; isBoss: boolean; isElite: boolean } {
  const combat = run().combat;
  const held = session.battleOutroHoldIds;
  const unit =
    combat?.enemies.find((enemy) => held.includes(enemy.id)) ??
    combat?.enemies.find((enemy) => !enemy.alive || enemy.hp <= 0) ??
    combat?.enemies[0];
  const def = unit ? ENEMIES[unit.defId] : undefined;
  return {
    emoji: def?.emoji ?? '🟢',
    isBoss: !!def?.isBoss,
    isElite: !!def?.isElite,
  };
}

function waitForCombatFx(): Promise<void> {
  const started = Date.now();
  return new Promise((resolve) => {
    const tick = (): void => {
      if (!session.combatFxPlaying || Date.now() - started > 8000) {
        resolve();
        return;
      }
      window.setTimeout(tick, 40);
    };
    tick();
  });
}

/**
 * A fight-ending cast must not cover the battlefield with the spelling card.
 * Hold the slain monster, play the hit, poof them, then the victory or faint beat.
 */
/** A fatal end turn should play the battlefield outro before the defeat screen. */
export function endTurnShouldPlayOutro(screen: string): boolean {
  return screen === 'defeat' || screen === 'victory';
}

export async function presentBattleEnding(): Promise<void> {
  if (session.battleOutro || session.outcomeAnimPlaying) return;
  session.battleOutro = true;
  session.battleDeathCue = false;
  session.battleOutroHoldIds = slainThisBlow();
  render();
  await waitForCombatFx();
  session.battleDeathCue = true;
  render();
  await new Promise((resolve) => {
    window.setTimeout(resolve, gameplayMs(720));
  });
  const defeat = run().screen === 'defeat';
  const foe = endingFoe();
  playOutcomeOverlay(
    defeat ? 'faint' : 'kill',
    {
      emoji: defeat ? '🥋' : foe.emoji,
      isBoss: foe.isBoss,
      isElite: foe.isElite,
      act: run().actIndex + 1,
    },
    () => {
      session.battleOutro = false;
      session.battleDeathCue = false;
      session.battleOutroHoldIds = [];
      session.castLocked = false;
      render();
    },
  );
}

function battleHasEnded(): boolean {
  const screen = run().screen;
  return screen === 'reward' || screen === 'victory' || screen === 'defeat';
}

function syncCombatInteractionState(): void {
  const state = run();
  const combat = state.screen === 'combat' ? state.combat : null;
  const locked =
    !combat ||
    combat.status !== 'playing' ||
    session.combatFxPlaying ||
    session.outcomeAnimPlaying;

  app().querySelectorAll<HTMLButtonElement>('.hand .card[data-uid]').forEach((button) => {
    const uid = button.dataset.uid;
    const playable =
      !!combat &&
      !!uid &&
      canPlay(combat, uid) &&
      canTutorialPlayCard(state, uid);
    button.disabled = locked || !playable;
    button.classList.toggle('unplayable', !playable);
  });

  const endTurn = app().querySelector<HTMLButtonElement>('.end-turn-btn');
  if (endTurn) {
    endTurn.disabled = locked || !canTutorialEndTurn(state);
  }

  app().querySelectorAll<HTMLButtonElement>('.combat-pile-btn').forEach((button) => {
    button.disabled = locked || !!state.tutorial;
  });
}

function playCardFromUi(uid: string, targetIds: string[] = [], chosenHandUid?: string): void {
  if (session.combatFxPlaying || session.outcomeAnimPlaying) return;
  const combat = run().combat;
  const card = combat?.hand.find((entry) => entry.uid === uid);
  if (!combat || !card) return;
  const definition = resolveCard(card.defId, card.upgradeLevel);
  const choices = definition.handChoice
    ? combat.hand.filter((entry) => entry.uid !== uid && isEligibleHandChoice(definition, entry))
    : [];
  if (chosenHandUid === undefined && choices.length > 0) {
    cleanupDragUi();
    const dialog = createModalShell('選一張攻擊牌');
    dialog.id = 'zhuyin-card-choice';
    const releaseScroll = lockPageScroll();
    const panel = document.createElement('div');
    panel.className = 'card-choice-panel';
    const title = document.createElement('h2');
    title.textContent = '👆 選一張攻擊牌';
    panel.appendChild(title);
    const close = () => { dismissModalShell(dialog); releaseScroll(); };
    for (const [index, choice] of choices.entries()) {
      const button = document.createElement('button');
      button.className = 'btn-secondary card-choice-button';
      button.textContent = `${index + 1} · ${resolveCard(choice.defId, choice.upgradeLevel).name}`;
      button.dataset.choiceUid = choice.uid;
      button.addEventListener('click', () => {
        close();
        playCardFromUi(uid, targetIds, choice.uid);
      });
      panel.appendChild(button);
    }
    const cancel = document.createElement('button');
    cancel.className = 'btn-secondary';
    cancel.textContent = '取消';
    cancel.addEventListener('click', () => {
      close();
      voiceButton('u.back');
    });
    panel.appendChild(cancel);
    dialog.appendChild(panel);
    showModalShell(dialog, close);
    return;
  }
  // Always scrub drag ghosts before leaving combat UI
  cleanupDragUi();
  sfx.cardPlay();
  tryPlayCard(run(), uid, targetIds, chosenHandUid);
  if (run().screen === 'castCheck') {
    session.hintSpell = null;
    session.spellAttempt = [];
    session.spellUsedBankIdx = [];
    session.castLocked = false;
    session.castSpeechPlayedForOpen = false;
    session.speechFallbackText = null;
    teachingTimers.clear(session.autoSubmitTimer);
    cleanupDragUi();
    render();
  } else if (battleHasEnded()) {
    const flash = run().flash;
    if (flash) showFlash(flash);
    void presentBattleEnding();
  } else if (run().flash) {
    showFlash(run().flash as string);
    render();
  }
}

/** UI-only memory of each fight's starting row, for the 新來的 greeting. */
const arrivalLogs = new WeakMap<CombatState, ArrivalLog>();

function arrivalLogFor(combat: CombatState): ArrivalLog {
  const log = noteArrivals(
    arrivalLogs.get(combat),
    combat.enemies.map((enemy) => enemy.id),
    combat.turn,
  );
  arrivalLogs.set(combat, log);
  return log;
}

function intentChipsHtml(cues: readonly IntentCue[], strengthMark: boolean): string {
  const chips = [
    ...cues.map((cue) => `<span class="intent-cue-chip intent-cue-chip-${cue}">${intentCueIcon(cue)}</span>`),
    ...(strengthMark ? ['<span class="intent-cue-chip intent-strength-mark">💪</span>'] : []),
  ];
  return chips.length ? `<span class="intent-chips" aria-hidden="true">${chips.join('')}</span>` : '';
}

function renderEnemySlot(
  unit: EnemyUnit,
  combat: CombatState,
  opts: { damaged: boolean; castOk: boolean },
): HTMLElement {
  const def = ENEMIES[unit.defId] ?? ENEMIES.slime!;
  const intent = intentForUnit(unit, combat);
  const nextIntent = nextIntentForUnit(unit, combat);
  // Strength is already inside the intent numbers; these cues only explain them.
  const strengthCap = def.strengthCap ?? 0;
  const strength = Math.min(strengthCap, unit.strength ?? 0);
  const nextStrength = Math.min(strengthCap, strength + (unit.bankedStrength ?? 0));
  const strengthInfo = strengthBadge(strength);
  const nowStep = intentStepForUnit(unit, 0);
  const nextStep = intentStepForUnit(unit, 1);
  const canSummon = !unit.summoned && combat.enemies.length < 3;
  const cueContext = {
    canSummon,
    hasBuffableAlly: combat.enemies.some(
      (other) =>
        other.id !== unit.id &&
        other.alive &&
        other.hp > 0 &&
        (ENEMIES[other.defId]?.strengthCap ?? 0) > (other.strength ?? 0),
    ),
    canGrowSelf: strengthCap > nextStrength,
  };
  const nowCues = intentCues(nowStep.step, { ...cueContext, phaseEnter: nowStep.phaseEnter });
  const nextCues = intentCues(nextStep.step, {
    ...cueContext,
    canSummon: canSummon && !nowCues.includes('summon'),
    phaseEnter: nextStep.phaseEnter,
  });
  const nowStrengthMark = intent.kind !== 'block' && strength > 0;
  const nextStrengthMark = nextIntent.kind !== 'block' && nextStrength > 0;
  const braceSoon = nowCues.includes('brace') || nextCues.includes('brace');
  const arrivals = arrivalLogFor(combat);
  const newArrival = !!unit.justSummoned || isNewArrival(arrivals, unit.id, combat.turn);
  const arriving = newArrival && takeEntrance(arrivals, unit.id, combat.turn);
  const weak = unit.weakTurns > 0;
  // This action uses the current duration. The 下回合 pill uses whatever
  // remains after that action ticks Weak.
  const nextWeak = weakTurnsAfterEnemyAction(unit.weakTurns) > 0;
  const multiHint = intentMultiHint(intent, weak);
  const intentTitle = intentLabel(intent, weak);
  const hpPct = Math.max(0, (unit.hp / unit.maxHp) * 100);
  const selected = combat.selectedEnemyId === unit.id && unit.alive;
  const dead = !unit.alive || unit.hp <= 0;
  const justSlain =
    dead &&
    session.battleOutro &&
    (session.battleOutroHoldIds.includes(unit.id));
  const holdPortrait = justSlain && !session.battleDeathCue;
  const urgent = !dead && intentIsUrgent(intent, combat.heroHp, combat.block, weak);
  const nextUrgent =
    !dead && intentIsUrgent(nextIntent, combat.heroHp, combat.block, nextWeak);
  // Cap shield bar display relative to maxHp for readability
  const shieldPct = Math.min(100, (unit.block / Math.max(unit.maxHp, 1)) * 100);

  const slot = document.createElement('div');
  slot.className =
    'enemy-slot' +
    (selected ? ' enemy-selected' : '') +
    (dead && !holdPortrait ? ' enemy-dead' : '') +
    (justSlain && session.battleDeathCue ? ' enemy-just-defeated' : '') +
    (opts.damaged && !dead ? ' enemy-hurt' : '') +
    (unit.block > 0 && !dead ? ' has-block' : '') +
    (urgent ? ' enemy-intent-urgent' : '') +
    (!dead && braceSoon ? ' enemy-brace-soon' : '') +
    (!dead && newArrival ? ' enemy-new-arrival' : '') +
    (!dead && arriving ? ' enemy-arriving' : '') +
    (!dead && session.potionAimSlot !== null ? ' potion-aim-target' : '');
  slot.dataset.enemyId = unit.id;
  if (!dead) {
    slot.dataset.drop = 'enemy';
    slot.setAttribute('role', 'button');
    slot.tabIndex = 0;
    slot.setAttribute(
      'aria-label',
      `${def.name} ❤️${unit.hp}${unit.block > 0 ? ` 盾${unit.block}` : ''}${unit.vulnerableTurns > 0 ? ` 易傷${unit.vulnerableTurns}回合` : ''}${strength > 0 ? ` 力量+${strength}` : ''}${newArrival ? ' 新來的' : ''} ${intentTitle}${urgent ? '（危險）' : ''}${nowCues.length ? ` ${intentCueTitle(nowCues)}` : ''}${!nowCues.includes('brace') && nextCues.includes('brace') ? ` ${intentCueTitle(['brace'])}` : ''}${selected ? '（已選）' : ''}`,
    );
  }

  // Bosses swap to scuffed / beaten stills by HP; other enemies keep one still.
  const enemyArtKey = enemyArtKeyForHp(unit.defId, unit.hp, unit.maxHp);
  const freshEnemyArtKey = freshArtKeyFor(unit.defId) ?? undefined;
  const poofNow = dead && !holdPortrait;
  const debutPoof = poofNow && justSlain;
  const portraitFallback = enemyArtKey
    ? artImageHtml(enemyArtKey, 'enemy-miniature-art', false, freshEnemyArtKey)
    : def.emoji;
  const enemyDrawing = resolveArt({ kind: 'enemy', id: unit.defId }, 'shipped');
  const portrait = enemyDrawing.source === 'svg'
    ? codeArtSlotHtml(enemyDrawing.recipe, portraitFallback, { className: 'enemy-miniature-art', pose: dead && !holdPortrait ? 'defeated' : opts.damaged ? 'hurt' : 'idle' })
    : portraitFallback;
  // Small corner badges stay visible on phones, where the 下回合 pill is hidden.
  const leftBadges = [
    strengthInfo
      ? `<span class="enemy-cue-badge enemy-strength-badge" title="${strengthInfo.title}">${strengthInfo.label}</span>`
      : '',
    newArrival
      ? '<span class="enemy-cue-badge enemy-new-badge" title="新來的：剛被叫來的朋友">新來的</span>'
      : '',
  ].join('');
  const rightBadges = braceSoon
    ? `<span class="enemy-cue-badge enemy-brace-badge" title="${intentCueTitle(['brace'])}">🛡️✨</span>`
    : '';
  const portraitBadges =
    leftBadges || rightBadges
      ? `<span class="enemy-cue-badges" aria-hidden="true"><span class="enemy-cue-col">${leftBadges}</span><span class="enemy-cue-col">${rightBadges}</span></span>`
      : '';
  const summonChip = nowCues.includes('summon')
    ? optionalCodeArt('chip.summon', '', { className: 'code-art-chip' })
    : '';
  slot.innerHTML = `
    <div class="enemy-intent-stack">
      ${
        dead
          ? ''
          : `<div class="intent intent-now intent-pulse intent-${intent.kind}${urgent ? ' intent-urgent' : ''}${nowCues.length ? ` intent-cue intent-cue-${nowCues[0]}` : ''}" title="本回合：${intentTitle}${nowStrengthMark ? `（含力量 +${strength}）` : ''}${nowCues.length ? ` · ${intentCueTitle(nowCues)}` : ''}${urgent ? ' · 建議擋' : ''}">
        <span class="intent-badge adult-text">${urgent ? '⚠ 本回合' : '本回合'}</span>
        ${intentArtHtml(intent.kind, intentTotalLabel(intent, weak))}${summonChip}
        ${multiHint ? `<span class="intent-multi-hint adult-text">${multiHint}</span>` : ''}
        ${intentChipsHtml(nowCues, nowStrengthMark)}
      </div>
      <div class="intent intent-next intent-${nextIntent.kind}${nextUrgent ? ' intent-urgent-soft' : ''}${nextCues.length ? ` intent-cue intent-cue-${nextCues[0]}` : ''}" title="${intentNextHint(nextIntent, nextWeak)}${nextStrengthMark ? `（含力量 +${nextStrength}）` : ''}${nextCues.length ? ` · ${intentCueTitle(nextCues)}` : ''}">
        <span class="intent-badge adult-text">下回合</span>
        ${intentArtHtml(nextIntent.kind, intentTotalLabel(nextIntent, nextWeak), true)}
        ${intentChipsHtml(nextCues, nextStrengthMark)}
      </div>`
      }
    </div>
    <div class="enemy-emoji${opts.damaged && !dead ? ' enemy-flinch enemy-impact' : ''}${opts.castOk && !opts.damaged && !dead ? ' enemy-cast-ok' : ''}${poofNow && !debutPoof ? ' enemy-poof' : ''}${debutPoof ? ' enemy-defeat-burst' : ''}" data-enemy>${
      debutPoof
        ? `<span class="enemy-portrait enemy-poof">${portrait}</span><span class="enemy-defeat-cloud" aria-hidden="true">💨</span>`
        : poofNow
          ? '💨'
          : `${portrait}${portraitBadges}`
    }</div>
    <div class="adult-text enemy-name-adult">${def.name}${def.isElite ? ' · 菁英' : ''}${def.isBoss ? ' · BOSS' : ''}</div>
    ${
      !dead && unit.vulnerableTurns > 0
        ? `<button type="button" class="enemy-status vulnerable-status" data-enemy-status="${unit.id}" aria-expanded="${session.enemyStatusHelpId === unit.id}" title="易傷：攻擊傷害變成 1.5 倍">🎯 易傷 ${unit.vulnerableTurns}</button>
          ${session.enemyStatusHelpId === unit.id ? '<div class="enemy-status-help" role="status">攻擊傷害 ×1.5，無條件捨去小數。怪物行動後少 1 回合。</div>' : ''}`
        : ''
    }
    ${
      !dead && unit.weakTurns > 0
        ? `<span class="enemy-status weak-status" title="虛弱：這隻怪物打人變小力了">😵 虛弱 ${unit.weakTurns}</span>`
        : ''
    }
    <div class="enemy-bars">
      <div class="bar" data-enemy-bar data-enemy-bar-id="${unit.id}"><span style="width:${dead ? 0 : hpPct}%"></span></div>
      <div class="bar shield-bar enemy-shield-bar${!unit.block || dead ? ' shield-bar-empty' : ''}" data-enemy-shield="${unit.id}">
        <span style="width:${dead || !unit.block ? 0 : shieldPct}%"></span>
      </div>
    </div>
    <div class="kid-hp-num">${dead && !holdPortrait ? '—' : `❤️ ${unit.hp}${unit.block > 0 ? ` · 🛡️${unit.block}` : ''}`}</div>
  `;

  if (!dead) {
    const status = slot.querySelector<HTMLButtonElement>('[data-enemy-status]');
    status?.addEventListener('click', (event) => {
      event.stopPropagation();
      sfx.click();
      session.enemyStatusHelpId = session.enemyStatusHelpId === unit.id ? null : unit.id;
      render();
    });
    const pick = (): void => {
      if (session.combatFxPlaying || session.outcomeAnimPlaying) return;
      if (run().tutorial) return;
      if (drinkAimedPotion(unit.id)) return;
      sfx.click();
      selectCombatEnemy(run(), unit.id);
      render();
    };
    slot.addEventListener('click', pick);
    slot.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
  }

  return slot;
}

export function renderCombat(): HTMLElement {
  // Scrub any orphaned drag ghosts from a previous frame
  cleanupDragUi();

  const c = run().combat!;
  const living = livingEnemies(c);
  const incoming = living.reduce(
    (sum, unit) => sum + intentTotalDamage(intentForUnit(unit, c), unit.weakTurns > 0),
    0,
  );
  const el = document.createElement('div');
  el.className = `screen combat-screen${run().tutorial ? ' tutorial-active' : ''}`;

  const enemyDamaged =
    !!run().floatText?.startsWith('-') &&
    !run().flash?.includes('💨') &&
    run().screen === 'combat';
  const heroDamaged = !!run().flash?.includes('💥');
  const blockGained = !!run().floatText?.startsWith('+');
  const castOkFlash = !!run().flash?.includes('✨') && !enemyDamaged;

  const stage = document.createElement('div');
  stage.className = 'combat-stage';
  stage.setAttribute('data-combat-stage', '');

  const tutorial = run().tutorial;
  if (tutorial) {
    const guide = document.createElement('aside');
    guide.className = `tutorial-guide tutorial-step-${tutorial.step}`;
    guide.setAttribute('role', 'status');
    const copy = {
      shield: ['1 / 3　先看怪物', '牠要攻擊了！點發亮的 🛡️ 盾牌。'],
      endTurn: [
        '2 / 3　試試護盾',
        '還有能量可以出牌。準備好就按 ✋，看護盾擋住攻擊。',
      ],
      attack: ['3 / 3　換你攻擊', '點亮起來的 ⚔️ 牌。只有一隻怪物，會自動瞄準。'],
      free: ['你學會了！', '現在換你，讓練習史萊姆暈頭轉向吧！'],
    }[tutorial.step];
    guide.innerHTML = `<strong>${copy[0]}</strong><span>${copy[1]}</span>`;
    if (tutorial.wrongAttempts > 0 && tutorial.step !== 'free') {
      guide.innerHTML += '<small>沒關係，照著亮圈再試一次！</small>';
    }
    stage.appendChild(guide);
  }

  const actName = ACT_PLACE_NAMES[run().actIndex] ?? ACT_PLACE_NAMES[0];
  const hud = document.createElement('div');
  hud.className = 'combat-hud-strip';
  hud.innerHTML = `
    <div class="combat-hud-location">
      <span aria-hidden="true">${run().actIndex === 0 ? '🌿' : run().actIndex === 1 ? '📚' : '🔭'}</span>
      <strong>${actName} · 第 ${c.turn} 回合</strong>
    </div>
    <div class="combat-hud-relics"></div>
    <div class="combat-hud-resources">
      ${incoming > 0 ? `<span class="combat-hud-counter combat-hud-incoming" aria-label="本回合敵人預計造成 ${incoming} 點傷害">⚔️ <strong>${incoming}</strong></span>` : ''}
      <span class="combat-hud-counter" aria-label="生命 ${c.heroHp} / ${c.heroMaxHp}">❤️ <strong>${c.heroHp}/${c.heroMaxHp}</strong></span>
      <span class="combat-hud-counter" aria-label="金幣 ${run().gold}">🪙 <strong>${run().gold}</strong></span>
    </div>
  `;
  hud.querySelector('.combat-hud-relics')!.append(renderRelicBadges(getOwnedRelics(run())));
  const potionBelt = renderPotionBelt();
  potionBelt.classList.add('combat-potion-belt');
  hud.appendChild(potionBelt);
  stage.appendChild(hud);

  const battlefield = document.createElement('div');
  battlefield.className = 'combat-battlefield';
  battlefield.setAttribute('aria-label', '戰鬥場地');

  // —— Enemy row (1–5) ——
  const enemyRow = document.createElement('div');
  enemyRow.className = 'enemy-row combat-top';
  enemyRow.dataset.drop = 'all';
  enemyRow.dataset.count = String(c.enemies.length);
  if (run().flash?.includes('💨')) enemyRow.classList.add('shake');
  if (castOkFlash) enemyRow.classList.add('pulse-ok');

  for (const unit of c.enemies) {
    const isPrimary =
      unit.id === c.selectedEnemyId ||
      (living.length > 0 && unit.id === living[0]!.id);
    enemyRow.appendChild(
      renderEnemySlot(unit, c, {
        damaged: enemyDamaged && (isPrimary || c.enemies.length === 1),
        castOk: castOkFlash,
      }),
    );
  }

  if (enemyDamaged && run().floatText && c.enemies.length === 1) {
    const flo = document.createElement('div');
    flo.className = 'float-num enemy-float';
    flo.textContent = run().floatText;
    enemyRow.appendChild(flo);
    clearFloatSoon();
  }

  const makePileBtn = (
    kind: 'draw' | 'discard',
    emoji: string,
    label: string,
    count: number,
  ): HTMLButtonElement => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'combat-pile combat-pile-btn';
    btn.dataset.pile = kind;
    btn.setAttribute('aria-label', `${label} ${count} 張，點開查看`);
    btn.innerHTML = `
      <div class="combat-pile-stack" aria-hidden="true">${emoji}</div>
      <div class="combat-pile-count">${count}</div>
      <div class="adult-text combat-pile-label">${label}</div>
    `;
    btn.disabled = session.combatFxPlaying || !!tutorial;
    btn.addEventListener('click', () => {
      if (session.combatFxPlaying || session.outcomeAnimPlaying) return;
      sfx.click();
      session.pileViewer = session.pileViewer === kind ? null : kind;
      render();
    });
    return btn;
  };

  // —— Large hero drop zone (shield / self skills) ——
  const heroZone = document.createElement('div');
  heroZone.className =
    'hero-drop-zone combat-mid' +
    (blockGained ? ' block-pulse-zone' : '') +
    (heroDamaged ? ' hero-zone-hit' : '');
  heroZone.dataset.drop = 'self';
  heroZone.setAttribute('aria-label', '自己：拖盾牌或技能到這裡');

  const heroLow = c.heroHp <= 5;
  const heroPct = Math.max(0, (c.heroHp / c.heroMaxHp) * 100);
  // Shield bar: full at ~half max HP for readable fill
  const shieldRef = Math.max(8, Math.floor(c.heroMaxHp / 2));
  const shieldPct = Math.min(100, (c.block / shieldRef) * 100);

  const heroBarCls =
    'bar hero' + (heroDamaged ? ' shake' : '') + (blockGained ? ' hero-block-glow' : '');
  const shieldBarCls =
    'bar shield-bar hero-shield-bar' +
    (c.block <= 0 ? ' shield-bar-empty' : '') +
    (blockGained ? ' shield-bar-pulse' : '');

  const characterId = run().characterId;
  const heroHasArt = characterId === 'echoMage' || characterId === 'abacusFist';
  const heroArtKey = heroBaseArtKey(c.heroHp, c.heroMaxHp, characterId);
  preloadArt([
    ...(heroHasArt ? heroCombatArtKeys(characterId) : []),
    ...c.enemies.flatMap((unit) => enemyStageArtKeys(unit.defId)),
  ]);
  preloadCardArt([...c.hand, ...c.drawPile, ...c.discardPile].map((card) => card.defId));
  const heroFallback = heroHasArt
    ? artImageHtml(heroArtKey, 'combat-hero-art', true, heroBaseArtKey(c.heroMaxHp, c.heroMaxHp, characterId))
    : '🧒';
  const heroDrawing = resolveArt({ kind: 'hero', id: characterId ?? '' }, 'shipped');
  const heroPortrait = heroDrawing.source === 'svg'
    ? codeArtSlotHtml(heroDrawing.recipe, heroFallback, { className: 'combat-hero-art', pose: heroRestingCodePose(c.heroHp, c.heroMaxHp) })
    : heroFallback;
  heroZone.innerHTML = `
    <div class="hero-actor" aria-hidden="true">${heroPortrait}</div>
    <div class="hero-vitals">
      <div class="hero-bars">
        <div class="${heroBarCls}" data-hero-bar><span style="width:${heroPct}%"></span></div>
        <div class="${shieldBarCls}" data-hero-shield-bar><span style="width:${c.block <= 0 ? 0 : shieldPct}%"></span></div>
      </div>
      <div class="kid-hp-num hero-kid-hp${heroLow ? ' danger-hp' : ''}${heroDamaged ? ' hero-hit' : ''}" data-hero-hp>
        <span>❤️ ${c.heroHp}/${c.heroMaxHp}</span>
        <span class="hero-inline-shield${blockGained ? ' block-pulse' : ''}${c.block <= 0 ? ' shield-empty' : ''}" data-hero-block>🛡️ <span data-block-val>${c.block}</span></span>
      </div>
      <div class="hero-combat-powers">
        ${c.firstAttackBonusDamage > 0 ? `<span class="combat-power relic-ready${c.firstAttackBonusReady ? '' : ' status-used'}" title="初心音叉：每回合第一次攻擊 +${c.firstAttackBonusDamage}">🎵 首擊 +${c.firstAttackBonusDamage}${c.firstAttackBonusReady ? '' : ' ✓'}</span>` : ''}
        ${c.training > 0 ? `<span class="combat-power" title="每張基本招每一下多打 ${c.training}">🥋 基本招 +${c.training}</span>` : ''}
        ${c.rules?.beadsEnabled ? `<span class="combat-power" title="星星">⭐ 星星 ${c.beads}</span>` : ''}
        ${c.rules?.beadsEnabled ? `<span class="combat-power" title="星座">🌟 星座 ${c.tens}</span>` : ''}
        ${c.rules?.beadsEnabled ? `<span class="combat-power" title="第幾招">🏅 第 ${c.castsThisTurn} 招</span>` : ''}
        ${c.jin > 0 ? `<span class="combat-power" title="勁">💪 勁 ${c.jin}</span>` : ''}
        ${c.tempoCount > 0 ? `<span class="combat-power" title="轉拍">🥁 轉拍 ${c.tempoCount}</span>` : ''}
        ${c.activePowerIds.length > 0 ? `<span class="combat-power" title="能力">${activePowerLabels(c.activePowerIds)}</span>` : ''}
      </div>
    </div>
  `;
  const heroArt = heroZone.querySelector<HTMLElement>('.combat-hero-art');
  if (heroArt) {
    if (heroDrawing.source === 'svg') heroArt.dataset.heroBasePose = heroRestingCodePose(c.heroHp, c.heroMaxHp);
    heroArt.dataset.heroArt = '';
    heroArt.dataset.characterId = characterId ?? '';
    heroArt.dataset.baseKey = heroArtKey;
    heroArt.dataset.heroBase = c.heroHp > 0 ? 'stage' : 'faint';
    heroArt.dataset.baseSrc = heroArt.querySelector('img')?.getAttribute('src') ?? '';
  }

  battlefield.append(heroZone, enemyRow);
  stage.appendChild(battlefield);

  if (blockGained && run().floatText) {
    const flo = document.createElement('div');
    flo.className = 'float-num block-float';
    flo.textContent = run().floatText;
    heroZone.appendChild(flo);
    clearFloatSoon();
  }

  // Compact combat log (single line under hero)
  const log = document.createElement('div');
  log.className = 'log adult-text combat-log';
  log.textContent = c.log.slice(-1)[0] ?? '';
  stage.appendChild(log);

  // Adult co-play guidance is opt-in in Options and never baked into the stage art.
  // In-fight spelling brings its own coach inside the dock.
  if (run().screen !== 'castCheck') appendCoach(stage);

  // —— Bottom command deck: DOM piles + scrollable hand + compact End Turn ——
  const bottom = document.createElement('div');
  bottom.className = 'combat-bottom-row';

  const leftRail = document.createElement('div');
  leftRail.className = 'combat-command-rail combat-command-rail-left';
  leftRail.appendChild(makePileBtn('draw', '📚', '抽牌', c.drawPile.length));

  const actionEnergy = document.createElement('div');
  actionEnergy.className = 'combat-action-energy';
  actionEnergy.setAttribute('aria-label', `能量 ${c.energy} / ${c.maxEnergy}`);
  actionEnergy.innerHTML = `<span aria-hidden="true">⚡</span><strong>${c.energy}/${c.maxEnergy}</strong>`;
  leftRail.appendChild(actionEnergy);
  bottom.appendChild(leftRail);

  const hand = document.createElement('div');
  hand.className = 'hand';
  hand.setAttribute('data-hand', '');
  hand.dataset.count = String(c.hand.length);
  const livingIds = living.map((e) => e.id);

  for (const card of c.hand) {
    const def = resolveCard(card.defId, card.upgradeLevel);
    const btn = document.createElement('button');
    btn.className = `card ${def.type}`;
    // Energy/phase only — bind drag even during FX so post-FX enable works;
    // playCardFromUi still gates on combatFxPlaying.
    const energyPlayable = canPlay(c, card.uid);
    const tutorialPlayable = canTutorialPlayCard(run(), card.uid);
    const locked =
      run().screen === 'castCheck' ||
      session.combatFxPlaying ||
      session.outcomeAnimPlaying;
    if (!energyPlayable || !tutorialPlayable) btn.classList.add('unplayable');
    if (
      tutorial &&
      tutorialPlayable &&
      ((tutorial.step === 'shield' && def.id === 'mo') ||
        (tutorial.step === 'attack' && def.id === 'bo'))
    ) {
      btn.classList.add('tutorial-focus');
    }
    btn.innerHTML = cardFaceHtml(def, effectiveCost(c, card, def));
    btn.disabled = !energyPlayable || !tutorialPlayable || locked;
    btn.dataset.uid = card.uid;
    btn.setAttribute('aria-label', cardAriaLabel(def));
    const scrollableHand = isPhoneLayout();
    btn.style.touchAction = scrollableHand ? 'pan-x' : 'none';

    const defaultTargets = (): string[] => {
      const t = cardTargetType(def);
      if (t === 'allEnemies') return livingIds;
      if (t === 'singleEnemy') {
        if (c.selectedEnemyId && livingIds.includes(c.selectedEnemyId)) {
          return [c.selectedEnemyId];
        }
        return livingIds[0] ? [livingIds[0]] : [];
      }
      return [];
    };

    bindCardDrag({
      cardEl: btn,
      def,
      enabled: energyPlayable && tutorialPlayable,
      allowHorizontalScroll: scrollableHand,
      getTargets: () => collectDropTargets(stage, def, livingIds),
      onPlay: (targetIds) => playCardFromUi(card.uid, targetIds),
      onTap: () => playCardFromUi(card.uid, defaultTargets()),
    });

    hand.appendChild(btn);
  }
  bottom.appendChild(hand);

  const actionBar = document.createElement('div');
  actionBar.className = 'combat-action-bar combat-command-rail combat-command-rail-right';
  actionBar.appendChild(makePileBtn('discard', '🗑️', '棄牌', c.discardPile.length));

  const end = document.createElement('button');
  end.className = 'btn-secondary btn-kid-main end-turn-btn';
  end.classList.add(c.energy === 0 ? 'end-turn-ready' : 'end-turn-waiting');
  end.innerHTML = `<span class="btn-emoji">✋</span><span class="end-turn-label">結束回合</span>`;
  end.setAttribute('aria-label', '結束回合（過牌）');
  end.title = '結束回合';
  const tutorialEndAllowed = canTutorialEndTurn(run());
  end.disabled =
    run().screen === 'castCheck' ||
    session.combatFxPlaying ||
    c.status !== 'playing' ||
    !tutorialEndAllowed;
  if (tutorial && tutorialEndAllowed) end.classList.add('tutorial-focus');
  end.addEventListener('click', () => {
    if (session.outcomeAnimPlaying || session.combatFxPlaying) return;
    cleanupDragUi();
    sfx.click();
    const live = run().combat;
    if (!live || live.status !== 'playing') return;
    voiceButton('u.endturn');
    const voiceBefore = combatVoiceSnapshot(live);
    playerEndTurn(run());
    voiceEnemyTurnResolved(run(), voiceBefore);
    if (endTurnShouldPlayOutro(run().screen)) {
      void presentBattleEnding();
      return;
    }
    render();
  });
  actionBar.appendChild(end);
  bottom.appendChild(actionBar);
  stage.appendChild(bottom);

  if (session.pileViewer === 'draw') {
    stage.appendChild(renderPileViewer('draw', c.drawPile));
  } else if (session.pileViewer === 'discard') {
    stage.appendChild(renderPileViewer('discard', c.discardPile));
  }

  el.appendChild(stage);

  return el;
}
