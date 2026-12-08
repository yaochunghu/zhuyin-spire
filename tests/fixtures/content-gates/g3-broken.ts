// DELIBERATELY BROKEN: proves gate G3 goes red.
import type { G3Input } from '../../support/contentGates/g3Copy';

export const fixture: G3Input = {
  cards: [{ id: 'broken-card', face: '擋五點。', description: '擋六點。', voice: '擋五點。' }],
  strings: {},
  stickerLiterals: {},
  composedPraise: {},
};
