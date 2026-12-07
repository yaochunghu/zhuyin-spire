import type { Page } from '@playwright/test';

/** Wait until every finite CSS/Web animation on the page has finished. Infinite loops are left running. */
export async function waitForFiniteAnimations(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
        .map((animation) => animation.finished.catch(() => {})),
    );
  });
}
