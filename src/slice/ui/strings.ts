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
  stubFight: '戰鬥還沒做好',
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
