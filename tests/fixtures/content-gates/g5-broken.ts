// DELIBERATELY BROKEN: proves gate G5 goes red.
import type { OfferCase } from '../../support/contentGates/g5Reward';

export const fixture: OfferCase[] = [
  { seed: 11, deck: ['bo'], offer: ['bo', 'mo', 'po'], pool: ['bo', 'mo', 'po'], maxUnseen: 1 },
];
