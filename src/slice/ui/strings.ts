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
  // STUB (VS-05/VS-09), removed when the real screen lands
  stubRest: '休息的畫面還沒做好',
  // STUB (VS-05/VS-09), removed when the real screen lands
  stubReward: '獎勵的畫面還沒做好',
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
  // src/ui/combatView.ts:861 (end-turn button label)
  endTurn: '結束回合',
  // src/ui/combatView.ts:789 (`能量 ${c.energy} / ${c.maxEnergy}`)
  energy: '能量',
  // src/ui/combatView.ts:599 ('2 / 3　試試護盾')
  block: '護盾',
  // src/ui/combatView.ts:635 (battlefield aria-label)
  battlefield: '戰鬥場地',
  // src/ui/cards.ts:69 (cardAriaLabel: `注音 ${def.zhuyin}`)
  zhuyin: '注音',
  // src/ui/cards.ts:27 (typeLabel attack)
  typeAttack: '攻擊',
  // src/ui/cards.ts:28 (typeLabel block)
  typeBlock: '防守',
  // src/ui/cards.ts:30 (typeLabel skill)
  typeSkill: '技能',
  // src/ui/castView.ts:314 (cast kid line)
  spell: '拼注音',
  // src/ui/castView.ts:429 (answer slots aria-label)
  spellArea: '拼寫區',
  // src/ui/castView.ts:454 (tone key aria-label prefix)
  tone: '聲調',
  // src/ui/castView.ts:508 (clear button aria-label; its face is 🗑️)
  clear: '清空',
  // src/ui/castView.ts:524 (submit button aria-label; its face is ✓)
  submit: '送出',
  // src/ui/castView.ts:91 (spell reveal, correct)
  correct: '✨ 答對了！',
  // src/ui/castView.ts:91 (spell reveal, the right answer)
  answer: '💡 正確答案',
} as const;
