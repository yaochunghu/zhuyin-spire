# Slice playtest script: one run, agent or QA

The steps of one full slice run, in the order the game shows them. `npm run playtest:slice`
([scripts/playtest-slice.mjs](../../../scripts/playtest-slice.mjs)) follows them in a browser and fills
[REPORT_TEMPLATE.md](./REPORT_TEMPLATE.md). A person from QA can follow the same steps by hand.

**This is not a family playtest.** It is a checking script for an agent or for QA. No child,
parent read-aloud or session script is part of it. A family script waits until Yao asks for one.

All on-screen words below are quoted from the game as it ships. This kit adds no new
words for children.

## Before you start

- Use a **production build** (`npm run build`, then serve `dist/`). A debug build or the dev
  server does not count for the report. The script checks that no debug tools are on the page.
- Open the game with the slice flag, for example `http://127.0.0.1:<port>/zhuyin-spire/?slice=1&seed=7`.
  Ways to turn the flag on are in the [README](../../../README.md#vertical-slice-flag-testing-only).
- `seed=7` makes the run repeatable. The same seed and the same choices give the same enemies,
  hands, rewards and prompts.
- Start with empty browser storage for this site, so no earlier run is picked up.

## The run

Each step has a short **look for** list. Anything that is off goes in the report under Findings.

1. **Title.** The title screen shows 注音之塔 and the button 開始爬塔. Look for: no overlap, no
   English or pinyin, theme settings reachable, no link to anything else. Press 開始爬塔.
2. **Map.** Five steps in a fixed order with one fork. Look for: the first node is the only
   one you can pick (史萊姆雙人組); later nodes read as locked (未解鎖). State is shown by a
   word and a shape, not by colour alone. Pick 史萊姆雙人組.
3. **Fight 1 (史萊姆雙人組).** Play cards. Every card play opens the cast panel and asks a 注音
   question; the answer is spelled from the choices and sent with the submit button.
   - Look for: the cast panel opens for every card; no timer; no skip button.
   - Once, answer **wrongly** on purpose. Look for: the card and its Energy are spent, the right
     answer is shown (💡 正確答案), there is no second try, and the fight goes on after 繼續 ▶.
   - Win the fight by answering the other casts correctly.
4. **Reward.** After the fight the screen offers 🎉 選一張 (three cards) and 先不要.
   Take one card on this first reward. Look for: no more than one symbol the child has not
   seen in the three cards offered.
5. **Map again, the fork.** Two nodes at the second step: 蝠與黏液 and 石怪小隊. Look for: both
   can be picked, the other one reads 沒走 once you have gone. Pick 蝠與黏液 for the win run and
   石怪小隊 for the faint run.
6. **Normal fights.** Fight the fork pack, take or skip the reward, then fight 史萊姆小隊
   (the third normal fight). Look for: intents stay readable, the end-turn button 結束回合
   works, the hand refills.
7. **Rest.** The fourth step is the rest node. The button reads 休息一下，把心補回來. Look for:
   生命 goes up by the shipped rest amount and no more than the maximum.
8. **Boss (塔守護獸).** Fight the boss. When it falls the board stays until 繼續 ▶ is pressed.
   Look for: nothing frightening, a clear win state.
9. **Boss reward (keepsake).** Take the keepsake or 先不要. Look for: the end screen follows.
10. **End screen, win.** Look for: the hero cheers, 好棒！ is shown, the row 今天的音 holds one
    sticker per symbol answered right at least once, a praise line starting 你認得了 (or
    下次再一起認注音 when none), the collapsed 給大人看 line with counts, and 再玩一次. No
    percent, grade or score anywhere.
11. **End screen, faint.** In a second run answer wrongly and end turns until 生命 reaches 0.
    Look for: the same layout as the win, the hero fainted, the words 休息一下, never "Run
    over" or 死, then 再玩一次.
12. **Resume and determinism.** In a third run with the same seed and choices as the win run,
    reload the page at the map, at the reward, at the rest and in the middle of a fight, each
    time continuing with 繼續爬塔. Look for: the run resumes where it was; the mid-fight reload
    restarts that fight and the board says 這一場重新開始了; the enemies, hands, rewards and
    prompts match the win run.

Not part of a run, but checked by the same report:

- **Flag off.** Open the site without the flag. The shipped title shows no slice link and no
  slice code is requested.
- **Privacy.** Over the whole session no request leaves the site's own origin, and every
  storage key the slice writes starts with `zhuyin-spire-slice-`.

## What the agent run does and does not do

The script reads the right answer from the slice's own saved run (`localStorage`,
key `zhuyin-spire-slice-run-v1`, field `prompt.answerTokens`). That is the game's normal save
and exists in a production build; the script adds no hook and no debug panel. A real child
does not do this, so the agent run says nothing about how hard the questions are. Difficulty,
how long a run feels and whether it is fun are for people.

Wall time in the report is the script's speed. It is not the "12 minutes for a child" in AC2.
