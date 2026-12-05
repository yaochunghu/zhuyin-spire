/**
 * 老師 for the slice cast panel. Mirrors the shipped cast voice in
 * src/ui/voiceDirector.ts (cueWordVoiceKey / sayCueWord :455-480,
 * voiceCastOpen :489-508, voiceReplayCue :564-566) with the low-level players
 * only: voice.ts (clips, Web Speech fallback, mute and volume) and speech.ts.
 * voiceDirector itself reads the shipped run state, so the slice does not
 * import it. Timers are plain timeouts owned by the panel (the slice has no
 * pause menu), and the shipped once-per-profile speaker tip is left out: it
 * writes the shipped profile's voice memory.
 */
import type { CastingPrompt } from '../../game/casting/types';
import { phraseClipKey } from '../../game/phraseClipLookup';
import { cancelSpeech, isSpeechAvailable, speakCue, speakCueWithAutoReplay } from '../../game/speech';
import { playVoiceLine } from '../../game/voice';

/** speech.ts dispatches this when a cue could not be spoken (no voice, an error, no Web Speech). */
export const SPEECH_FALLBACK_EVENT = 'zhuyin-speech-fallback';

/** The recorded 老師 clip for a 注音 cast word, or null to keep Web Speech (voiceDirector.ts:455-458). */
export function cueWordVoiceKey(prompt: Pick<CastingPrompt, 'gateId' | 'cue'>): string | null {
  if (prompt.gateId !== 'zhuyin') return null;
  return phraseClipKey(prompt.cue.word, prompt.cue.spell);
}

/**
 * The cast word: its clip (Web Speech of the same word if the clip cannot
 * load), else Web Speech. `onEnd` follows the last read (voiceDirector.ts:465-478).
 */
export function sayCueWord(prompt: CastingPrompt, autoReplay: boolean, onEnd?: () => void): void {
  const cue = prompt.cue.speechText;
  const key = cueWordVoiceKey(prompt);
  if (!key) {
    if (autoReplay) speakCueWithAutoReplay(cue, 750, onEnd);
    else speakCue(cue, onEnd ? { onEnd } : undefined);
    return;
  }
  playVoiceLine(key, { fallbackText: cue, prompt: true, ...(!autoReplay && onEnd ? { onEnd } : {}) });
  if (autoReplay) {
    playVoiceLine(key, { queue: true, fallbackText: cue, prompt: true, gapMs: 750, ...(onEnd ? { onEnd } : {}) });
  }
}

/** The frame line that opens a cast for this mode (voiceDirector.ts:496 and :505). */
export function castOpenFrameKey(prompt: Pick<CastingPrompt, 'mode'>): 'zy.recognize' | 'zy.listen' | 'zy.listenHard' {
  return prompt.mode === 'listen' ? 'zy.listen' : prompt.mode === 'listenHard' ? 'zy.listenHard' : 'zy.recognize';
}

/**
 * The cast opened: 老師's frame (never Web Speech), then the word; listen modes
 * replay the word once. Returns a cancel for the start delay.
 */
export function voiceCastOpen(prompt: CastingPrompt, onEnd?: () => void): () => void {
  if (prompt.gateId !== 'zhuyin') return () => {};
  const listen = prompt.mode === 'listen' || prompt.mode === 'listenHard';
  const timer = window.setTimeout(() => {
    playVoiceLine(castOpenFrameKey(prompt), {
      fallback: 'none',
      prompt: true,
      onEnd: () => sayCueWord(prompt, listen, onEnd),
    });
  }, listen ? 220 : 150);
  return () => window.clearTimeout(timer);
}

/** 🔊 再聽: 「再聽一次。」 then the word (voiceDirector.ts:564-566). */
export function voiceReplayCue(prompt: CastingPrompt, onEnd?: () => void): void {
  cancelSpeech();
  playVoiceLine('zy.again', { fallback: 'none', prompt: true, onEnd: () => sayCueWord(prompt, false, onEnd) });
}

export function stopCastVoice(): void {
  cancelSpeech();
}

/**
 * Whether the adult read-aloud line shows before anything plays: the device
 * has no Web Speech, or the prompt was made as a speech fallback. A failed
 * clip or voice later reports SPEECH_FALLBACK_EVENT with the cue text.
 */
export function readAloudAtOpen(prompt: Pick<CastingPrompt, 'speechFallback'>, speechAvailable = isSpeechAvailable()): boolean {
  return !speechAvailable || prompt.speechFallback;
}

/** Same match as the shipped note: the event's text is this cue's speechText (castView.ts:43-45). */
export function isFallbackForPrompt(prompt: Pick<CastingPrompt, 'cue'>, eventText: unknown): boolean {
  return typeof eventText === 'string' && !!prompt.cue.speechText && eventText === prompt.cue.speechText;
}
