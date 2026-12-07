/**
 * VS-12 pencil frame-rate fallback (spec §2, "Pencil layer behaviour"): if the boil costs frames,
 * the boil rate drops first, then pencil switches itself off for the session, with no message to
 * the child. The caller feeds rAF timestamps only while the boil runs and applies the state.
 *
 * All numbers here are *proposed* (AC14's 24 fps is a proposal too) for Dev/QA to tune.
 */
export type PencilRuntime = 'on' | 'slow' | 'off';

/** Seconds between pencil re-draws: the normal boil, and the halved rate after step 1. */
export const BOIL_INTERVAL_S = 0.4;
export const SLOW_BOIL_INTERVAL_S = 0.8;
/** Proposed: a window averaging under 24 fps steps the pencil down. */
export const MIN_FPS = 24;
/** Proposed: about 2 s of frames make one judgement ("sustained"). */
export const WINDOW_MS = 2000;
/**
 * A gap this long is a paused page (debugger, suspended tab), not a slow frame: start the window
 * again. Hidden tabs are paused by the caller on visibilitychange; this only has to stay above a
 * real slow frame (about 1.2 s each at 50x CPU throttle, which must still step down).
 */
export const GAP_MS = 5000;

export interface FrameMonitor {
  readonly state: PencilRuntime;
  /** One rAF timestamp (ms) while the boil runs; returns the state after it. */
  frame(now: number): PencilRuntime;
  /** The boil stopped (screen left, reduced motion, pencil 關): the next frame starts a new window. */
  pause(): void;
}

export function createFrameMonitor(opts: { minFps?: number; windowMs?: number; gapMs?: number } = {}): FrameMonitor {
  const minFps = opts.minFps ?? MIN_FPS;
  const windowMs = opts.windowMs ?? WINDOW_MS;
  const gapMs = opts.gapMs ?? GAP_MS;
  let state: PencilRuntime = 'on';
  let start: number | null = null;
  let last: number | null = null;
  let frames = 0;
  return {
    get state() { return state; },
    frame(now: number) {
      if (state === 'off' || !Number.isFinite(now)) return state;
      if (last === null || start === null || now - last > gapMs || now < last) {
        start = last = now;
        frames = 0;
        return state;
      }
      last = now;
      frames++;
      const elapsed = now - start;
      if (elapsed >= windowMs) {
        if ((frames * 1000) / elapsed < minFps) state = state === 'on' ? 'slow' : 'off';
        start = now;
        frames = 0;
      }
      return state;
    },
    pause() { start = last = null; frames = 0; },
  };
}
