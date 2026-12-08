import { appendFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { checkG1 } from '../support/contentGates/g1Zhuyin';
import { checkG3 } from '../support/contentGates/g3Copy';
import { checkG4Audio, checkMuteSilent, checkNoOverlap } from '../support/contentGates/g4Audio';
import { checkG5 } from '../support/contentGates/g5Reward';
import { getRealData } from '../support/contentGates/realData';
import { CONFUSABLE_SYMBOLS } from '../../src/slice/run/castBank';
import { runVoiceScenarios } from '../support/contentGates/voiceHarness';

/** Print every violation with the gate, item, and failed rule. */
function formatViolations(violations: ReturnType<typeof checkG1>): string {
  return violations.map((violation) =>
    `${violation.gate} ${violation.item} [${violation.rule}]: ${violation.detail}`,
  ).join('\n');
}

/** Print the QA-only review list in stable symbol, word, and spelling order. */
function printManualReview(prompts: Awaited<ReturnType<typeof getRealData>>['prompts']): string {
  const unique = new Map<string, typeof prompts[number]>();
  for (const prompt of prompts) {
    const key = [prompt.symbol, prompt.word, prompt.emoji, prompt.spell].join('|');
    unique.set(key, prompt);
  }
  const rows = [...unique.values()].sort((a, b) =>
    a.symbol.localeCompare(b.symbol, 'zh-TW')
    || a.word.localeCompare(b.word, 'zh-TW')
    || a.spell.localeCompare(b.spell, 'zh-TW'),
  );
  const listing = rows.map((row) => `${row.symbol}\t${row.word}\t${row.emoji}\t${row.spell}`).join('\n');
  const section = `### G1 manual QA review\n\n\`\`\`text\n${listing}\n\`\`\`\n`;
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (summaryPath) appendFileSync(summaryPath, `\n${section}`);
  console.log(section);
  return listing;
}

describe('slice content gates', () => {
  it('passes the real slice data through G1 to G5', async () => {
    const real = await getRealData();
    printManualReview(real.prompts);
    console.log(`G5 edge cases: ${real.edges.join('; ')}`);
    const voiceEvents = await runVoiceScenarios(vi);
    const grouped = [
      checkG1(real.prompts, real.coverage, CONFUSABLE_SYMBOLS),
      checkG3(real.copy),
      checkG4Audio(real.audio),
      checkNoOverlap(voiceEvents),
      checkMuteSilent(voiceEvents),
      checkG5(real.offers),
    ];
    const violations = grouped.flat();
    if (violations.length) {
      const groups = ['G1', 'G3', 'G4', 'G5'];
      const report = groups.map((gate) => {
        const lines = violations.filter((violation) => violation.gate === gate);
        return lines.length ? `${gate}\n${formatViolations(lines)}` : '';
      }).filter(Boolean).join('\n\n');
      throw new Error(report);
    }
    expect(violations).toEqual([]);
  });
});
