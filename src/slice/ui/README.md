# Slice title, map, battle screens and cast panel (VS-04, VS-05, VS-06)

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

Chip parts are registered too. The VS-05 board renders them through
`createIntentChip`, which draws a multi-hit total only and never the N×M hint.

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

## Battle board (VS-05)

`screens.ts` shows the board whenever `run.phase === 'fight'`; `battle.ts` builds it,
`battleModel.ts` holds the pure parts (bindings, sizing, chips, card faces), and
`battle.css` lays it out. The board reads only the VS-03 `SliceRun`
(`run.combat`, `run.prompt`) and changes it only through `run.ts`: `playCard`,
`answerCast`, `endTurn`. After every action it calls `saveSliceRun` and rebuilds
the DOM from run state. UI-only state (picked target, tapped tokens, the last cast
feedback line, whether the restart notice was seen) lives in the screen closure;
it is never saved and never decides an outcome. When the phase becomes `reward` or
`end`, the VS-09 screens below take over.

Layout: header (encounter name, 生命, 回到標題), board (hero left, enemies right,
feet on one ground line), and a bottom row with the hand and 能量 + 結束回合.
Each enemy is a button (picks the attack target, `aria-pressed`) with its intent
chips, HP and Block as text. Tab order is header → enemies → hand → 結束回合; arrow
keys move within the enemy row, the hand and the cast token bank. The hand scrolls
inside its own box on short landscape screens and wraps on narrow portrait.

**Art packs.** `render/artTree.ts` draws VS-A02 card frames, the VS-A03 hero
`hero.rurik` and the VS-A04 monsters, each against its own `parts.json`: the packs
reuse part ids (`group`, `mouthO`, `shadow`, `eye`...) with different shapes, and
several also exist as demo parts in `parts.ts`, so they are never merged into the
global `PARTS`. Semantics follow Art's preview (VS-A04 `preview.html`): node
transform `translate(at) rotate(angle) scale(sx sy)`; part art first, then
children by z (stable); pose `angle/scale/scaleX/scaleY/part/visible/params`
replace, `x/y` add to `at`; the root is translated to `anchor.foot`; `idle` sine
loops add to the posed value. `states`, `control`, `aliases`, `notes` are ignored.
`primitives.ts` gained the `arc` and `shape` ops. `hero.accent` is accepted only in
`hero.rurik`. The copied JSON is hash-checked in `tests/unit/slice-render/vs05.test.ts`.

**Sizing.** Body height on the board is `size.board` CSS px: fodder (slime, bat,
rock) 96, boss (guardian) 160, hero 112; the svg is the whole recipe viewBox at
`viewBox height × board / designBodyH`, its foot anchor on the bottom centre of a
body-sized box. One shared `--board-scale` (from a ResizeObserver, 0.3 to 1.5)
fits the board to the free space, growing or shrinking everyone alike, so the boss
stays ~1.67× fodder. In narrow portrait the board stacks (`--board-stack: 1`):
the hero gets its own row and the enemies a full-width row below, with 14px stats
and tighter padding and gaps, and the scale is solved for both rows together, so
three slimes fit 390×844 at ~0.8 instead of the 0.3 floor. Hand cards are sized so the effect line is at least 11 CSS px
at 1280×720 and 1024×768, and at least 9 px on the phone sizes.

**Bindings.** `slimeWeak` → `monster.slime`, `bat` → `monster.bat`, `rock` →
`monster.rock`, `boss1` and the `boss` node → `monster.guardian`; unknown ids fall
back to the slime. Poses: idle; `defeated` for a downed enemy (it stays on the
board); the boss holds `bigHit` while its current chip is heavy. Enemy hurt and
defeated states are played (VS-08, below); the hero's attack/hurt are not played yet. Idle loops run on requestAnimationFrame and freeze
under reduced motion (the setting's `reduced-motion` mode or the device query).

**Intents.** One chip per action from `intentForUnit`: attack/heavy/multi show
`intentTotalDamage(intent, weak)` (the total the hero is hit for, as the shipped
board and `playerHandler` compute it), block shows the block amount, and a summon
step adds a summon chip with no number. Chip labels reuse `intentTotalLabel`. No
N×M anywhere; the chip `hint` slot is never drawn.

**Cards.** Frame by the slice list (VS-A02 §8): bo/po/he/ge/te attack, mo/ke block,
le skill. Slots get live `<text data-glyph>`: cost, type word (shipped 攻擊 / 防守 /
技能), 注音, and the shipped description as the effect line. The art window is empty.

**Cast panel.** The VS-06 panel below (it replaced the VS-05 stub).

**Reload.** `loadSliceRun` restarts a saved fight (`run.restartedFight`); the board
then shows 這一場重新開始了 until the first action.

Strings: the one new kid-facing string is `NEW_VS05_STRINGS`; reused ones are in
`REUSED_VS05`, each with its shipped file:line (a unit test checks them).

## Cast panel (VS-06)

Modules:

- `castPanel.ts`: the dialog. Opened by `battle.ts` whenever `run.prompt` is set
  (every card play: `playCard` always makes a prompt, AC5). Reads and writes the
  run only through `answerCastOutcome` and `useHint`, then the host's `persist`
  (`saveSliceRun`). Closure-only state: tapped tokens, FX phase, read-aloud shown,
  speaker pose. `role="dialog"`, `aria-modal`, the board behind is `inert`; no
  close, skip or Escape (the slice has no debug flag).
- `castModel.ts`: pure helpers: VS-A06 recipe bindings (own part table, params
  `merge`), `tokenKind` (21 聲母 list; tones as shipped; the rest 韻母),
  `showPicture` (recognize only, as castView.ts:315-334), slot offsets/roles,
  `fxFrame` keyframe tweening, `aimWrongFx`.
- `castVoice.ts`: 老師. Mirrors voiceDirector.ts (`cueWordVoiceKey`, `sayCueWord`,
  `voiceCastOpen`, `voiceReplayCue`) on top of `game/voice.ts`, `game/speech.ts`
  and `game/phraseClipLookup.ts` only; voiceDirector, castView, state and runtime
  are never imported (a unit test walks the import graph). Mute and volume are
  voice.ts's own.
- `cast.css`: layout. Two columns in landscape (speaker, picture, 💡 | kid line,
  slots, bank, controls), one column on narrow portrait. Never scrolls.
- `../run/castBank.ts`: the G1 bank.

VS-A06 wiring: every control is a real `<button>` (aria-label set) sized to the
recipe's `hitTarget.box`; the face SVG sits behind it and may reach past it
(shadow, halo). `--k` = CSS px per viewBox unit: tokens 56px face (48px on short
screens), primary controls 64px (speaker, 💡, 再算一次; ⌫ 🗑️ ✓ and 繼續 ▶ are
plain slice buttons ≥ 64px). Glyphs, the word, the read-aloud line and labels are
live HTML text on the slot boxes. Token poses idle / pressed (pointer down) /
selected (tapped, gold, `ink.onPrimary` text, 2 units lower) / hint (the next
correct token after 💡). Tone glyphs use one size, `min(32px, 32 units)`, in every
state, in a CJK font stack (Noto Sans CJK TC first), so ˇ is U+02C7, never V;
weight 600 (tokens and filled answer slots; initials/finals stay 700), and in
tokens the ink drops `TONE_GLYPH_NUDGE` (+5 units) because tone marks sit high in
the em box. Filled answer slots use the same +5 as padding, except ˙, which has no
padding nudge so it sits at the optical center.

Flow:

1. Open: speaker plays the shipped frame (`zy.recognize` / `zy.listen` /
   `zy.listenHard`, `fallback: 'none'`), then the word's batch-3 clip (Web Speech
   of the word if the clip fails; listen modes read it twice). 🔊 = 再聽一次.
2. Picture frame (emoji + word) only in recognize; listen modes show 👂 拼注音.
3. Read-aloud fallback: the speaker turns `unavailable` and its `readAloud` slot
   shows 請大人念：「word」 (castView.ts:54 wording) when Web Speech is missing,
   the prompt is a `speechFallback` prompt, or speech.ts fires
   `zhuyin-speech-fallback` with this cue's speechText.
4. Tap tokens into the 拼寫區 slots (an empty slot is a dashed outline with no
   glyph or fill, aria-label 空格; a filled one is solid on the prompt-box fill); ⌫ 倒退, 🗑️ 清空, ✓ 送出 (enabled once every
   slot is filled; no auto-submit, no timer).
5. 💡 家長協助（顯示完整拼法，本場一次）: `useHint` once per fight; shows 答案：spelling,
   lights the next token; then 家長協助已用完 and the bulb `off`.
6. Right: `data-fx="right"`, fx.right keyframes (620 ms), then `finished` →
   the board re-renders (the run changed at once; the board waits).
7. Wrong: card and Energy already spent (fizzle). `data-fx="wrong"`, fx.wrong
   (700 ms) turned so its arrowhead points at the slots, which now show the right
   answer under 💡 正確答案; the word is spoken again. Then `data-fx="done"` and
   繼續 ▶ (focused; waits for a tap). No retry for 注音.
8. Reduced motion: both FX draw their `static` pose (right holds 500 ms).

G1 bank (`castBank.ts`): correct tokens + `preferences.distractorCount`
distractors, first the confusable partners of the correct tokens, then other
symbols of the END_STATE table (same pairs as childModel PAIRS; ˊ/ˇ are its only
tones, and at most 2 tone distractors anyway), no duplicates, tones last.
`playCard` builds it with the same cast-stream rng right after the shipped
provider, and sets both `choiceTokens` and `symbolBank`.

再算一次 hook: `answerCastOutcome` returns `'retry'` only for a wrong math prompt
that is not already the retry, had no 💡, while `combat.mathRetryUsed` is false
(shipped state.ts:1318-1340); nothing is spent and the prompt gets `retry: true`.
`answerCast` stays the boolean wrapper. The panel shows the VS-A06 再算一次 button
only after a `'retry'`, so never with today's 注音-only slice. VS-14 adds the math
panel itself (three cast.choice options, math voice, 再數數看 line, question art).

Strings: `NEW_VS06_STRINGS` is empty; reused ones are in `REUSED_VS06` with their
shipped file:line (a unit test checks them).

## Reward, rest, endings (VS-09)

`screens.ts` shows the map for phase `map`, the board for `fight`, and
`endings.ts` (`rewardView`, `restView`, `endView`, laid out by `endings.css`) for
`reward`, `rest` and `end`. The views read the run only through `endModel.ts`
(`rewardChoices`, `restHealText`, `endScreenModel`) and change nothing; the
`screens.ts` click handler calls `pickReward` / `rest` / a fresh run, saves with
`saveSliceRun` and shows the next screen. Each screen focuses its `h2`
(`data-screen-heading`) on entry. No map is drawn on these screens.

- **Reward** (`data-screen="reward"`): h2 🎉 選一張, 生命 as on the map, the three
  offered cards as `<button data-reward="<cardId>">` with the hand's VS-A02 face
  (`cardArt.ts` `cardSvg`, shared with `battle.ts`; `defFace(defId)` in
  `battleModel.ts` gives the printed cost) and the hand's gate-aware
  `aria-label`, then 先不要 (`data-reward="skip"`) and 回到標題. Tab: cards, then
  先不要; arrow keys move between cards. After the boss the same screen is the
  keepsake pick (`isKeepsakePick`); picking or skipping ends the run with the win.
- **Rest** (`data-screen="rest"`): h2 休息, 生命, the VS-A08 `campfire` recipe with
  the heal string as live SVG `<text data-glyph data-slot="heal">` in the recipe's
  heal slot. `restHealText` shows what rest really restores: 40% of max 生命 capped
  at the missing 生命 (of 40: `+16` at 10, `+5` at 35, `+0` at full), and 休息一下，把心補回來 (`data-action="rest"`). The flame
  breathes per `recipe.idle`; under reduced motion it is `still()`; the loop stops
  when the screen is left.
- **End** (`data-screen="end"`, `data-ending="win|faint"`): the VS-A08 `end.screen`
  recipe in pose `cheer` / `faint`, with the VS-A03 hero (`idle` / `faint`) as a
  nested `<svg class="slice-end-hero">` at the hero slot `[70,40,260,200]` with the
  hero's 260×210 viewBox (`xMidYMid meet`: uniform scale; renderArt already moved the
  root to `anchor.foot`). The message (好棒！ / 休息一下) is the screen's one `h2`,
  placed over the message slot like the title's start label (`cqw` font, 32 of 360).
  Win with a keepsake shows its card face (`role="img"`, the card's label; no
  caption). The gifts column reads, top down: the 今天的音 heading, the praise,
  then the stickers (and keepsake), when there is at least one sticker. Heading
  (`<p class="slice-end-heading" data-end="heading">`): `stickerLabel` as
  live ink text in the gifts column (VS-A08 rev1 `layout.end` heading slot), not in
  the end art or on a sticker, a fixed 14 px CSS / 700 (a `p`: the message stays
  the one `h2`). When there are no stickers, the heading is omitted and the praise line stands alone. Praise (`<p data-end="praise">`, both endings, same rule): live
  ink text, not the heading, ≥ 16 px (20 px, 18 px on short landscape), directly
  before the gifts box: 你認得了 followed by the sticker symbols, or 下次再一起認注音
  when there are none (the line still shows). Stickers: one VS-A08 rev1
  `sticker.frame` (160×164) per symbol in `endScreenModel(run).stickers`,
  deduplicated and sorted in 注音 order (ㄅ ㄆ ㄇ … ㄏ), the same order as the
  praise (`role="list"` labelled 今天的音; each `role="listitem"` labelled by its
  symbol only; the only text on a sticker is the live 注音 in the glyph slot
  `[30,32,100,100]`, no per-sticker label); no row when the list is empty. The
  gifts box takes the column's free height but packs its content to the top, so
  heading, praise and stickers stay one tight stack (the column gap) and spare
  space falls below the stickers, closed or open. `fitGifts` picks the card size
  and sticker grid (side by side or stacked) so up to 8 stickers fit with no
  overflow; a ResizeObserver refits it when the adult line opens. Buttons:
  再玩一次 (`data-action="play-again"`: a new seed, as 新遊戲, straight to the map)
  and 回到標題. Under them, the adult line: a native `<details data-end="adult">`,
  closed by default, `<summary>` 給大人看 (the ≥ 48×44 hit target, keyboard
  native), opening to one `--r-ink-soft` line 答對 r 題，答錯 w 題，認得 n 個音
  (`endScreenModel(run).adult`: r and w summed from `run.history`, n = sticker
  count). Those are the only numbers on the child's view besides the keepsake
  card's printed cost. Both states are static; no HP.

Layout: one screen, no page scroll, also with the adult line open. Landscape
puts the end art beside the praise, gifts, buttons and adult line; portrait
stacks them. At 640×360 the end art is ~280 px wide; with 8 stickers the gifts
box (~210 px tall, ~187 px with the adult line open) holds a ~104 px keepsake
card beside a 4×2 grid of ~52 px stickers (width-bound, so the same open or
closed). At 390×844 the art is ~300 px wide
above the praise, the card and a 3-column sticker grid. Narrow portrait reward
stacks the three cards.

Tests: `tests/unit/slice-run/vs09.test.ts` (models, G5, both endings, string cites);
`tests/e2e/slice-vs09.spec.ts`: the full loop to the win ending through the UI
(fights, three rewards with pick/skip/keyboard pick, rest, boss with 99 生命 set in
`fightStart` only, keepsake, end with praise, 注音-ordered stickers and the adult
counts from the saved run, 再玩一次), the faint ending after fight 1 was won in the
UI (stickers, praise, counts) and with zero correct (下次再一起認注音, no heading, no row,
0 counts), no digits outside 給大人看, the capped rest heal at full / 35 / 10 生命
(and rest heals by exactly it), reload resume at reward and rest (AC4), AC6 text on
every screen, layout (incl. praise ≥ 16 px on one line, the 14 px 今天的音 heading, heading → praise → gifts with no empty band, no per-sticker label) and the 48×44 rule
(buttons and the summary) on reward, rest (35 生命), end-win (8 stickers),
end-faint (stickers) and end-zero, each end state closed and open, at five sizes
in light and dark, the campfire idle and its reduced-motion hold, and `SHOTS_DIR`
screenshots (`<state>-<w>x<h>-<theme>.png`, states reward, rest (35 生命, `+5`),
end-win, end-win-adult (opened), end-faint, end-zero (opened), restart).

Gaps: no cheer
pose for the hero (Lead: idle for the slice). The end screen cannot be resumed
after a reload (`canContinue` is false at `end`; the title shows 開始爬塔).

## Normal fights and fork (VS-07)

The map routes the opening pair to 蝠與黏液 or 石怪小隊, then to 史萊姆小隊. The
normal enemies use the VS-A04 bat, rock and slime recipes on the VS-05/06 board.
After the fork, `branchTaken` marks the chosen node 完成 and the other 沒走.
VS-07 unit tests cover both paths, seeded replay through save/load and intent
resolution; browser tests cover play, targeting, map state and board sizes in both
themes. Reward, rest and end are VS-09; boss behavior is VS-08.

## Boss (VS-08)

Step 5 is 塔守護獸 (`boss1`, 42 生命) on the same board, drawn with the VS-A04
`monster.guardian` recipe. The pattern is the shipped one, unchanged: 6, guard 8,
multi 3×2 (shown as the total 6); at 21 or below the next chip is the phase-enter
guard 8, then heavy 10, guard 6 + summon 軟軟史萊姆, multi 2×3, 7. Pure helpers are
in `battleModel.ts` (`enemyHpSnapshot`, `hurtEnemyIds`, `defeatedBoss`,
`bossPhase`, `enemyPose`); `battle.ts` wires them.

- **Tell.** The tell is the current intent chip (VS-A05; heavy 10) together with the
  held `bigHit` pose. Both show for the whole player turn before the heavy hit lands.
  No tell icon is drawn on the monster.
- **Hurt.** When the cast panel opens (or before 結束回合), `battle.ts` keeps each
  enemy's 生命. After the action resolves, every living enemy that lost 生命 plays the
  recipe's `hurt` state (520 ms: held pose → hurt by 120 ms, ease-out, held until
  520), then goes back to its held pose (idle or bigHit). The recipe's first keyframe
  is `idle`. The board starts the flinch from the pose on screen instead, so a boss
  holding `bigHit` does not jump. An enemy downed by the action plays `defeated`
  (800 ms: hurt → defeated) instead. Tweening reuses the cast panel's `fxFrame`,
  `poseTransforms` and `lerpXf` (`castModel.ts`; `ease-in` was added for the
  defeated state). Under reduced motion the static pose shows for the same 520 ms.
  The svg is absolutely placed and takes no pointer events, so a pose never moves
  the layout or a hit box. It never decides an outcome. All four monster recipes have
  both states.
- **Defeated board.** When the boss fight is won, `run.ts` moves to `reward` at
  once (the combat stays on the run until `pickReward`). If `defeatedBoss(run)` is
  set, the board stays up: the boss sits in `defeated`, no chips, the hand is disabled,
  and 結束回合 is replaced by 繼續 ▶ (`REUSED_VS06.continue`,
  `data-battle="continue"`, focused). That button calls `host.leftFight()` and
  shows the reward screen (VS-09). The hold exists only in the UI.
  A reload in `reward` shows the reward screen as before. Normal fights still go
  straight to reward.
- **Summon.** The slime joins the row after the guard + summon step (its chip shows
  the turn before). The shared `--board-scale` fits boss (160) + slime (96). Measured
  scales: 640×360 0.41 for the boss alone and for boss + slime; 390×844 0.93 for the
  boss alone and 0.95 for boss + slime; 1280×720 1.5 (the cap). No CSS change was
  needed.

Data attributes: the boss's `.slice-enemy` has `data-boss="true"` and `data-phase`
(`bossPhase`: 1, or 2 once the phase-enter step has resolved). Every enemy column has
`data-pose` (the held pose) and `data-hurt="true"` while the hurt state plays. The svg's
own `data-pose` is the pose drawn right now. The defeated board's `<main>` has
`data-defeated="true"`.

Tests: `tests/unit/slice-run/vs08.test.ts` (pattern vs the engine, tells vs
resolution, helpers, save/load). `tests/e2e/slice-vs08.spec.ts` reaches the boss
through `run.ts`/`save.ts` (the hero gets 99 生命 in `fightStart`) and plays the
whole fight in the UI. It checks the opening, chip vs resolution every turn, the
bigHit pose exactly while heavy 10 shows, the shield, phase 2, the summon, hurt and
back, the defeated board and 繼續 ▶ → the reward screen. It also checks layout and the
48×44 rule for phase1 / shield / bighit / summon / hurt / defeated at five sizes in
light and dark. The hurt state is frozen with `page.clock` while it is measured. The
screenshot test (`SHOTS_DIR`) writes `<state>-<w>x<h>-<theme>.png` at 640×360 and
390×844.

Gaps: `data-phase` turns 2 one turn after the guard 8 phase-enter chip shows, because
the engine sets `unit.phase` when that step resolves. There is no 下回合 next-intent
preview and no hero attack/hurt animation. A downed enemy (a disabled button) is
still faded by the shipped `button:disabled` style, as in VS-05.


### VS-14 琉 math (flagged)

`?slice=1&slice.ryuu=1` starts the 琉 pool without a hero picker. The stage
flag is off by default and has a separate `zhuyin-spire-slice-ryuu-run-v1`
save. The pool, audited grade-one math cells, and constrained generator live
under `src/slice/run/`. The generator reuses the shipped math families while
restricting content to the slice's T1–T2 ranges. 看準一指 is held out: its
three comparison answers cannot meet G2's eight-answer-key requirement.
The cast uses the VS-A06 choice and 再算一次 faces; the existing combat retry
is once per fight. VS-15/16 own the star counter, hero art, and hero picker.
