import { describe, expect, it, vi } from 'vitest';
import { missingClip, overlapping, soundDuringMute } from '../../fixtures/content-gates/g4-broken';
import { checkG4Audio, checkMuteSilent, checkNoOverlap } from '../../support/contentGates/g4Audio';
import { getRealData } from '../../support/contentGates/realData';
import { runVoiceScenarios } from '../../support/contentGates/voiceHarness';

let realData: ReturnType<typeof getRealData>;

function loadRealData(): ReturnType<typeof getRealData> {
  realData ??= getRealData();
  return realData;
}

describe('G4 cast audio gate', () => {
  it('reports each deliberately broken audio behavior independently', () => {
    expect(checkG4Audio(missingClip)[0]).toMatchObject({
      gate: 'G4', item: 'ㄅ 爸爸 [ㄅㄚˋ]', rule: 'registered clip or visible read-aloud fallback',
    });
    expect(checkNoOverlap(overlapping)[0]).toMatchObject({
      gate: 'G4', item: 'line-two', rule: 'no overlapping voice clips or speech',
    });
    expect(checkMuteSilent(soundDuringMute)[0]).toMatchObject({
      gate: 'G4', item: 'line-while-muted', rule: 'mute stays silent',
    });
  });

  it('checks real clip files, fallback visibility, and actual voice scenarios', async () => {
    const events = await runVoiceScenarios(vi);
    const real = await loadRealData();
    expect(checkG4Audio(real.audio)).toEqual([]);
    expect(checkNoOverlap(events)).toEqual([]);
    expect(checkMuteSilent(events)).toEqual([]);
  });

  it('rejects a removed clip when fallback is unavailable', async () => {
    const real = await loadRealData();
    const audio = structuredClone(real.audio);
    const index = audio.findIndex((prompt) => prompt.clipKey !== null);
    audio[index] = {
      ...audio[index]!,
      clipKey: null,
      clipRegistered: false,
      clipFileExists: false,
      speechFallback: false,
      readAloudVisible: false,
    };
    expect(checkG4Audio([audio[index]!])).toEqual(expect.arrayContaining([
      expect.objectContaining({
        gate: 'G4',
        item: audio[index]!.item,
        rule: 'registered clip or visible read-aloud fallback',
      }),
    ]));
  });
});
