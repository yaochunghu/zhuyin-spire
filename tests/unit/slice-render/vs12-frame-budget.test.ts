import { describe, expect, it } from 'vitest';
import {
  BOIL_INTERVAL_S, createFrameMonitor, GAP_MS, MIN_FPS, SLOW_BOIL_INTERVAL_S, WINDOW_MS,
} from '../../../src/slice/render/frameBudget';

/* VS-12 pencil frame-rate fallback: the monitor's state machine, fed fake rAF timestamps. */

/** Feed `ms` of frames at `fps` starting at `t`; returns the end time and every state seen. */
function run(monitor: ReturnType<typeof createFrameMonitor>, t: number, fps: number, ms: number) {
  const states: string[] = [];
  const end = t + ms;
  for (; t <= end; t += 1000 / fps) states.push(monitor.frame(t));
  return { t, states };
}

describe('pencil frame monitor', () => {
  it('keeps the proposed numbers in one place', () => {
    expect({ BOIL_INTERVAL_S, SLOW_BOIL_INTERVAL_S, MIN_FPS, WINDOW_MS, GAP_MS }).toEqual({
      BOIL_INTERVAL_S: 0.4, SLOW_BOIL_INTERVAL_S: 0.8, MIN_FPS: 24, WINDOW_MS: 2000, GAP_MS: 5000,
    });
  });

  it('stays on at a healthy frame rate, and just above the threshold', () => {
    const m = createFrameMonitor();
    let { t } = run(m, 0, 60, 10_000);
    expect(m.state).toBe('on');
    ({ t } = run(m, t, MIN_FPS + 1, 10_000));
    expect(m.state).toBe('on');
  });

  it('halves the boil after one slow window, then turns off after a second', () => {
    const m = createFrameMonitor();
    const first = run(m, 0, 15, WINDOW_MS + 100);
    expect(first.states.filter((s) => s === 'on').length).toBeGreaterThan(25);
    expect(m.state).toBe('slow');
    run(m, first.t, 15, WINDOW_MS + 100);
    expect(m.state).toBe('off');
  });

  it('steps down even when every frame is over a second long', () => {
    const m = createFrameMonitor();
    run(m, 0, 0.8, 4 * WINDOW_MS);
    expect(m.state).toBe('off');
  });

  it('recovers nothing: slow stays slow at a good rate, off stays off', () => {
    const m = createFrameMonitor();
    let { t } = run(m, 0, 10, WINDOW_MS + 100);
    expect(m.state).toBe('slow');
    ({ t } = run(m, t, 60, 10_000));
    expect(m.state).toBe('slow');
    ({ t } = run(m, t, 10, WINDOW_MS + 100));
    expect(m.state).toBe('off');
    run(m, t, 60, 10_000);
    expect(m.state).toBe('off');
  });

  it('needs a sustained window: one long frame among fast ones does not step down', () => {
    const m = createFrameMonitor();
    let { t } = run(m, 0, 60, 500);
    t += 400; // a 400 ms hitch (under the gap) inside a 60 fps window
    run(m, t, 60, 5000);
    expect(m.state).toBe('on');
  });

  it('treats a gap (hidden tab, other screen) as a new window, not a slow frame', () => {
    const m = createFrameMonitor();
    let { t } = run(m, 0, 60, 1000);
    for (let i = 0; i < 5; i++) { t += GAP_MS + 1; m.frame(t); }
    expect(m.state).toBe('on');
  });

  it('pause() drops a partial window so frames from before the pause do not count', () => {
    const m = createFrameMonitor();
    const { t } = run(m, 0, 10, WINDOW_MS - 300);
    m.pause();
    run(m, t + 5, 60, WINDOW_MS + 100);
    expect(m.state).toBe('on');
  });

  it('ignores non-finite and backwards timestamps', () => {
    const m = createFrameMonitor({ windowMs: 100, minFps: 1000 });
    expect(m.frame(Number.NaN)).toBe('on');
    m.frame(50);
    m.frame(10);
    m.frame(20);
    expect(m.state).toBe('on');
    m.frame(130);
    expect(m.state).toBe('slow');
  });
});

describe('Rig boil interval', () => {
  class ElementMock {
    attributes: Record<string, string> = {}; children: ElementMock[] = []; dataset: Record<string, string> = {}; textContent = '';
    style = { setProperty: (k: string, v: string) => { this.attributes[k] = v; } };
    constructor(public tagName: string) {}
    setAttribute(k: string, v: string) { this.attributes[k] = v; }
    append(...nodes: ElementMock[]) { for (const n of nodes) { this.children = this.children.filter((x) => x !== n); this.children.push(n); } }
    replaceChildren() { this.children = []; }
    remove() {}
  }
  const paths = (el: ElementMock): string => [el, ...el.children].map((c) => (c === el ? c.attributes.d ?? '' : paths(c))).join('|');

  it('re-draws every 0.4 s by default and every 0.8 s once slowed', async () => {
    Object.assign(globalThis, { SVGElement: ElementMock, document: { createElementNS: (_: string, name: string) => new ElementMock(name) } });
    const { createRig } = await import('../../../src/slice/render');
    const hero = (await import('../../../src/slice/render/recipes/hero.json')).default;
    const redraws = (slow: boolean) => {
      const rig = createRig(hero, { pencil: 'on' });
      if (slow) rig.setBoilInterval(SLOW_BOIL_INTERVAL_S);
      const svg = rig.svg as unknown as ElementMock;
      let last = paths(svg);
      let count = 0;
      for (let ms = 0; ms <= 4000; ms += 50) {
        rig.tick(ms / 1000);
        const now = paths(svg);
        if (now !== last) count++;
        last = now;
      }
      return count;
    };
    expect(redraws(false)).toBe(10);
    expect(redraws(true)).toBe(5);
    expect(() => createRig(hero).setBoilInterval(0)).toThrow();
  });
});
