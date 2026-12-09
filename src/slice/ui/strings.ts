/**
 * Every new kid-facing string for the slice title and map screens (VS-04), in one
 * list for QA review. Traditional Chinese (Taiwan usage), short and gentle.
 * Reused text (注音之塔, 垂直切片 (試作), the settings labels, FAINT_TEXT and the
 * shipped encounter names) stays where it already lives.
 */
export const STRINGS = {
  toTitle: '回到標題',
  toMap: '回到地圖',
  kindFight: '戰鬥',
  kindRest: '休息',
  kindBoss: '守護獸',
  stateDone: '完成',
  stateCurrent: '目前',
  stateNext: '可選',
  stateLocked: '未解鎖',
  hp: '生命',
  pickPrompt: '選一個地方出發',
  stateSkipped: '沒走',
} as const;

/**
 * Reused, not new: the shipped title screen's own button labels, word for word.
 * Source: src/ui/screens.ts (aria-label of the start, continue and new-game
 * buttons in renderTitle). A unit test checks they still match that file.
 */
/**
 * Reused, not new: the shipped end-screen cheer, word for word.
 * Source: src/ui/screens.ts (the kid-prompt in renderEnd when the run is won).
 */
export const REUSED_CHEER = '好棒！';

export const REUSED_TITLE_LABELS = {
  start: '開始爬塔',
  continue: '繼續爬塔',
  restart: '新遊戲',
} as const;

/** VS-09 sticker frame label, specified by the slice and VS-A08 recipe. */
// Lead, 2026-12-06 (PR #136 rulings), verbatim
export const NEW_VS09_STRINGS = {
  stickerLabel: '今天的音',
  praisePrefix: '你認得了',
  praiseNone: '下次再一起認注音',
  adultLabel: '給大人看',
  adultLine: (r: number, w: number, n: number) => `答對 ${r} 題，答錯 ${w} 題，認得 ${n} 個音`,
} as const;

/** VS-09 copy reused from the shipped screens. */
export const REUSED_VS09 = {
  // src/ui/screens.ts:673 (reward title)
  pick: '🎉 選一張',
  // src/ui/screens.ts:780 (reward skip button)
  skip: '先不要',
  // src/ui/screens.ts:325 (rest heal button)
  restHeal: '休息一下，把心補回來',
  // src/ui/screens.ts:855 (end screen button aria-label)
  playAgain: '再玩一次',
} as const;

/* VS-06 sits above VS-05: the VS-05 test reads its cites from REUSED_VS05 to the end of the file. */
/**
 * VS-06 cast panel: the only NEW kid-facing strings (QA gates them before
 * merge). None so far: every word on the panel is shipped text (REUSED_VS06,
 * REUSED_VS05) or shipped data (the cue word, emoji and spelling).
 */
export const NEW_VS06_STRINGS = {} as const;

/**
 * VS-06 cast panel: reused, not new. Each is copied word for word from the
 * shipped file and line noted beside it; a unit test checks they still match.
 * The hint label is composed exactly as castView.ts:556 composes it:
 * `${hintLabel}（${hintNote}${hintOnce}）`.
 */
export const REUSED_VS06 = {
  // src/ui/castView.ts:56 (syncSpeechFallbackNote: adult read-aloud line, then 「word」)
  readAloud: '請大人念：',
  // src/ui/castView.ts:384 (🔊 replay button aria-label)
  replay: '再聽一次',
  // src/ui/castView.ts:328 (listen-mode kid line)
  listen: '👂 拼注音',
  // src/ui/castView.ts:506 (⌫ button aria-label)
  back: '倒退',
  // src/ui/castView.ts:568 (💡 button label)
  hintLabel: '家長協助',
  // src/ui/castView.ts:564 (💡 note for 注音)
  hintNote: '顯示完整拼法',
  // src/ui/castView.ts:565 (💡 once per fight)
  hintOnce: '，本場一次',
  // src/ui/castView.ts:567 (💡 after use)
  hintUsed: '家長協助已用完',
  // src/ui/castView.ts:403 (💡 reveal prefix)
  hintAnswer: '答案：',
  // src/ui/castView.ts:94 (spell reveal continue button)
  continue: '繼續 ▶',
  // src/game/coach.ts:121 (再算一次 title; VS-A06 cast.again label)
  again: '再算一次',
  // src/ui/screens.ts:728 (potion belt empty slot label; here an empty answer slot's aria-label)
  emptySlot: '空格',
} as const;

/**
 * VS-05 battle board: the only NEW kid-facing strings (QA gates them before merge).
 */
export const NEW_VS05_STRINGS = {
  /** Shown on the board after a mid-fight reload restarted the fight (AC4). */
  restartNotice: '這一場重新開始了',
} as const;

/**
 * VS-05 battle board: reused, not new. Each is copied word for word from the
 * shipped file and line noted beside it; a unit test checks they still match.
 * Encounter, enemy and card names and card descriptions come straight from
 * shipped data (src/data/encounters.ts, enemies.ts, cards.ts), intent chip
 * labels from intentTotalLabel (src/data/enemies.ts:726) and the summon cue
 * from intentCueTitle (src/ui/enemyCues.ts:31), the hero's name from
 * CHARACTERS.echoMage.name (src/data/characters.ts:51).
 */
export const REUSED_VS05 = {
  // src/ui/combatView.ts:874 (end-turn button label)
  endTurn: '結束回合',
  // src/ui/combatView.ts:802 (`能量 ${c.energy} / ${c.maxEnergy}`)
  energy: '能量',
  // src/ui/combatView.ts:609 ('2 / 3　試試護盾')
  block: '護盾',
  // src/ui/combatView.ts:645 (battlefield aria-label)
  battlefield: '戰鬥場地',
  // src/ui/cards.ts:72 (cardAriaLabel: `注音 ${def.zhuyin}`)
  zhuyin: '注音',
  // src/ui/cards.ts:30 (typeLabel attack)
  typeAttack: '攻擊',
  // src/ui/cards.ts:31 (typeLabel block)
  typeBlock: '防守',
  // src/ui/cards.ts:33 (typeLabel skill)
  typeSkill: '技能',
  // src/ui/castView.ts:316 (cast kid line)
  spell: '拼注音',
  // src/ui/castView.ts:436 (answer slots aria-label)
  spellArea: '拼寫區',
  // src/ui/castView.ts:466 (tone key aria-label prefix)
  tone: '聲調',
  // src/ui/castView.ts:520 (clear button aria-label; its face is 🗑️)
  clear: '清空',
  // src/ui/castView.ts:536 (submit button aria-label; its face is ✓)
  submit: '送出',
  // src/ui/castView.ts:93 (spell reveal, correct)
  correct: '✨ 答對了！',
  // src/ui/castView.ts:93 (spell reveal, the right answer)
  answer: '💡 正確答案',
} as const;

