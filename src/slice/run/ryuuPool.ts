/** VS-14's isolated card roster. The shipped card definitions remain authoritative. */
export const RYUU_STARTER_DECK = [
  ...Array<string>(5).fill('ab_m001'),
  ...Array<string>(4).fill('ab_m002'),
  'ab_m003',
] as readonly string[];

export const RYUU_CARD_POOL = [
  'ab_m001', 'ab_m002', 'ab_m003', 'ab_m004',
  'ab_m005', 'ab_m006', 'ab_m011',
] as const;

export const RYUU_CAST_CELLS = {
  ab_m001: { family: 'add10', tier: 1 },
  ab_m002: { family: 'make10', tier: 1 },
  ab_m003: { family: 'count', tier: 1 },
  ab_m004: { family: 'make10', tier: 2 },
  ab_m005: { family: 'add20', tier: 2 },
  ab_m006: { family: 'make10', tier: 2 },
  ab_m011: { family: 'count', tier: 2 },
} as const;
