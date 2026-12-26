# Slack Water M2: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, task by task. Steps use checkboxes.

**Goal:** in Retro-Term the monitor becomes the equipment of the game of [`docs/PRD-slack-water.md`](../../PRD-slack-water.md); in any other terminal nothing changes.

**Architecture:** every part of `monitor/` is a description: a view of the game goes in, and out comes what should be on the monitor now (a scene, values, lamps, keys). One file sends of all that only what has changed, and one knows whether there is a monitor at all. `main.mjs` hands over the same three things that the text lives on, and where the text stands: `monitor.show(view, places)`, `monitor.play(events)`, `give(line)`.

**Tech stack:** plain JavaScript modules, Node 20 or newer, the client `sdk/retro-term.mjs`. Tests: Vitest with the real client, socket and parser of the app (`src/main/api/live-api.ts`), and Playwright with the real app.

**Spec:** `docs/PRD-slack-water.md`, sections 4, 5, 6.4, 7.

**Scope:** SW-40 to SW-48, SW-50, and what SW-17, 18, 22, 23 and 24 say about the monitor. SW-51 and SW-52 go on holding. Not SW-15, nothing of M3.

**How it is carried out:** by one hand in this branch: the parts are small and all lean on the same view. A reader who has not written it at the end. The owner wants no questions and has ordered the work, so nobody is asked to approve this plan.

## Global constraints

- Only `sdk/examples/slack-water/`, `e2e/`, the configuration of the tests and documents change. Nothing in `src/`, `docs/api.md` or `sdk/retro-term.mjs`. What the interface lacks goes into section 9 of the PRD.
- The rules of the game and the text on the screen stay as they are, letter for letter. Checked against commit 2815095.
- `monitor/` at most 400 lines, the rest at most 1400; no file longer than 180, no line longer than 160.
- One small file for each question of a reader. Readable goes before clever.
- Every order goes through `game.give`. The monitor never knows more than the text, and never less.
- Failing test first, requirement ID in the title. Time and chance come from outside. No test is removed, skipped or weakened; SW-51 and SW-52 are widened by the client and `monitor/`, by nothing else.
- After each change of the look: a picture from the real app, and somebody looks at it.
- Commits without any attribution. No merge, no push.

## Files

| File in `monitor/` | The question it answers |
|---|---|
| `monitor.mjs` | How do the parts come together? The only file that `main.mjs` knows |
| `connect.mjs` | What if there is no monitor, or it goes away? |
| `changes.mjs` | How do I send only what is new? |
| `radar.mjs` | How do I draw something that moves? |
| `panel.mjs` | How do I use the monitor itself as an instrument? |
| `hand.mjs` | What if the user turns a knob that I hold? |
| `keys.mjs` | How do I get keys of my own? |
| `moments.mjs` | How do I make one thing be heard and seen? |
| `lighthouse.mjs` | What is shown while nobody plays? |
| `report.mjs` | How do I draw numbers? |

`monitor`, `changes` and `hand` are more than section 7 of the PRD proposes: how it comes together, how to ask for little (SW-47) and whose monitor it is (SW-44) are questions of their own.

Outside: `text/draw.mjs` gets `placesOf(view)`, made by the files that write the text (`watch`, `report`), so that light and letters cannot get apart. `harbour/ways.mjs` gets `tenths`, `harbour/rules.mjs` the distance from which the report shows no danger, since the monitor needs both and does not know `text/`. `main.mjs` gets one way out for everything but a crash.

## Interfaces

```js
// text/draw.mjs: what of the game stands on this page, and where, in cells: { col, row, cols, rows }, as `area` of a scene
placesOf(view) // -> { radar, generator } in a watch, { bars } in the report, { pause } in a pause, {} for help and a window that is too small

// monitor/monitor.mjs
openMonitor({ give, env }) // -> { show(view, places), play(events), close() }; close() gives a promise. give(line) is game.give, and shows the game

// monitor/connect.mjs
reach(use, env) // calls use(monitor) once it has answered, which may be never; gives a function that leaves it

// monitor/changes.mjs
createChanges(tell) // -> { scene(id, scene | null), set(method, fields) }; tell(method, params)

// monitor/hand.mjs
createHand(monitor) // -> { hold(values, sweep) }

// the descriptions, all without side effects
radarScene(view, area); dialScene(view, area); reportScene(view, area); LIGHTHOUSE
valuesFor(view) // -> { phosphor, load, idleMinutes }; lampsFor(view) // -> { fault }
keysFor(view) // -> { 1: { legend, light }, ... }; lineFor(key, view) // -> 'K -10'
momentsOf(events) // -> [[method, params], ...]
```

A part of the page that is not there has no place, and so no light: `places.radar` is missing in a pause, in the help, in the report. That is how SW-18 holds without anybody thinking of it.

## Tasks

Each ends with `pnpm test sdk` green and a commit.

- [x] **1. Where the text stands.** `placesOf`, `tenths` and the distance move; no letter changes. Tests: `SW-41 the places of a page are those of its text`: in 80x24, 81x24, 100x30, 143x24, 200x60 the station `+` is the middle of `radar`, the rows of `generator` hold `GENERATOR` and its bar and nothing of the radio, the lower row of `bars` holds exactly the bars and the upper one is blank; none in the help and in a window that is too small. By hand: the pages of 40 watches with random keys are the same as those of 2815095.
- [x] **2. No monitor.** `connect`, `changes`, `monitor` with nothing in it but the tube. Tests `SW-40` without variables, with nobody at the socket, with programs turned off, with a wrong token, with a server that never answers: `show`, `play` and `close` return, nothing is written, nothing is thrown. `SW-42` hung up in the middle: the same, and `close` returns. A monitor that answers late gets what is to be seen now.
- [x] **3. The parts, one by one**, each with its test beside it and each call read by the real parser of the app: `radar`, `panel`, `keys`, `moments`, `lighthouse`, `report`. `SW-43` has one test for each row of 5.1, which says when the call comes and that it does not come otherwise.
- [x] **4. The user's hand and other channels.** `SW-44`: a changed value is not set again in this watch, and is in the next one; the other values go on; news that were on their way while a value was being set do not count as the user's. `SW-45`: `shown: false` pauses a watch, does nothing to one that is paused, and coming back does not go on. `SW-46`: `idleMinutes` 0 in a watch only.
- [x] **5. Whole watches.** `SW-41`: a watch of the careful operator with monitor keys left alone, over the real socket and without: the bytes written are the same. `SW-47`: the calls of each sweep are counted.
- [x] **6. The rules of the code.** `SW-50`, and `SW-51`, `SW-52` widened.
- [x] **7. main.** `openMonitor` beside the terminal, one `leave(code)`.
- [x] **8. e2e** in the real app: `SW-40` (programs turned off), 41 (bytes recorded with `script`), 42 (turned off in the middle), 43, 44, 45, 46, 48; the monitor's part of 17, 18, 22, 23, 24. `SW-51` copies the client, too, and nothing else.
- [x] **9. Look.** Pictures from the real app: game, warning, selected ship, pause, report, P7 and with reduced motion, 80x24 and a large window. Repairs. A film of one watch.
- [x] **10. Documents.** PRD: status, 5.1 where it came out differently, 7, 8, 9, 11. README of the game, `sdk/README.md` only where it is wrong, `CLAUDE.md`. A review by somebody else, repairs, `pnpm check`, `pnpm build && pnpm test:e2e`.

## Review focus

What the PRD implies and nobody would notice at first:

1. **`K` is typed but not sent, and then PORT is pressed.** The radar shows the way of K, so K has to turn, not the ship that was selected before (task 3).
2. **The user turns the brightness while the load changes.** The event tells all values, also an old one of ours. That is not the user's hand on it (task 4).
3. **A window that is too small in a pause, in the report, in the middle of a watch:** its text says what to do, so no light may lie over it (tasks 1, 3).
4. **The monitor does not answer and the player quits.** The game may not wait for it (task 2).
5. **A letter comes back** when its ship has gone: the echo of the new ship is not the old one that jumps (task 3).

## What came out differently

- **`play` comes after `show`**, not before: what the glass may say of a warning depends on what the text says of it.
- **`momentsOf(events, warnings)`** takes the warnings of now, for the same reason. `lineFor` takes the view, `reach` the environment.
- **The idle screen pauses a watch** as another channel does; the plan had only `shown`.
- **No light in tmux.** The plan had not thought of it: a scene counts the cells of the whole screen.
- **e2e** has a file of its own, `slack-water-monitor.spec.ts`, and `support/wiretap.ts`, which listens in on the socket: so a test sees every call and what the real app has said to it.
- **Lines:** 397 in `monitor/`, of 400.
- **The review** found six mistakes of the monitor (PRD, end of section 11), and some twenty ways to break it that no test noticed, among them a radar on its head. All are repaired; 26 of such breaks were then tried again, and each is noticed.
- **SW-18 and SW-51 in e2e** were changed: in Retro-Term the lighthouse takes one key before the text of the pause gets any, and the copy of the game in a folder of its own now has the client beside it. SW-18 is also played in any other terminal, as it was.
