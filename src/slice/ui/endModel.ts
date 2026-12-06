import { getCard } from '../../data/cards';
import { SLICE_CONFIG } from '../run/config';
import { SLICE_MAP } from '../run/map';
import { SLICE_CARD_POOL } from '../run/rewards';
import { FAINT_TEXT, type SliceRun } from '../run/run';
import { REUSED_CHEER } from './strings';

export function restHealAmount(maxHp: number): number {
  return Math.max(1, Math.floor(maxHp * SLICE_CONFIG.restHealFraction));
}

export function restHealText(run: SliceRun): string {
  return `+${restHealAmount(run.maxHp)}`;
}

export function endScreenModel(run: SliceRun) {
  if (run.phase !== 'end' || !run.ending) throw Error('Invalid phase');
  const ending = run.ending;
  const pool = new Set(SLICE_CARD_POOL.map((id) => getCard(id).zhuyin));
  return {
    ending,
    artPose: ending === 'win' ? 'cheer' as const : 'faint' as const,
    heroPose: ending === 'win' ? 'idle' as const : 'faint' as const,
    message: ending === 'win' ? REUSED_CHEER : FAINT_TEXT,
    stickers: [...new Set(run.answeredSymbols.filter((symbol) => pool.has(symbol)))],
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
