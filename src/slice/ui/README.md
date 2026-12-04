# Slice title and map screens (VS-04)

Behind the slice flag only (`?slice=1`). `screens.ts` renders the title and the map
into `#slice-root`; `shell/main.ts` wires settings, theme and the hero rig. Every
new kid-facing string is in `strings.ts`. Colours come only from `--r-*` roles.
`?seed=<digits>` (flag on only) fixes the seed of a new run, for tests.

## Slots (`slots.ts`)

**Title mark (VS-A08): wired.** `createTitleMark()` builds Art's `title.mark` recipe
(`render/recipes/title.{mark,parts,layout}.json`, copied from
`art/slice/VS-A08/`; their sha256 are in the PR description) through the VS-02 rig
at css width 360 (viewBox 360x400, shrinks on short screens). The parts are
registered by `render/titleParts.ts`, a small interpreter of Art's declarative
primitives, so a rebuilt `parts.json` is a file copy. 注音之塔 is live SVG `<text>`
in the title slot `[52,210,256,60]`, never pencilled or filtered. The real
`<button>` sits over the start hit area `[60,302,240,72]`; its live label sits in the
label slot `[122,314,162,48]`. The label is the shipped title screen's own wording
(`REUSED_TITLE_LABELS` in `strings.ts`, from `src/ui/screens.ts`). The rig draws the
shapes with clean strokes (no pencil jitter), which Art's notes allow.

**Node icons (VS-A05): wired** (QA passed 2026-12-04). `renderNodeIcon` builds
Art's `node.{fight,rest,boss}` recipes (`render/recipes/node.*.json`, `parts.json`,
`layout.node.json`) through the VS-02 rig, viewBox `0 0 68 80`, body 40 at (34,42).
Poses `done` / `current` / `next` / `locked` come from the recipe. Skipped (沒走)
uses the locked pose without the padlock, plus the minus badge, so it does not
read as 完成 or 未解鎖. Colour is never the only state signal (`data-mark`:
`check`, `ring`+`pin`, `next`, `lock` + hatch, `skip`). An Art rev of the fight
icon and rest lantern is planned for VS-09 and is not wired here. Displayed width
is `--slice-node-icon`. The map connectors still use the (34,42)/20 body geometry.
The icon is `aria-hidden`; the button carries the label. Encounter names stay at
least 14px, or are hidden on short landscape with the name kept on the aria-label.

Chip parts are registered too. VS-04 does not render chips (fights are VS-05).
`createIntentChip` will draw a multi-hit total only; it never adds the N×M hint.

## Node states (`nodeState.ts`)

`deriveMapNodes(run)` reads only `phase`, `step`, `encounter` and `ending` from the
VS-03 `SliceRun`:

| Column vs `run.step` | State |
|---|---|
| before | done, except an untaken fork node (see `branchTaken`) which is skipped |
| after | locked |
| same, phase `map` | next (pickable; matches `availableChoices`) |
| same, phase `fight`/`reward` | `run.encounter` current, siblings locked |
| same, phase `rest` | rest node current |
| same, phase `end` | win: done, with the untaken fork node skipped; faint: `run.encounter` current |
| same, phase `title` | locked |

`branchTaken` on the slice run records the fork node the child picked, and is
persisted under `zhuyin-spire-slice-run-v1`. `chooseNode` sets it when the current
column has more than one node. Old saves that omit the field still load
(`branchTaken` becomes null); a passed fork column then shows both nodes as done,
because the branch cannot be recovered.

Each node shows its kind word, the shipped name (not for rest; at least 14px, or
hidden on short landscape screens with the name kept on the `aria-label`) and a
state word (完成 / 目前 / 可選 / 未解鎖 / 沒走). Only `next` nodes are in the Tab
order; others are `aria-disabled`. Arrow keys move between pickable nodes.

## Stubs until VS-05 / VS-09

Fight, reward and rest show a heading, one action and the read-only map:

- fight: 回到地圖 restores `run.fightStart`, the pre-fight snapshot VS-03 keeps.
  The fight itself is saved like the real game will be, so a reload reopens it.
- reward: 回到地圖 calls `pickReward(run, 'skip')`.
- rest: 休息 calls `rest(run)`.
- end: win line or `FAINT_TEXT`, and 回到標題.
