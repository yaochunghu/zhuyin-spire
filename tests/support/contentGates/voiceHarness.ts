import type { VoiceEvent } from './g4Audio';

export interface VoiceEvent {
  item: string;
  kind: 'clip' | 'speech' | 'mute';
  action: 'start' | 'end' | 'on' | 'off';
  at: number;
}

interface FakeParam {
  value: number;
  cancelScheduledValues(): void;
  setValueAtTime(value: number): void;
  setTargetAtTime(value: number): void;
  linearRampToValueAtTime(value: number, time: number): void;
}

interface FakeSource {
  onended: (() => void) | null;
  start(): void;
  stop(): void;
  connect(target: unknown): void;
}

interface FakeGain {
  gain: FakeParam;
  connect(target: unknown): void;
}

/** Drive actual voice playback with deterministic audio and speech devices. */
export async function runVoiceScenarios(vi: typeof import('vitest').vi): Promise<VoiceEvent[]> {
  vi.useFakeTimers();
  const events: VoiceEvent[] = [];
  const sources: FakeSource[] = [];
  const requests: string[] = [];
  const utterances: Array<{ text: string; onend?: () => void }> = [];
  let activeSpeech: { text: string; onend?: () => void } | null = null;
  const eventTarget = new EventTarget();
  const speechSynthesis = {
    getVoices: () => [{ lang: 'zh-TW', name: 'Mandarin', default: false }],
    cancel: () => {
      if (activeSpeech) {
        events.push({ item: activeSpeech.text, kind: 'speech', action: 'end', at: Date.now() });
        activeSpeech = null;
      }
    },
    speak: (utterance: { text: string; onend?: () => void }) => {
      const originalEnd = utterance.onend;
      utterance.onend = () => {
        if (activeSpeech === utterance) {
          events.push({ item: utterance.text, kind: 'speech', action: 'end', at: Date.now() });
          activeSpeech = null;
        }
        originalEnd?.();
      };
      utterances.push(utterance);
      activeSpeech = utterance;
      globalThis.setTimeout(() => utterance.onend?.(), 40);
      events.push({ item: utterance.text, kind: 'speech', action: 'start', at: Date.now() });
    },
  };
  const windowStub = Object.assign(eventTarget, {
    speechSynthesis,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  });
  vi.stubGlobal('window', windowStub);
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('navigator', { userActivation: { hasBeenActive: true } });
  vi.stubGlobal('localStorage', {
    getItem: () => '1',
    setItem: () => {},
    removeItem: () => {},
    clear: () => {},
  });
  vi.stubGlobal('SpeechSynthesisUtterance', class {
    onend?: () => void;
    volume = 1;
    constructor(public text: string) {}
  });

  class FakeAudioContext {
    state = 'running';
    currentTime = 0;
    destination = {};
    async resume(): Promise<void> {}
    async decodeAudioData(data: ArrayBuffer): Promise<unknown> { return { byteLength: data.byteLength }; }
    createGain(): FakeGain {
      const param: FakeParam = {
        value: 1,
        cancelScheduledValues: () => {},
        setValueAtTime(value) { this.value = value; },
        setTargetAtTime(value) { this.value = value; },
        linearRampToValueAtTime(value) { this.value = value; },
      };
      return { gain: param, connect: () => {} };
    }
    createDynamicsCompressor() {
      return {
        threshold: { value: 0 }, ratio: { value: 0 }, attack: { value: 0 }, release: { value: 0 }, knee: { value: 0 },
        connect: () => {},
      };
    }
    createBufferSource(): FakeSource {
      const item = requests.at(-1) ?? 'clip';
      let onended: (() => void) | null = null;
      let ended = false;
      const source: FakeSource = {
        get onended() { return onended; },
        set onended(callback) {
          onended = callback;
          if (callback) {
            const original = callback;
            onended = () => {
              if (!ended) events.push({ item, kind: 'clip', action: 'end', at: Date.now() });
              ended = true;
              original();
            };
          }
        },
        start() {
          events.push({ item, kind: 'clip', action: 'start', at: Date.now() });
        },
        stop() {
          if (!ended) events.push({ item, kind: 'clip', action: 'end', at: Date.now() });
          ended = true;
        },
        connect: () => {},
      };
      sources.push(source);
      return source;
    }
  }

  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('fetch', async (url: string) => {
    const key = decodeURIComponent(url.split('/').at(-1) ?? 'clip').replace(/\.mp3(?:\?.*)?$/u, '');
    requests.push(key);
    return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) };
  });

  const audio = await import('../../../src/game/audio');
  const voice = await import('../../../src/game/voice');
  const castVoice = await import('../../../src/slice/ui/castVoice');
  const { VOICE_LINES } = await import('../../../src/data/voiceLines');
  voice.resetVoiceForTests();
  audio.setVolume(1);

  const flush = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(0);
    await vi.dynamicImportSettled();
    await vi.advanceTimersByTimeAsync(0);
  };
  const endCurrent = async (): Promise<void> => {
    const current = sources.at(-1);
    current?.onended?.();
    await flush();
  };
  const markMute = (muted: boolean, item: string): void => {
    events.push({ item, kind: 'mute', action: muted ? 'on' : 'off', at: Date.now() });
    audio.setVolume(muted ? 0 : 1);
  };
  const key = (candidate: string): string => VOICE_LINES[candidate] ? candidate : 'zy.recognize';

  const first = key('zy.recognize');
  const second = key('zy.again');
  voice.playVoiceLine(first);
  await flush();
  voice.playVoiceLine(second);
  await flush();
  await endCurrent();

  voice.playVoiceLine(first);
  voice.playVoiceLine(second, { queue: true, gapMs: 10 });
  await flush();
  await endCurrent();
  await vi.advanceTimersByTimeAsync(15);
  await flush();
  await endCurrent();

  const prompt = {
    gateId: 'zhuyin',
    mode: 'listen',
    speechFallback: false,
    cue: { word: '爸爸', text: '爸爸', spell: 'ㄅㄚˋ', speechText: '爸爸' },
  } as never;
  const stopOpen = castVoice.voiceCastOpen(prompt);
  await vi.advanceTimersByTimeAsync(250);
  await flush();
  await endCurrent();
  await flush();
  await endCurrent();
  await vi.advanceTimersByTimeAsync(800);
  await flush();
  await endCurrent();
  stopOpen();

  castVoice.voiceReplayCue(prompt);
  await flush();
  await endCurrent();
  await flush();
  await endCurrent();

  markMute(true, 'muted-from-start');
  voice.playVoiceLine(first);
  await flush();
  markMute(false, 'mute-cycle');
  voice.playVoiceLine(first);
  voice.playVoiceLine(second, { queue: true });
  await flush();
  markMute(true, 'queued-while-muted');
  await flush();
  markMute(false, 'mute-cycle');
  markMute(true, 'mute-cycle');

  markMute(false, 'mute-mid-line');
  voice.playVoiceLine(first);
  await flush();
  markMute(true, 'mute-mid-line');
  await flush();

  for (const utterance of utterances) utterance.onend?.();
  audio.setVolume(1);
  voice.resetVoiceForTests();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  return events;
}
