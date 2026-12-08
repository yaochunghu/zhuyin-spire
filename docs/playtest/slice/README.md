# Slice playtest kit

A checking kit for the vertical slice (`?slice=1`, flag notes in the
[README](../../../README.md#vertical-slice-flag-testing-only)). It is for an agent or for QA.
It is **not** a family playtest; that waits until Yao asks for one.

| File | What it is |
|---|---|
| [PLAYTEST_SCRIPT.md](./PLAYTEST_SCRIPT.md) | The steps of one slice run, title to both end screens |
| [REPORT_TEMPLATE.md](./REPORT_TEMPLATE.md) | One row per slice acceptance criterion (AC1–AC14) and content gate (G1–G6), with Result and Notes |
| `scripts/playtest-slice.mjs` | The agent run: plays the slice in a real browser and fills the template |
| `scripts/playtest-slice-lib.mjs` | Pure helpers for the script (template fill, copy scan, trace compare); unit-tested |

## Run it

```bash
npm run build                 # the report only counts for a production build
npm run playtest:slice        # serves dist/ on a free local port, plays, writes the report
```

Useful options (all optional):

```bash
npm run playtest:slice -- --seed 7 --viewport 1024x768 --theme dark --browser chromium
npm run playtest:slice -- --url http://127.0.0.1:4173/zhuyin-spire/   # a site that is already served
npm run playtest:slice -- --out /tmp/slice-report
```

The browsers come from `npm run test:setup`. Output goes to `test-results/playtest-slice/<time>/`
(git-ignored): `report.md` (the filled template), `report.json` (every result, the run
traces and the findings) and `screenshots/`. The exit code is 1 when any row is FAIL, else 0.

## What one run does

It plays three runs in fresh browser contexts with the same seed:

1. **win**: title, map, fight 1 (one deliberate wrong cast), reward, the fork, the other normal
   fights, rest, boss, keepsake, win end screen.
2. **faint**: the same start, the other side of the fork, then wrong answers until 生命 is 0,
   and the faint end screen.
3. **resume**: the win choices again, with a reload at the map, at the reward, at the rest and
   in the middle of a fight. Its trace must equal the win run's trace.

It also loads the site with the flag off and with the `zhuyin-spire-slice` storage flag.

## Reading the report

- **PASS / FAIL**: the script checked it. A FAIL note says what it saw.
- **UNSURE**: the script saw something it cannot judge.
- **NOT RUN**: this kit does not check that row; the note names the CI test or who does.
  Rows marked CI are covered by the Playwright and Vitest suites, not by this script.

The script reads the expected answer for each cast from the slice's own saved run in
`localStorage`, as the existing smoke test does, so it needs no debug build or hook. That also
means it says nothing about how hard the questions are for a child, how long a run feels, or
whether it is fun. Wall time in the report is the script's speed, not a child's.

## Changing the kit

Placeholders in the template (`{{AC2.result}}` and so on) are filled by name; a placeholder the
script does not know, or a result it did not fill, stops the script. If you add a row to the
template, add its result to the script, and `tests/unit/playtest-slice.test.ts` will tell you
if you forgot.
