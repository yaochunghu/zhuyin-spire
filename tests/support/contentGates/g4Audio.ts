import type { Violation } from './index';
import type { VoiceEvent } from './voiceHarness';

export interface AudioPrompt {
  item: string;
  clipKey: string | null;
  clipRegistered: boolean;
  clipFileExists: boolean;
  speechFallback: boolean;
  readAloudVisible: boolean;
  readAloudText: string;
}

/** Require a real clip or the visible adult read-aloud fallback for every cast. */
export function checkG4Audio(prompts: AudioPrompt[]): Violation[] {
  return prompts.flatMap((prompt) => {
    const hasClip = Boolean(prompt.clipKey && prompt.clipRegistered && prompt.clipFileExists);
    const hasFallback = prompt.speechFallback && prompt.readAloudVisible && prompt.readAloudText.trim().length > 0;
    if (hasClip || hasFallback) return [];
    return [{
      gate: 'G4',
      item: prompt.item,
      rule: 'registered clip or visible read-aloud fallback',
      detail: [
        `clip=${prompt.clipKey ?? 'none'}`,
        `registered=${prompt.clipRegistered}`,
        `fallback=${prompt.speechFallback}`,
        `visible=${prompt.readAloudVisible}`,
      ].join(' '),
    }];
  });
}

/** Reject overlapping clip or speech intervals from the real voice player. */
export function checkNoOverlap(events: VoiceEvent[]): Violation[] {
  const active = new Map<string, VoiceEvent>();
  const violations: Violation[] = [];
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    if (event.kind === 'mute') continue;
    const key = event.kind;
    if (event.action === 'start') {
      const other = [...active.values()][0];
      if (other) {
        violations.push({
          gate: 'G4',
          item: event.item,
          rule: 'no overlapping voice clips or speech',
          detail: `${other.item} active at ${event.at}ms`,
        });
      }
      active.set(key, event);
    } else {
      active.delete(key);
    }
  }
  return violations;
}

/** Reject any sound event inside a muted interval. */
export function checkMuteSilent(events: VoiceEvent[]): Violation[] {
  let muted = false;
  const violations: Violation[] = [];
  for (const event of [...events].sort((a, b) => a.at - b.at)) {
    if (event.kind === 'mute') {
      muted = event.action === 'on';
    } else if (muted && event.action === 'start') {
      violations.push({
        gate: 'G4',
        item: event.item,
        rule: 'mute stays silent',
        detail: `${event.kind} started at ${event.at}ms while muted`,
      });
    }
  }
  return violations;
}
