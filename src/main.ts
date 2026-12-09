import { getSaveStatus, saveRunCheckpoint } from './game/save';
import './styles/main.css';
import './styles/toy-board.css';
import './styles/browser.css';
import { sfx } from './game/audio';
import { coachBodyForEnemies } from './data/enemies';
import { coachForScreen, getCompletedRunCount, isEarlyLearningRuns } from './game/coach';
import type { CastMode } from './game/castCheck';
import {
  createNewRun,
  ensureEventCast,
  getActiveCharacter,
  getActiveNode,
  getAvailableMapNodes,
  type RunState,
} from './game/state';
import { getEvent } from './data/events';
import { getMathCastingPreferences } from './game/profiles';
import { closePotionInspectIfScreenChanged } from './ui/potionBelt';
import { closeRelicInspectIfScreenChanged } from './ui/relicBadges';
import { playPendingCombatFx, presentBattleEnding, renderCombat } from './ui/combatView';
import { renderCastCheck, renderPractice, submitSpell, syncSpeechFallbackNote } from './ui/castView';
import { renderActClear, renderMap } from './ui/mapView';
import { renderEvent } from './ui/eventView';
import { playOutcomeOverlay } from './ui/outcome';
import { openOptions } from './ui/options';
import { cancelSpeech } from './game/speech';
import { applyGameSettingsToDocument, loadGameSettings } from './game/settings';
import { bindUi, session } from './ui/runtime';
import { parseArtFlag, setShippedArtPolicy } from './ui/artLookup';
import { hydrateCodeArt } from './ui/codeArtHost';
import { openDeckViewer } from './ui/deckViewer';
import { teachingTimers } from './ui/pauseTimers';
import { voiceAfterRender, voiceCueAgain, voiceOutcome } from './ui/voiceDirector';
import { openPhoneMenu } from './ui/phoneMenu';
import { isPhoneLayout } from './ui/responsive';
import {
  applyVisualTheme,
  actAmbienceElement,
  hydrateArtImages,
  towerProgressElement,
} from './ui/artView';
import {
  renderEnd,
  renderCharacterPick,
  renderRemoveCard,
  renderRest,
  renderSmith,
  renderReward,
  renderShop,
  renderShopRemove,
  renderTitle,
} from './ui/screens';

const appEl = document.querySelector<HTMLDivElement>('#app')!;
const runState: RunState = createNewRun();

function showFlash(msg: string): void {
  runState.flash = msg;
  window.clearTimeout(session.flashTimer);
  session.flashTimer = window.setTimeout(() => {
    runState.flash = null;
    const existing = appEl.querySelector('.flash');
    if (existing) existing.remove();
  }, 900);
  const old = appEl.querySelector('.flash');
  if (old) old.remove();
  const f = document.createElement('div');
  f.className = 'flash';
  f.setAttribute('role', 'status');
  f.textContent = msg;
  appEl.appendChild(f);
}

function clearFloatSoon(): void {
  window.clearTimeout(session.floatTimer);
  session.floatTimer = window.setTimeout(() => {
    runState.floatText = null;
    // Never remount combat mid-FX — destroys pile/hand anchors (fly cards → top-left)
    // and leaves hand buttons without drag listeners.
    if (runState.screen !== 'combat') return;
    if (session.combatFxPlaying) {
      appEl.querySelectorAll('.float-num').forEach((n) => n.remove());
      return;
    }
    render();
  }, 700);
}

function globalControls(): HTMLElement {
  const controls = document.createElement('div');
  controls.className = 'global-controls';

  const menu = document.createElement('button');
  menu.type = 'button';
  menu.className = 'global-control-btn pause-global-control';
  menu.textContent = getSaveStatus() === 'unavailable' ? '⚠️' : '☰';
  menu.setAttribute('aria-label', '開啟暫停選單');
  if (getSaveStatus() === 'unavailable') menu.title = '進度無法儲存';
  menu.addEventListener('click', (event) => {
    event.stopPropagation();
    sfx.click();
    const noDeckScreens: RunState['screen'][] = [
      'title',
      'relicPick',
      'castCheck',
      'practice',
      'eventCast',
      'defeat',
      'victory',
    ];
    openPhoneMenu({
      screen: runState.screen,
      canViewDeck:
        runState.deck.length > 0 &&
        !noDeckScreens.includes(runState.screen),
      onPause: () => {
        session.phoneMenuOpen = true;
        teachingTimers.pause('menu');
        cancelSpeech();
      },
      onResume: () => {
        session.phoneMenuOpen = false;
        teachingTimers.resume('menu');
        if (
          !teachingTimers.isPaused() && !document.hidden &&
          (runState.screen === 'castCheck' || runState.screen === 'practice') &&
          runState.cast
        ) {
          voiceCueAgain(runState.cast.prompt);
        }
      },
      onOpenOptions: (onClose) =>
        openOptions({
          allowProfileSwitch: runState.screen === 'title',
          onClose,
        }),
      onOpenDeck: openDeckViewer,
    });
  });
  controls.appendChild(menu);
  return controls;
}

function appendCoach(parent: HTMLElement, castMode?: CastMode): void {
  const screen = session.battleOutro ? 'combat' : runState.screen;
  if (screen === 'combat' && !loadGameSettings().combatTipsEnabled) return;
  const node = getActiveNode(runState) ?? getAvailableMapNodes(runState)[0] ?? undefined;
  const eventId = runState.eventTrack.active?.eventId;
  const event = eventId ? getEvent(eventId) : null;
  const livingTeachers = runState.combat?.enemies
    .filter((enemy) => enemy.alive && enemy.hp > 0)
    .map((enemy) => enemy.defId) ?? [];
  const tip = coachForScreen(screen, {
    node,
    castMode,
    act: runState.actIndex + 1,
    eventTitle: event?.title,
    eventBody: event?.rationale,
    combatTip: screen === 'combat' ? coachBodyForEnemies(livingTeachers) : null,
    rewardSource: runState.rewardSource,
    castingGateId: runState.cast?.prompt.gateId ?? getActiveCharacter(runState)?.castingGateId,
    mathRetryUsed: runState.combat?.mathRetryUsed,
    mathRetryOpen: runState.cast?.prompt.retry === true,
    scaffoldedRetry: getMathCastingPreferences().scaffoldedRetry,
  });
  if (!tip.body) return;

  const early = isEarlyLearningRuns();
  const isCombat = screen === 'combat';
  // Screen entry decides the initial state. Once rendered, the player's toggle
  // must stay authoritative; otherwise early-run tips can never be collapsed.
  if (isPhoneLayout() && session.coachPhoneScreen !== screen) {
    // Combat has its own always-visible scripted guide. The cast screen does
    // not, so keep its tutorial co-play explanation open automatically.
    session.coachCollapsed = !(
      runState.tutorial && screen === 'castCheck'
    );
    session.coachPhoneScreen = screen;
  }
  const collapsed = session.coachCollapsed;

  const box = document.createElement('aside');
  box.className =
    'adult-coach' +
    (collapsed ? ' collapsed' : '') +
    (isCombat ? ' adult-coach-float' : '');
  box.setAttribute('aria-label', '家長提示');

  const head = document.createElement('button');
  head.type = 'button';
  head.className = 'adult-coach-head';
  box.appendChild(head);

  const syncCoach = () => {
    const nextCollapsed = session.coachCollapsed;
    box.classList.toggle('collapsed', nextCollapsed);
    head.innerHTML = `<span>👨‍👩‍👧 ${isCombat && nextCollapsed ? '提示' : tip.title}</span><span class="adult-coach-toggle">${nextCollapsed ? '＋' : '－'}</span>`;
    head.setAttribute('aria-expanded', String(!nextCollapsed));
    head.setAttribute('aria-label', nextCollapsed ? '展開家長提示' : '收合家長提示');
    box.querySelector('.adult-coach-early')?.remove();
    box.querySelector('.adult-coach-body')?.remove();
    if (nextCollapsed) return;

    if (early) {
      const n = getCompletedRunCount();
      const banner = document.createElement('div');
      banner.className = 'adult-coach-early';
      banner.textContent = `前幾次一起玩（已完成 ${n}/3 趟）— 請大人念這段給孩子聽`;
      box.appendChild(banner);
    }
    const body = document.createElement('p');
    body.className = 'adult-coach-body';
    body.textContent = tip.body;
    box.appendChild(body);
  };
  head.addEventListener('click', () => {
    session.coachCollapsed = !session.coachCollapsed;
    // This control changes only its own disclosure content. Updating it in
    // place avoids remounting combat while initial draw animations are active.
    syncCoach();
  });
  syncCoach();

  parent.appendChild(box);
}

function castingOnBoard(): boolean {
  return runState.screen === 'castCheck' && !!runState.combat;
}

/** Symbol taps rebuild only the spelling dock, so the hero does not flash. */
function patchCombatCastDock(): boolean {
  if (!castingOnBoard()) return false;
  const stage = appEl.querySelector('.combat-casting > .combat-stage');
  const previous = stage?.querySelector(':scope > .cast-screen');
  if (!stage || !previous) return false;
  previous.replaceWith(renderCastCheck());
  return true;
}

function render(): void {
  if (patchCombatCastDock()) return;

  const battleOutro =
    session.battleOutro &&
    !!runState.combat &&
    (runState.screen === 'reward' ||
      runState.screen === 'victory' ||
      runState.screen === 'defeat');
  const showBoard = battleOutro || castingOnBoard();
  document.documentElement.dataset.screen = showBoard ? 'combat' : runState.screen;
  // Pile inspect only valid on combat screen
  if (runState.screen !== 'combat') {
    session.pileViewer = null;
    session.potionAimSlot = null;
  }

  appEl.innerHTML = '';
  closeRelicInspectIfScreenChanged(document.documentElement.dataset.screen);
  closePotionInspectIfScreenChanged(document.documentElement.dataset.screen);
  const visualTheme = applyVisualTheme(
    appEl,
    showBoard ? 'combat' : runState.screen,
    runState,
  );
  appEl.appendChild(globalControls());
  appEl.appendChild(towerProgressElement(runState.screen, runState.actIndex));
  const ambience = actAmbienceElement(visualTheme);
  if (ambience) appEl.appendChild(ambience);

  if (runState.flash) {
    const f = document.createElement('div');
    f.className = 'flash';
    f.textContent = runState.flash;
    appEl.appendChild(f);
  }

  const shownScreen = battleOutro ? 'combat' : runState.screen;
  switch (shownScreen) {
    case 'title':
      appEl.appendChild(renderTitle());
      break;
    case 'relicPick':
      appEl.appendChild(renderCharacterPick());
      break;
    case 'map':
      appEl.appendChild(renderMap());
      break;
    case 'actClear':
      appEl.appendChild(renderActClear());
      break;
    case 'rest':
      appEl.appendChild(renderRest());
      break;
    case 'smith':
      appEl.appendChild(renderSmith());
      break;
    case 'removeCard':
      appEl.appendChild(renderRemoveCard());
      break;
    case 'shop':
      appEl.appendChild(renderShop());
      break;
    case 'shopRemove':
      appEl.appendChild(renderShopRemove());
      break;
    case 'combat':
      appEl.appendChild(renderCombat());
      void playPendingCombatFx();
      break;
    case 'castCheck':
      if (runState.combat) {
        const board = renderCombat();
        board.classList.add('combat-casting');
        board.querySelector('.combat-stage')?.appendChild(renderCastCheck());
        appEl.appendChild(board);
      } else {
        appEl.appendChild(renderCastCheck());
      }
      break;
    case 'practice':
      appEl.appendChild(renderPractice());
      break;
    case 'reward':
      appEl.appendChild(renderReward());
      break;
    case 'event':
      appEl.appendChild(renderEvent());
      break;
    case 'eventCast':
      ensureEventCast(runState);
      appEl.appendChild(renderCastCheck());
      break;
    case 'defeat':
      appEl.appendChild(renderEnd(false));
      break;
    case 'victory':
      appEl.appendChild(renderEnd(true));
      break;
  }
  hydrateArtImages(appEl);
  hydrateCodeArt(appEl);
  voiceAfterRender(runState, shownScreen);
}

bindUi({
  app: appEl,
  run: runState,
  render,
  showFlash,
  appendCoach,
  clearFloatSoon,
  playOutcomeOverlay: (kind, opts, onDone) => {
    // 點燈人's poof / faint line rides on the overlay (one overlay at a time).
    if (!session.outcomeAnimPlaying) voiceOutcome(runState, kind, opts);
    playOutcomeOverlay(kind, opts, onDone);
  },
  submitSpell,
  playBattleEnding: presentBattleEnding,
});

applyGameSettingsToDocument();
window.addEventListener('zhuyin-settings-change', () => {
  applyGameSettingsToDocument();
});
window.addEventListener('zhuyin-profile-change', () => {
  // Profile switching is title-only, so replacing this idle title state cannot
  // interrupt a fight, drag, cast, or animation.
  if (runState.screen === 'title') render();
});

// `?art=code`: draw with the slice's code-drawn art where it has a drawing. The art host
// loads lazily, so the default game never fetches it. If it fails to load, the webp
// and emoji fallbacks in every slot show instead.
if (parseArtFlag(location.search) === 'code') {
  setShippedArtPolicy('code');
  import('./ui/codeArt')
    .then(({ installCodeArt }) => installCodeArt())
    .catch(() => undefined)
    .then(render);
} else {
  render();
}

// Vite folds this condition at build time, so ordinary public builds do not
// emit the debug-panel chunk at all. Debug-capable builds still start hidden.
if (import.meta.env.DEV || import.meta.env.VITE_ENABLE_DEBUG_TOOLS === 'true') {
  type VisualReviewWindow = Window & {
    __zhuyinVisualReview?: (
      screen: RunState['screen'],
      options?: {
        actIndex?: number;
        enemyCount?: number;
        enemyDefIds?: string[];
        handCount?: number;
        heroHp?: number;
        enemyHp?: number[];
        nodeKind?: import('./data/map').NodeKind;
        row?: number;
        eventId?: string;
        /** Write the run checkpoint, as if the kid stopped here. */
        save?: boolean;
      },
    ) => Promise<void>;
  };
  (window as VisualReviewWindow).__zhuyinVisualReview = async (
    screen,
    options,
  ) => {
    const { debugPrepareVisualReview } = await import('./debug/debugActions');
    debugPrepareVisualReview(runState, screen, options);
    if (options?.save) saveRunCheckpoint(runState);
    render();
  };

  const syncDebugLayer = async (): Promise<void> => {
    const { isDebugEnabled } = await import('./debug/debugFlags');
    const { mountDebugLayer, unmountDebugLayer } = await import('./debug/debugPanel');
    if (isDebugEnabled()) {
      mountDebugLayer({
        getRun: () => runState,
        render,
      });
    } else {
      unmountDebugLayer();
    }
  };
  void syncDebugLayer();
  window.addEventListener('zhuyin-debug-change', () => {
    void syncDebugLayer();
  });

  // Same dev/QA fold as the panel. The child-error model is not in production.
  void import('./debug/childModelBridge').then(({ installChildModelBridge }) => {
    installChildModelBridge(() => runState);
  });
}

// Pause reasons compose: a hidden page and an open menu must both release.
function pauseHiddenPage(): void {
  teachingTimers.pause('hidden');
  cancelSpeech();
  saveRunCheckpoint(runState);
}
function syncPageVisibility(): void {
  if (document.hidden) pauseHiddenPage();
  else teachingTimers.resume('hidden');
}
document.addEventListener('visibilitychange', syncPageVisibility);
window.addEventListener('pagehide', pauseHiddenPage);
window.addEventListener('pageshow', syncPageVisibility);
syncPageVisibility();
window.addEventListener('zhuyin-save-status', () => {
  const failed = getSaveStatus() === 'unavailable';
  const menu = appEl.querySelector<HTMLButtonElement>('.pause-global-control');
  if (menu) {
    menu.textContent = failed ? '⚠️' : '☰';
    menu.title = failed ? '進度無法儲存' : '';
  }
  if (failed) showFlash('⚠️ 進度無法儲存，請打開選單查看');
});
window.addEventListener('zhuyin-speech-fallback', (event) => {
  const text = (event as CustomEvent<{ text: string }>).detail.text;
  if (runState.cast?.prompt.cue.speechText !== text) return;
  // Remember it: 家長協助 replaces the dock and would otherwise drop the note.
  session.speechFallbackText = text;
  const pane = appEl.querySelector('.cast-cue-pane');
  if (!pane) return;
  syncSpeechFallbackNote(pane);
});
