import { describe, expect, it } from 'vitest';
import { fixture } from '../../fixtures/content-gates/g3-broken';
import { checkG3 } from '../../support/contentGates/g3Copy';
import { getRealData } from '../../support/contentGates/realData';

let realData: ReturnType<typeof getRealData>;

function loadRealData(): ReturnType<typeof getRealData> {
  realData ??= getRealData();
  return realData;
}

describe('G3 slice copy gate', () => {
  it('reports the broken card and equality rule', () => {
    const lines = checkG3(fixture);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      gate: 'G3',
      item: 'broken-card',
      rule: 'card face equals description equals teacher clip',
    });
  });

  it('checks real card, end-screen, cast-cue, and child-facing copy', async () => {
    const real = await loadRealData();
    expect(checkG3(real.copy)).toEqual([]);
  });

  it('rejects a changed card face', async () => {
    const real = await loadRealData();
    const copy = structuredClone(real.copy);
    copy.cards[0]!.face += '錯';
    expect(checkG3(copy)).toEqual(expect.arrayContaining([
      expect.objectContaining({
        gate: 'G3',
        item: copy.cards[0]!.id,
        rule: 'card face equals description equals teacher clip',
      }),
    ]));
  });
});
