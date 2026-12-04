import { runRandomInt, type RunRngStream } from '../../game/runRng';
import { SLICE_CONFIG } from './config';

export const SLICE_CARD_POOL = SLICE_CONFIG.rewards.cardPool;

/** Draw distinct designs, respecting the slice's limit on unseen symbols. */
export function offerSliceRewards(deck: readonly string[], rng: RunRngStream): string[] {
  const { offerSize, maxUnseen } = SLICE_CONFIG.rewards;
  const owned = SLICE_CARD_POOL.filter((id) => deck.includes(id));
  const unseen = SLICE_CARD_POOL.filter((id) => !deck.includes(id));
  const newCount = Math.min(maxUnseen, unseen.length, offerSize);
  if (owned.length < offerSize - newCount) {
    throw new Error('Slice reward requires enough owned designs');
  }
  const take = (items: string[]): string => items.splice(runRandomInt(rng, items.length), 1)[0]!;
  const options: string[] = [];
  for (let i = 0; i < offerSize - newCount; i++) options.push(take(owned));
  for (let i = 0; i < newCount; i++) options.push(take(unseen));
  for (let i = options.length - 1; i > 0; i--) {
    const j = runRandomInt(rng, i + 1);
    [options[i], options[j]] = [options[j]!, options[i]!];
  }
  return options;
}
