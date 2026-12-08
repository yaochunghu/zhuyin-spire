import type { Violation } from './index';

export interface OfferCase {
  seed: number;
  deck: string[];
  offer: string[];
  pool: string[];
  maxUnseen: number;
  error?: string;
}

/** Check reward generation against configured unseen-card and pool limits. */
export function checkG5(cases: OfferCase[]): Violation[] {
  return cases.flatMap((testCase) => {
    if (testCase.error) {
      return [{
        gate: 'G5',
        item: `offer seed ${testCase.seed}`,
        rule: 'offer is valid for owned deck',
        detail: testCase.error,
      }];
    }
    const unseen = testCase.offer.filter((id) => !testCase.deck.includes(id) && testCase.pool.includes(id));
    if (unseen.length <= testCase.maxUnseen) return [];
    return [{
      gate: 'G5',
      item: `offer seed ${testCase.seed}`,
      rule: `at most ${testCase.maxUnseen} unseen symbol${testCase.maxUnseen === 1 ? '' : 's'}`,
      detail: `${unseen.length} unseen: ${unseen.join(', ')}`,
    }];
  });
}
