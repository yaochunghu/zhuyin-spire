# 注音之塔 · Zhuyin Spire

A browser deckbuilder for **first graders (ages 5–7)** inspired by *Slay the Spire*: climb a colorful tower with **注音符號** spell cards.  
Recognize or **listen** for the correct 注音 to cast. **Wrong answer = fizzle** (energy spent). **HP → 0 ends the run.**

**Version:** 0.4.12 in `package.json` · **Stack:** Vite + TypeScript (no backend)

The current GitHub Release is **v0.4.12**: painted Act I–III room plates, act
transitions, map tokens, corner props, and fifteen relic icons (#89), plus
the lantern alt string corrected to 點燈人的銅提燈, darker rest-room card titles,
and the version shown on the opening menu,
`[0.4.12]` in
[CHANGELOG.md](CHANGELOG.md). The previous release is v0.4.11 at `e92afb7`
(#88), 2026-10-29 15:46 UTC.
Two characters are playable: 共鳴武者 and 數星人.
Player notes: [RELEASE_NOTES_v0.4.12.md](RELEASE_NOTES_v0.4.12.md).
Previous notes: [RELEASE_NOTES_v0.4.11.md](RELEASE_NOTES_v0.4.11.md).

**Play online:** [https://yaochunghu.github.io/zhuyin-spire/](https://yaochunghu.github.io/zhuyin-spire/)

---

Browser reliability and verification: [docs/BROWSER_SUPPORT.md](docs/BROWSER_SUPPORT.md).
Integration notes: [docs/STABILIZATION.md](docs/STABILIZATION.md).

## Quick start

Use Node 22.23.1 (see `.node-version`) and npm 11.19.1. From this repo root:

```bash
npm install
npm start
```

That opens `http://localhost:5173` on this computer. Best on a tablet or large window.

`npm run dev` is the same local server without opening a browser. The server
listens only on your machine. To try a phone on your trusted LAN, opt in with
`npm run dev -- --host 0.0.0.0`.

```bash
npm run build       # typecheck + production bundle
npm run test:setup  # once per machine: Chromium, Firefox, and WebKit
npm test            # Vitest unit suite
npm run generate:save-fixtures  # rewrite tests/fixtures from the live run code
npm run test:e2e    # tablet and phone smoke tests
npm run test:security:e2e # production build, then security smoke tests
npm run preview     # serve dist/
```

The published GitHub Pages build uses `/zhuyin-spire/` as Vite's production
asset base; local development remains at `/`.

`tests/fixtures/saves/` holds ten version-4 checkpoints, one map, shop, event,
reward, and act-clear save for 共鳴武者 and one for 珠算武者.
`tests/fixtures/replays/` holds the seed and the choice list that produced them.
`npm run generate:save-fixtures` plays both characters through the real run
code and rewrites those files. `npm test` loads each file through the save
parser and replays the choices with a save in between. Do not hand-edit the JSON.

## Vertical slice flag (testing only)

The vertical slice is one short, complete run (title, a five-step map with one fork,
three normal fights, a boss, a rest, card rewards, two endings) drawn in code. It lives
in `src/slice/` and is **off by default**. **Nothing in the shipped game links to it**: the
title, the settings and the debug panel have no slice button, so a player never finds it
by accident.

Turn it on in one of two ways:

- Add `?slice=1` to the address, for example `http://localhost:5173/?slice=1` in development
  or `https://yaochunghu.github.io/zhuyin-spire/?slice=1` on the published build. It applies
  to that page load only.
- In the browser console on the game's own address, run
  `localStorage.setItem('zhuyin-spire-slice', '1')` (`'true'` also works) and reload.
  It stays on until `localStorage.removeItem('zhuyin-spire-slice')`.

With the flag off the shipped game loads unchanged and no slice code is requested. With it
on, `&seed=<digits>` fixes the seed of a new run (for repeatable tests). The slice keeps its
own saves under keys that start with `zhuyin-spire-slice-` and does not touch the shipped
game's save.

Playtest kit: `npm run build && npm run playtest:slice` plays the slice in a browser against
the production build and writes a filled report. See [docs/playtest/slice/README.md](docs/playtest/slice/README.md).

## Privacy and security

The game has no account system, backend, ads, analytics, tracking cookies, or
microphone access. Runs, learner nicknames, and learning progress stay in this
browser's local storage. Use a short nickname only—never enter a child's real
name. GitHub Pages may process standard connection logs such as IP addresses as
part of hosting the site.

Read the full [Privacy Notice](PRIVACY.md), [Security Policy](SECURITY.md), and
[Third-Party Notices](THIRD_PARTY_NOTICES.md). Security problems should be
reported privately through GitHub Security Advisories, never through a public
Issue.

## Copyright and project status

Copyright © 2026 `yaochunghu`. All rights reserved. The source is public for
inspection and learning, but **no open-source license is granted**. Copying,
redistributing, publishing modified versions, or using project assets requires
prior permission. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the
separately licensed map-generation reference.

This is an independent educational fan project inspired by *Slay the Spire*.
It is not affiliated with, endorsed by, or sponsored by Mega Crit.

---

## Who plays what

| Role | What they do |
|------|----------------|
| **Child** | Tap big **注音**, icons, pick answers. Almost no reading required. |
| **Adult** | Read the **家長提示** strip; say cue words; encourage. |

The test for the child is recognizing / listening for 注音 — not reading Chinese UI.

---

## How to play (short)

1. Adult opens the game; child taps **▶️** to climb, or **📚** for **practice** (no HP).
2. Pick a character, which sets the starting deck, deck theme, and starting relic. **共鳴武者** casts 注音. **數星人** answers three big number choices.
3. **Map climbs upward** (StS-style web): lit rooms are branches. **3 acts**, each with a boss. The last boss is shown as 終焉王. **?** rooms appear in every act. **🃏** shows the deck.
4. In combat, play a card (tap or **drag** onto enemy / shield). Cast check — spell the **full first syllable**:
   - 聲母 + 韻母 + **聲調**（ˊˇˋ˙；一聲 usually unmarked）
   - Example: 爸爸 → `ㄅㄚˋ` (not just ㄅ)
5. **🔊 再聽** for listen modes. ✋ ends the turn. Rest at campfires (**40% max HP**). **No free heal after every fight.**
6. Rewards / shop / treasure use big icons; adult text stays secondary. A chest pays gold and one relic. An elite or boss still offers a card and also drops a relic. A fight or the shop can hand out a one-use bottle. The belt has 3 slots. On a phone, each shop offer keeps its card, price, and the remove-card button on screen.

The first character starts with exactly 10 cards: 5 one-energy 基礎攻擊,
4 one-energy shields, and 1 two-energy attack that applies 易傷. Act I adds a
focused nine-card reward pool. 共鳴武者 learns four linked ideas: 易傷、
基礎攻擊／練功、攻守轉拍、and fully blocking an enemy action to gain 勁.
See [docs/DECK_DESIGN.md](docs/DECK_DESIGN.md) for the live 12-design Act I wave
and the score progression that expands later-act fights, shops, and treasure
from 12 to 33, 54, and finally all 75 designs.

On a fresh installation, the first Act I battle is a one-monster guided lesson:
shield → End Turn → attack → finish normally. The ⚙️ button is available on every
screen for volume, 1×/2× gameplay animation, tutorial replay, and detailed
curriculum controls. Up to four children can keep separate runs, tutorials,
badges, practice results, and casting history; switch learners from the title.

Autosave on stable screens (map, rest, shop, reward, …). Title: continue or new game.

---

## Project layout

```
src/
  main.ts           App shell + screen switch + debug mount
  data/             cards, enemies, encounters, events, map, balance, phrases, relics, potions
  game/             run state, settings, cast, save, coach, combat facade
  game/casting/     reusable gate contract + Zhuyin provider and shuffle bags
  game/battle/      combat implementation (modular)
  ui/               map, combat, cast, drag, card FX, screens
  debug/            playtest panel (development/debug builds only)
  styles/main.css   kid UI + stages
docs/               architecture, combat, map, content, balance, debug, roadmap
AGENTS.md           resume guide for humans + AI
CHANGELOG.md        version history
```

---

## Documentation

| Doc | When to open |
|-----|----------------|
| [docs/INDEX.md](docs/INDEX.md) | **Start here** after a break |
| [AGENTS.md](AGENTS.md) | Non-negotiables, where to change X |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Screens, state, render loop |
| [docs/COMBAT.md](docs/COMBAT.md) | Battle modules, cast gate, FX pitfalls |
| [docs/MAP.md](docs/MAP.md) | 15×7 STS map generation |
| [docs/CONTENT.md](docs/CONTENT.md) | Add cards / enemies / phrases |
| [docs/CASTING_GATES.md](docs/CASTING_GATES.md) | Casting metaphor, anti-repeat pools, profiles, future subjects |
| [docs/DESIGN_PLAYBOOK.md](docs/DESIGN_PLAYBOOK.md) | Character design funnel, evidence ladder, and release gates |
| [docs/DECK_DESIGN.md](docs/DECK_DESIGN.md) | Live decks for both playable characters |
| [docs/RESONANCE_WARRIOR_DESIGN_PROCESS.md](docs/RESONANCE_WARRIOR_DESIGN_PROCESS.md) | Locked 共鳴武者 75-card roster, meta progression, simulation, and review checks |
| [docs/STS_DESIGN_REFERENCE.md](docs/STS_DESIGN_REFERENCE.md) | StS systems reference and what to copy, adapt, or defer |
| [docs/UPGRADE_BIBLE.md](docs/UPGRADE_BIBLE.md) | Physical-copy migration contract and live 75-card upgrades |
| [docs/EVENT_ENCOUNTER_BIBLE.md](docs/EVENT_ENCOUNTER_BIBLE.md) | 30 live Act I–III events. Difficulty variants, keys, and Act IV are still proposed |
| [docs/BALANCE.md](docs/BALANCE.md) | HP, gold, rest, hand rules |
| [docs/DEBUG.md](docs/DEBUG.md) | Skip cast, jump fights, cheats for testing |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What’s done / next |
| [docs/NEXT_PHASE.md](docs/NEXT_PHASE.md) | v0.4.12 current release, and what comes next |

---

## Debug (testing)

On `npm run dev`:

- Toggle panel: **`` ` ``** or **Ctrl+Shift+D**, or 🐛
- **Skip cast** — balance combat without 注音
- Force win/lose, HP/gold, start encounters, reset/start tutorial, force cast modes,
  refill phrase bags, set 1×/2×, jump map/acts

Details: [docs/DEBUG.md](docs/DEBUG.md).

---

## Version control

This folder is its **own git repository** (`zhuyin-spire/.git`).

- Do **not** commit the game through a parent home-directory repo (e.g. unrelated remotes).
- From this directory: `git status`, `git add`, `git commit` as usual.
- Current release tag: `v0.4.12` (see [CHANGELOG.md](CHANGELOG.md) `[0.4.12]` and [RELEASE_NOTES_v0.4.12.md](RELEASE_NOTES_v0.4.12.md)). `package.json` is `0.4.12`. Previous release: `v0.4.11` at `e92afb7` (#88), 2026-10-29 15:46 UTC. Two characters are playable.
- Dedicated remote: `https://github.com/yaochunghu/zhuyin-spire.git`.

```bash
cd /path/to/zhuyin-spire
git log --oneline -5
```

---

## Teaching content rule

Each card maps to one stable **lesson family**. Cast checks draw from a shared,
profile-persistent shuffle bag so every distinct spelling appears before that
family refills. ㄚ／ㄛ／ㄜ teach their vowel families through familiar compound
syllables instead of relying on a tiny standalone pool.

Every phrase must:

1. Start with that 注音  
2. Use an emoji that depicts **that word**  
3. Spell the full first syllable including 聲調 when needed  

Parent settings (global ⚙️) include topics, core/broad vocabulary, tones, answer
length, distractors, prompt-mode weights, gentle adaptation, and word lists.
See [docs/CASTING_GATES.md](docs/CASTING_GATES.md).

---

## Non-negotiables

1. Full 注音 cast in real play (skip **only** via debug)  
2. Adult co-play / coach strip  
3. Touch-first  
4. High-stakes death  
5. Vite + TypeScript browser SPA  
