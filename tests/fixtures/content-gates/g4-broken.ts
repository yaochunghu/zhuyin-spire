// DELIBERATELY BROKEN: proves gate G4 goes red.
import type { AudioPrompt, VoiceEvent } from '../../support/contentGates/g4Audio';

export const missingClip: AudioPrompt[] = [
  {
    item: 'ㄅ 爸爸 [ㄅㄚˋ]',
    clipKey: null,
    clipRegistered: false,
    clipFileExists: false,
    speechFallback: false,
    readAloudVisible: false,
    readAloudText: '',
  },
];

export const overlapping: VoiceEvent[] = [
  { item: 'line-one', kind: 'clip', action: 'start', at: 0 },
  { item: 'line-two', kind: 'clip', action: 'start', at: 5 },
  { item: 'line-one', kind: 'clip', action: 'end', at: 10 },
  { item: 'line-two', kind: 'clip', action: 'end', at: 15 },
];

export const soundDuringMute: VoiceEvent[] = [
  { item: 'mute-test', kind: 'mute', action: 'on', at: 0 },
  { item: 'line-while-muted', kind: 'speech', action: 'start', at: 1 },
  { item: 'line-while-muted', kind: 'speech', action: 'end', at: 2 },
];
