import type { Page } from '@playwright/test';

/**
 * Wait until every finite, document-timeline animation has finished.
 * Infinite loops are left running. Scroll-driven or otherwise unbounded
 * animations (for example relicScrollHint on a phone relic strip) are
 * skipped: their `finished` promise never settles, which previously
 * hung page.evaluate until the test timeout.
 */
export async function waitForFiniteAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const isFiniteDocumentAnimation = (animation: Animation): boolean => {
      if (animation.playState !== 'running' && animation.playState !== 'pending') return false;
      if (animation.timeline && animation.timeline.constructor.name !== 'DocumentTimeline') {
        return false;
      }
      const timing = animation.effect?.getComputedTiming();
      if (!timing) return false;
      const { iterations, duration, endTime } = timing;
      if (iterations === Infinity || !Number.isFinite(Number(iterations))) return false;
      if (typeof duration !== 'number' || !Number.isFinite(duration)) return false;
      if (typeof endTime !== 'number' || !Number.isFinite(endTime)) return false;
      return true;
    };

    await Promise.all(
      document
        .getAnimations()
        .filter(isFiniteDocumentAnimation)
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
}
