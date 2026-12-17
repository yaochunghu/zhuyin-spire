import { ENEMIES } from '../data/enemies';
import { getEnemy, livingEnemies } from '../game/combat';
import { sfx } from '../game/audio';
import { cancelSpeech } from '../game/speech';
import { isCastAnswerCorrect } from '../game/castCheck';
import {
  LEARNING_REVEAL_CONTINUE_MS,
  LEARNING_REVEAL_TOTAL_MS,
} from '../game/settings';
import {
  answerCast,
  answerEventShrine,
  answerPractice,
  getPracticeLifetimeCorrect,
  leavePractice,
  nextPracticePrompt,
  useParentHint,
} from '../game/state';
import { castTokenKind } from './castTokenKind';
import { optionalCodeArt } from './codeArtMarkup';
import { playPendingCombatFx, presentBattleEnding } from './combatView';
import { heroPoseForCardType, queueHeroPose } from './heroPose';
import { teachingTimers } from './pauseTimers';
import {
  combatVoiceSnapshot,
  voiceAnswerShown,
  voiceButton,
  voiceCardResolved,
  voiceCastAnswered,
  voiceCastOpen,
  voiceReplayCue,
} from './voiceDirector';
import {
  appendCoach,
  playOutcomeOverlay,
  render,
  run,
  session,
  showFlash,
} from './runtime';

/** Adult note for a cue the device could not speak. Same words as the live event. */
export function syncSpeechFallbackNote(pane: ParentNode): void {
  const cast = run().cast;
  const speechText = cast?.prompt.cue.speechText;
  const show = !!cast && !!speechText && session.speechFallbackText === speechText;
  const warning = pane.querySelector<HTMLElement>(':scope > .speech-fallback-note');
  if (!show || !cast) {
    warning?.remove();
    return;
  }
  const note = warning ?? document.createElement('p');
  note.className = 'speech-fallback-note warn-banner adult-text';
  note.setAttribute('role', 'status');
  const still = cast.prompt.gateId === 'math' ? '仍需選出答案。' : '仍需拼出完整注音。';
  note.textContent = `語音暫時無法播放，請大人念：「${cast.prompt.cue.text}」。${still}`;
  if (!warning) pane.appendChild(note);
}

/** Practice keeps the same teaching reveal on a wrong answer as on a correct one. */
export function practiceRevealKind(correct: boolean): 'success' | 'correction' {
  return correct ? 'success' : 'correction';
}

export function playSpellReveal(
  info: { word: string; emoji: string; spell: string },
  onDone: () => void,
  kind: 'success' | 'correction' = 'success',
): void {
  const overlay = document.createElement('div');
  overlay.className = `spell-reveal-overlay spell-reveal-${kind}`;
  // Timed feedback is a live region, not a modal: the pause button stays reachable.
  overlay.setAttribute('role', 'region');
  overlay.setAttribute('aria-live', 'polite');
  overlay.setAttribute('aria-label', kind === 'success' ? '答對了' : '正確答案');
  // A fight is still on screen. Teach the spelling in the hand dock so the
  // hero and monsters stay visible.
  if (run().screen !== 'practice' && run().combat) {
    overlay.classList.add('spell-reveal-docked');
    document.querySelector('.combat-casting .cast-screen')?.classList.add('cast-answered');
  }
  const symbols = [...info.spell]
    .map(
      (symbol, index) =>
        `<span class="spell-reveal-symbol" style="--symbol-index:${index}">${symbol}</span>`,
    )
    .join('');
  overlay.innerHTML = `
    <div class="spell-reveal-card">
      <div class="spell-reveal-emoji">${info.emoji}</div>
      <div class="spell-reveal-word adult-read-aloud">${info.word}</div>
      <div class="spell-reveal-spell" aria-label="${info.spell}">${symbols}</div>
      <div class="spell-reveal-ok kid-prompt">${kind === 'success' ? '✨ 答對了！' : '💡 正確答案'}</div>
      <button type="button" class="btn-primary spell-reveal-continue">繼續 ▶</button>
    </div>
  `;
  document.body.appendChild(overlay);
  const continueButton = overlay.querySelector<HTMLButtonElement>('.spell-reveal-continue')!;
  let finished = false;
  let removeTimer = 0;
  let revealContinueTimer = 0;
  let autoTimer = 0;
  const finish = (): void => {
    if (finished) return;
    // The pause-aware group normally prevents this callback from running
    // while the phone menu is open. Keep the reveal defensive as well: a
    // callback already queued by the browser must never dismiss the learning
    // answer behind a modal.
    if (
      session.phoneMenuOpen ||
      document.getElementById('zhuyin-phone-menu-root')
    ) {
      autoTimer = teachingTimers.set(finish, 120);
      return;
    }
    finished = true;
    teachingTimers.clear(autoTimer);
    teachingTimers.clear(revealContinueTimer);
    overlay.classList.add('spell-reveal-out');
    removeTimer = teachingTimers.set(() => {
      overlay.remove();
      onDone();
    }, 180);
  };
  continueButton.addEventListener('click', () => {
    sfx.click();
    voiceButton('u.continue');
    finish();
  });
  revealContinueTimer = teachingTimers.set(() => {
    if (finished) return;
    overlay.classList.add('can-continue');
    // Focusing the button must not scroll the question and answer out of the card.
    continueButton.focus({ preventScroll: true });
  }, LEARNING_REVEAL_CONTINUE_MS);
  autoTimer = teachingTimers.set(finish, LEARNING_REVEAL_TOTAL_MS - 180);
  overlay.addEventListener('remove', () => teachingTimers.clear(removeTimer));
}

export function submitSpell(): void {
  const cast = run().cast;
  if (session.castLocked || !cast || session.outcomeAnimPlaying) return;
  session.castLocked = true;
  teachingTimers.clear(session.autoSubmitTimer);
  cancelSpeech();
  const attempt = [...session.spellAttempt];
  const correct = isCastAnswerCorrect(cast.prompt, attempt);

  // Capture cue + foe before combat/cast is cleared
  const prompt = cast.prompt;
  const cue = cast.prompt.cue;
  const spell = cast.prompt.correctionText;
  const isPractice = run().screen === 'practice';

  if (isPractice) {
    answerPractice(run(), attempt);
    session.spellAttempt = [];
    session.spellUsedBankIdx = [];
    session.hintSpell = null;
    session.castSpeechPlayedForOpen = false;
    session.speechFallbackText = null;

    if (correct) {
      sfx.castOk();
      showFlash('✨');
    } else {
      sfx.fizzle();
      showFlash('💨');
    }
    voiceCastAnswered(run(), prompt, correct ? 'correct' : 'fizzle', 'practice');

    const afterPractice = (): void => {
      nextPracticePrompt(run());
      session.castLocked = false;
      render();
    };

    playSpellReveal(
      { word: cue.text, emoji: cue.emoji, spell },
      afterPractice,
      practiceRevealKind(correct),
    );
    return;
  }

  if (run().screen === 'eventCast') {
    answerEventShrine(run(), correct);
    session.spellAttempt = [];
    session.spellUsedBankIdx = [];
    session.hintSpell = null;
    session.castSpeechPlayedForOpen = false;
    session.speechFallbackText = null;
    session.castLocked = false;
    if (correct) sfx.castOk();
    else sfx.fizzle();
    voiceCastAnswered(run(), prompt, correct ? 'correct' : 'fizzle', 'shrine');
    const afterShrine = (): void => render();
    if (run().screen === 'defeat') {
      afterShrine();
      return;
    }
    if (correct) playSpellReveal({ word: cue.text, emoji: cue.emoji, spell }, afterShrine);
    else afterShrine();
    return;
  }

  const combat = run().combat;
  // Prefer a just-defeated unit for kill poof; else selected/primary
  const deadUnit = combat?.enemies.find((e) => !e.alive || e.hp <= 0);
  const primaryUnit =
    combat &&
    (combat.enemies.find((e) => e.id === combat.selectedEnemyId) ||
      livingEnemies(combat)[0] ||
      combat.enemies[0]);
  const foeDef = deadUnit
    ? ENEMIES[deadUnit.defId]
    : primaryUnit
      ? ENEMIES[primaryUnit.defId]
      : combat
        ? getEnemy(combat)
        : null;
  const enemyEmoji = foeDef?.emoji ?? '🟢';
  const isBoss = !!foeDef?.isBoss;
  const isElite = !!foeDef?.isElite;

  const voiceBefore = combatVoiceSnapshot(run().combat);
  const outcome = answerCast(run(), attempt);
  session.spellAttempt = [];
  session.spellUsedBankIdx = [];
  session.hintSpell = null;
  if (outcome === 'retry') {
    voiceCastAnswered(run(), prompt, 'retry', 'combat');
    session.castLocked = false;
    render();
    return;
  }
  voiceCastAnswered(run(), prompt, correct ? 'correct' : 'fizzle', 'combat');
  if (correct) voiceCardResolved(run(), cast.cardDef.id, voiceBefore);
  if (correct) queueHeroPose(heroPoseForCardType(cast.cardDef.type));
  session.castSpeechPlayedForOpen = false;
  session.speechFallbackText = null;

  if (correct) {
    // Magic success first — meaty hit/block SFX play in combat FX after reveal
    sfx.castOk();
    showFlash('✨');
  } else {
    sfx.fizzle();
    showFlash('💨');
  }

  if (
    run().screen === 'reward' ||
    run().screen === 'victory' ||
    run().screen === 'defeat'
  ) {
    void presentBattleEnding();
    return;
  }

  const afterReveal = (): void => {
    void (async () => {
      // Kill path: still play impact FX before poof so the hit is never missed
      if (run().screen === 'reward' || run().screen === 'victory') {
        await playPendingCombatFx();
        playOutcomeOverlay('kill', { emoji: enemyEmoji, isBoss, isElite, act: run().actIndex + 1 }, () => {
          session.castLocked = false;
          render();
        });
        return;
      }

      if (run().screen === 'defeat') {
        playOutcomeOverlay('faint', { emoji: '🧒🥋' }, () => {
          session.castLocked = false;
          render();
        });
        return;
      }

      session.castLocked = false;
      // Combat render → playPendingCombatFx: discard + playerStrike + block + draws
      render();
    })();
  };

  playSpellReveal(
    { word: cue.text, emoji: cue.emoji, spell },
    afterReveal,
    correct ? 'success' : 'correction',
  );
}

export function renderPractice(): HTMLElement {
  return renderCastCheck(true);
}

export function renderCastCheck(isPractice = false): HTMLElement {
  const cast = run().cast!;
  const mode = cast.prompt.mode;
  const mathCast = cast.prompt.gateId === 'math';
  const el = document.createElement('div');
  // Practice, shrine, and combat casts share one dock. The combat stage
  // only changes where that dock sits; the fit rules key off .cast-dock.
  el.className = `screen cast-screen cast-dock mode-${mode}${isPractice ? ' practice-screen' : ''}${
    mathCast ? ' cast-math' : ''
  }`;

  const cueWord = cast.prompt.cue.text;
  const cueEmoji = castCuePictureHtml(cast.cardDef, cast.prompt.cue);
  const parts = cast.prompt.answerTokens;
  const maxLen = parts.length;

  const kidLine = mathCast
    ? (cast.prompt.retry ? '再數數看' : '選一個答案')
    : '拼注音';
  let cueInner = '';
  if (mode === 'recognize') {
    cueInner = `
      <div class="cue-emoji">${cueEmoji}</div>
      <div class="cue-word adult-read-aloud">${cueWord}</div>
      <p class="kid-prompt cast-kid-prompt">👉 ${kidLine}</p>
    `;
  } else if (mode === 'listen') {
    cueInner = `
      <div class="cue-emoji">${cueEmoji}</div>
      <div class="cue-word listen-hidden">？</div>
      <p class="kid-prompt cast-kid-prompt">👂 拼注音</p>
    `;
  } else {
    cueInner = `
      <div class="cue-emoji">👂</div>
      <div class="cue-word listen-hidden">？</div>
      <p class="kid-prompt cast-kid-prompt">👂 拼注音</p>
    `;
  }

  const practiceHud = isPractice
    ? `<div class="practice-hud kid-status">
        <span class="kid-stat">📚✨${run().practiceSessionCorrect}</span>
        <span class="kid-stat">🔥${run().practiceStreak}</span>
        <span class="kid-stat adult-text">總${getPracticeLifetimeCorrect()}</span>
      </div>`
    : '';

  const header = document.createElement('div');
  header.className = 'cast-header';
  header.innerHTML = `
    ${practiceHud}
    ${cast.prompt.speechFallback ? '<div class="warn-banner adult-text">此裝置沒有語音，請大人念出圖的意思</div>' : ''}
    ${mathCast
      ? `<div class="mana-condition mana-clear" aria-label="這是數學題">
      <span aria-hidden="true">🧮</span>
      <span>算一算</span>
    </div>`
      : `<div class="mana-condition mana-${cast.prompt.ambientMana.id}" aria-label="空氣中的魔力狀態：${cast.prompt.ambientMana.label}">
      <span>${cast.prompt.ambientMana.icon}</span>
      <span>${cast.prompt.ambientMana.label}</span>
      <span class="mana-focus">魔法音 ${cast.prompt.focusGlyph}</span>
    </div>`}
  `;
  el.appendChild(header);

  const layout = document.createElement('div');
  layout.className = 'cast-layout';
  const cuePane = document.createElement('div');
  cuePane.className = 'cast-cue-pane';
  cuePane.innerHTML = `<div class="cue-box">${cueInner}</div>`;
  const answerPane = document.createElement('div');
  answerPane.className = 'cast-answer-pane';
  layout.append(cuePane, answerPane);
  el.appendChild(layout);

  if (mode === 'listen' || mode === 'listenHard') {
    if (!session.castSpeechPlayedForOpen) {
      sfx.listenOpen();
      // 老師's frame, then the word cue with its auto-replay (220 ms after the chime).
      voiceCastOpen(run(), cast.prompt);
      session.castSpeechPlayedForOpen = true;
    }
    const replay = document.createElement('button');
    replay.className = 'btn-primary replay-btn btn-kid-main replay-btn-big';
    replay.innerHTML = `<span class="btn-emoji">🔊</span><span class="replay-label">再聽</span>`;
    replay.setAttribute('aria-label', '再聽一次');
    replay.addEventListener('click', () => {
      sfx.click();
      cancelSpeech();
      voiceReplayCue(cast.prompt);
    });
    cuePane.appendChild(replay);
  } else if (!session.castSpeechPlayedForOpen) {
    // Recognize: 老師's frame, then a soft read-aloud once (helps adult + kid pairing)
    voiceCastOpen(run(), cast.prompt);
    session.castSpeechPlayedForOpen = true;
  }

  appendCoach(cuePane, mode);
  syncSpeechFallbackNote(cuePane);

  if (session.hintSpell) {
    const reveal = document.createElement('div');
    reveal.className = 'spell-hint-reveal';
    reveal.innerHTML = `<span class="adult-text">答案：</span><span class="spell-answer">${session.hintSpell}</span>`;
    // 注音 covers the mana line. Math keeps the reveal in the answer stack.
    if (mathCast) answerPane.appendChild(reveal);
    else header.appendChild(reveal);
  }

  if (cast.prompt.inputMode === 'singleChoice') {
    const choices = document.createElement('div');
    const largeChoices = cast.prompt.gateId === 'math';
    choices.className = `cast-choice-grid${largeChoices ? ' cast-choice-lg' : ''}`;
    for (const token of cast.prompt.choiceTokens) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `spell-key cast-choice-key${largeChoices ? ' cast-choice-lg' : ''}`;
      button.textContent = token;
      const choiceFace = optionalCodeArt('cast.choice', '', {
        className: 'code-art-key-face',
        parentClass: 'has-code-key',
      });
      if (choiceFace) button.insertAdjacentHTML('afterbegin', choiceFace);
      button.disabled = session.castLocked;
      button.addEventListener('click', () => {
        if (session.castLocked) return;
        session.spellAttempt = [token];
        submitSpell();
      });
      choices.appendChild(button);
    }
    answerPane.appendChild(choices);
  } else {
    // Answer slots (how many symbols needed)
    const slots = document.createElement('div');
    slots.className = 'spell-slots';
    slots.setAttribute('aria-label', '拼寫區');
    for (let i = 0; i < maxLen; i += 1) {
      const slot = document.createElement('div');
      const ch = session.spellAttempt[i] ?? '';
      slot.className = 'spell-slot' + (ch ? ' filled' : '');
      if (!ch && i === session.spellAttempt.length) slot.classList.add('next');
      if (ch === 'ˊ' || ch === 'ˇ' || ch === 'ˋ' || ch === '˙') slot.classList.add('tone');
      slot.textContent = ch || '·';
      slots.appendChild(slot);
    }
    answerPane.appendChild(slots);

    const bankWrap = document.createElement('div');
    bankWrap.className = 'spell-bank-wrap';

  const bankMain = document.createElement('div');
  bankMain.className = 'spell-bank';
  const bankTones = document.createElement('div');
  bankTones.className = 'spell-bank spell-bank-tones';

  cast.prompt.choiceTokens.forEach((sym, idx) => {
    const b = document.createElement('button');
    const isTone = sym === 'ˊ' || sym === 'ˇ' || sym === 'ˋ' || sym === '˙';
    b.className = 'spell-key' + (isTone ? ' tone-key' : '');
    b.textContent = sym;
    const tokenFace = optionalCodeArt(`cast.token.${castTokenKind(sym)}`, '', {
      className: 'code-art-key-face',
      parentClass: 'has-code-key',
    });
    if (tokenFace) b.insertAdjacentHTML('afterbegin', tokenFace);
    b.setAttribute('aria-label', isTone ? `聲調 ${sym}` : sym);
    const consumed = session.spellUsedBankIdx.includes(idx);
    b.disabled = consumed || session.castLocked || session.spellAttempt.length >= maxLen;
    if (consumed) b.classList.add('used');
    b.addEventListener('click', () => {
      if (session.castLocked || consumed) return;
      if (session.spellAttempt.length >= maxLen) return;
      sfx.spellKey();
      session.spellAttempt.push(sym);
      session.spellUsedBankIdx.push(idx);
      if (session.spellAttempt.length >= maxLen) {
        render();
        teachingTimers.clear(session.autoSubmitTimer);
        session.autoSubmitTimer = teachingTimers.set(() => {
          if (!session.castLocked && session.spellAttempt.length === maxLen) submitSpell();
        }, 380);
      } else {
        render();
      }
    });
    if (isTone) bankTones.appendChild(b);
    else bankMain.appendChild(b);
  });
  bankWrap.appendChild(bankMain);
  if (bankTones.childElementCount > 0) {
    const toneLabel = document.createElement('div');
    toneLabel.className = 'adult-text tone-row-label';
    toneLabel.textContent = '聲調 ˊ ˇ ˋ ˙';
    bankWrap.appendChild(toneLabel);
    bankWrap.appendChild(bankTones);
  }
    answerPane.appendChild(bankWrap);

  // Controls: backspace + submit
  const controls = document.createElement('div');
  controls.className = 'spell-controls';

  const back = document.createElement('button');
  back.className = 'btn-secondary spell-ctrl';
  back.innerHTML = '⌫';
  back.setAttribute('aria-label', '倒退');
  back.disabled = session.spellAttempt.length === 0 || session.castLocked;
  back.addEventListener('click', () => {
    if (session.castLocked) return;
    teachingTimers.clear(session.autoSubmitTimer);
    sfx.click();
    session.spellAttempt.pop();
    session.spellUsedBankIdx.pop();
    render();
  });

  const clear = document.createElement('button');
  clear.className = 'btn-secondary spell-ctrl';
  clear.innerHTML = '🗑️';
  clear.setAttribute('aria-label', '清空');
  clear.disabled = session.spellAttempt.length === 0 || session.castLocked;
  clear.addEventListener('click', () => {
    if (session.castLocked) return;
    teachingTimers.clear(session.autoSubmitTimer);
    sfx.click();
    session.spellAttempt = [];
    session.spellUsedBankIdx = [];
    render();
  });

  const ok = document.createElement('button');
  ok.className =
    'btn-primary spell-ctrl spell-submit' +
    (session.spellAttempt.length === maxLen && !session.castLocked ? ' ready' : '');
  ok.innerHTML = '✓';
  ok.setAttribute('aria-label', '送出');
  ok.disabled = session.spellAttempt.length !== maxLen || session.castLocked;
  ok.addEventListener('click', () => {
    teachingTimers.clear(session.autoSubmitTimer);
    sfx.click();
    submitSpell();
  });

  controls.appendChild(back);
  controls.appendChild(clear);
  controls.appendChild(ok);
    answerPane.appendChild(controls);
  }

  const hint = document.createElement('button');
  hint.className = 'hint-btn';
  if (isPractice) {
    hint.innerHTML =
      '<span>💡</span><span class="adult-text"> 顯示答案（練習可多次）</span>';
    hint.disabled = false;
  } else {
    const state = run();
    const eventHint = state.screen === 'eventCast';
    const used = state.tutorial
      ? false
      : eventHint
        ? !!state.eventTrack.active?.parentHintUsed
        : !!state.combat?.parentHintUsed;
    const hintNote = mathCast ? '顯示答案' : '顯示完整拼法';
    const onceNote = eventHint ? '，本事件一次' : '，本場一次';
    hint.innerHTML = used
      ? '<span class="adult-text">家長協助已用完</span>'
      : `<span>💡</span><span class="adult-text"> 家長協助（${hintNote}${state.tutorial ? '，教學可重複' : onceNote}）</span>`;
    hint.disabled = !!used;
  }
  hint.addEventListener('click', () => {
    const ans = useParentHint(run());
    if (ans) {
      sfx.click();
      session.hintSpell = ans;
      voiceAnswerShown();
      render();
    }
  });
  answerPane.appendChild(hint);

  if (isPractice) {
    const leave = document.createElement('button');
    leave.className = 'btn-secondary practice-leave-btn';
    leave.innerHTML = `<span class="btn-emoji">🏠</span><span class="adult-text"> 回標題</span>`;
    leave.setAttribute('aria-label', '回標題');
    leave.addEventListener('click', () => {
      sfx.click();
      cancelSpeech();
      teachingTimers.clear(session.autoSubmitTimer);
      session.spellAttempt = [];
      session.spellUsedBankIdx = [];
      session.hintSpell = null;
      session.castSpeechPlayedForOpen = false;
      session.speechFallbackText = null;
      session.castLocked = false;
      leavePractice(run());
      render();
    });
    answerPane.appendChild(leave);
  }

  return el;
}

// Kept below the view so shipped-string line citations (VS-05/VS-06 tests) stay stable.
import { resolveArt } from './artLookup';
import { codeArtSlotHtml } from './codeArtHost';
import type { CardDef } from '../data/cards';

/** Use a card's picture only for the word it actually illustrates. */
export function castCuePictureHtml(card: CardDef, cue: { text: string; emoji: string }): string {
  if (!card.cues?.some((item) => item.word === cue.text)) return cue.emoji;
  const picture = resolveArt({ kind: 'card', id: card.id }, 'shipped');
  return picture.source === 'svg' && picture.recipe.startsWith('card.pict_')
    ? codeArtSlotHtml(picture.recipe, cue.emoji, { className: 'code-art-cue-picture' })
    : cue.emoji;
}
