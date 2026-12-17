import { getCard } from '../../data/cards';
import { SLICE_CONFIG } from '../run/config';
import { SLICE_MAP } from '../run/map';
import { SLICE_CARD_POOL } from '../run/rewards';
import { FAINT_TEXT, type SliceRun } from '../run/run';
import { NEW_VS09_STRINGS, REUSED_CHEER } from './strings';

const BOPOMOFO_ORDER = 'ㄅㄆㄇㄈㄉㄊㄋㄌㄍㄎㄏㄐㄑㄒㄓㄔㄕㄖㄗㄘㄙㄧㄨㄩㄚㄛㄜㄝㄞㄟㄠㄡㄢㄣㄤㄥㄦ';

export function restHealAmount(maxHp: number): number {
  return Math.max(1, Math.floor(maxHp * SLICE_CONFIG.restHealFraction));
}

/** Show the amount rest will actually restore, capped at missing HP. */
export function restHealText(run: SliceRun): string {
  return `+${Math.min(restHealAmount(run.maxHp), run.maxHp - run.hp)}`;
}

export function endScreenModel(run: SliceRun) {
  if (run.phase !== 'end' || !run.ending) throw Error('Invalid phase');
  const ending = run.ending;
  const pool = new Set(SLICE_CARD_POOL.map((id) => getCard(id).zhuyin));
  const stickers = [...new Set(run.answeredSymbols.filter((symbol) => run.character ? /^\d+$/.test(symbol) : pool.has(symbol)))]
    .sort((a, b) => run.character ? Number(a) - Number(b) : BOPOMOFO_ORDER.indexOf(a) - BOPOMOFO_ORDER.indexOf(b));
  const right = Object.values(run.history).reduce((sum, entry) => sum + entry.correct, 0);
  const wrong = Object.values(run.history).reduce((sum, entry) => sum + entry.attempts - entry.correct, 0);
  const known = stickers.length;
  return {
    ending,
    artPose: ending === 'win' ? 'cheer' as const : 'faint' as const,
    heroPose: ending === 'win' ? 'idle' as const : 'faint' as const,
    message: ending === 'win' ? REUSED_CHEER : FAINT_TEXT,
    stickers,
    praise: known ? `${NEW_VS09_STRINGS.praisePrefix} ${stickers.join(' ')}` : NEW_VS09_STRINGS.praiseNone,
    adult: { label: NEW_VS09_STRINGS.adultLabel, text: NEW_VS09_STRINGS.adultLine(right, wrong, known), right, wrong, known },
    keepsake: ending === 'win' ? run.keepsake : null,
  };
}

export function rewardChoices(run: SliceRun): string[] {
  if (run.phase !== 'reward') throw Error('Invalid phase');
  return [...run.rewards];
}

export function isKeepsakePick(run: SliceRun): boolean {
  return run.phase === 'reward' && run.step === SLICE_MAP.length - 1;
}
