# Slice playtest report

Filled by `npm run playtest:slice` (see [README.md](./README.md)). Keep each double-brace
placeholder exactly as written; the script replaces each one. Do not hand-edit a filled copy
to change a result.

## Run

| Field | Value |
|---|---|
| Date (Asia/Taipei) | {{run.date}} |
| Game version | {{build.version}} |
| Commit | {{build.commit}} |
| Build | {{build.kind}} |
| URL | {{run.url}} |
| Browser | {{run.browser}} |
| Viewport | {{run.viewport}} |
| Theme | {{run.theme}} |
| Seed | {{run.seed}} |
| Wall time | {{run.wallTime}} |

## Result

{{summary}}

Result words: **PASS** (the script checked it and it held), **FAIL** (the script checked it and it
did not; the note says what it saw), **UNSURE** (the script saw something it cannot judge),
**NOT RUN** (this kit does not check it; the note names the CI test or the person who does).

## Acceptance criteria (VERTICAL_SLICE_SPEC §3.1)

| # | Criterion | Checked by | Result | Notes |
|---|---|---|---|---|
| AC1 | Flag off = shipped game unchanged; title has no slice link | agent | {{AC1.result}} | {{AC1.notes}} |
| AC2 | Run completes: 3 normal fights, the boss, 1 rest, 1+ card reward; both endings reachable | agent | {{AC2.result}} | {{AC2.notes}} |
| AC3 | Deterministic: same seed and choices give the same enemies, intents, hands, rewards and cast prompts, also after reloads and a fresh page boot | agent | {{AC3.result}} | {{AC3.notes}} |
| AC4 | Resume at map, reward and rest; a mid-fight reload restarts the fight and says so | agent | {{AC4.result}} | {{AC4.notes}} |
| AC5 | Cast rules: a wrong cast spends the card and Energy and reveals the answer; no 注音 retry; no timer; no skip | agent | {{AC5.result}} | {{AC5.notes}} |
| AC6 | Child copy: no percent, grade label, "Run over", 死, 失敗 or pinyin; Traditional characters only | agent | {{AC6.result}} | {{AC6.notes}} |
| AC7 | Both themes, all screens: no overlap or horizontal overflow at the five sizes | agent (this run's viewport and theme) + CI | {{AC7.result}} | {{AC7.notes}} |
| AC8 | Contrast: every text and role pair meets the role table in both themes | CI | {{AC8.result}} | {{AC8.notes}} |
| AC9 | Glyphs crisp: no filter, no pencil, same font in both themes | CI | {{AC9.result}} | {{AC9.notes}} |
| AC10 | Pencil and theme are independent; reduced motion stops the boil | CI | {{AC10.result}} | {{AC10.notes}} |
| AC11 | Setting switches live, persists after reload, follows the device | CI | {{AC11.result}} | {{AC11.notes}} |
| AC12 | A whole run can be completed by keyboard; every control has a label | QA | {{AC12.result}} | {{AC12.notes}} |
| AC13 | Privacy and size: no third-party request; keys start with `zhuyin-spire-slice-`; bundle size reported | agent | {{AC13.result}} | {{AC13.notes}} |
| AC14 | Frame rate proxy on a 4x CPU-throttled Chromium | CI | {{AC14.result}} | {{AC14.notes}} |

## Content gates (VERTICAL_SLICE_SPEC §3.4)

| # | Gate | Checked by | Result | Notes |
|---|---|---|---|---|
| G1 | 注音: prompt words, emoji, spelling, coverage, distractors | CI | {{G1.result}} | {{G1.notes}} |
| G2 | Math (stage 2, with 琉) | not in the slice yet | {{G2.result}} | {{G2.notes}} |
| G3 | Copy: one idea per screen, no 拼音 as the aid, frozen sticker lines | CI | {{G3.result}} | {{G3.notes}} |
| G4 | Audio: every cast has a clip or the read-aloud fallback; mute stays mute | CI | {{G4.result}} | {{G4.notes}} |
| G5 | Reward rule: no offer has more than one unseen symbol | CI | {{G5.result}} | {{G5.notes}} |
| G6 | Monster and boss art: not scary, not a copy of another work | QA, once at Art handoff | {{G6.result}} | {{G6.notes}} |

## Script steps

One line per step of the slice run ([PLAYTEST_SCRIPT.md](./PLAYTEST_SCRIPT.md)).

{{steps}}

## Runs

{{runs}}

## Findings

{{findings}}

## Screenshots

{{screenshots}}
