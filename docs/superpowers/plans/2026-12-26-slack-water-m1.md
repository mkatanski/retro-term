# Slack Water M1: plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans, task by task. Steps use checkboxes.

**Goal:** the game of [`docs/PRD-slack-water.md`](../../PRD-slack-water.md) can be played in text, in any terminal of 80 by 24.

**Architecture:** a pure core (`world.mjs`: world and orders in, world and events out), a pure picture of it (`text.mjs`), and a thin shell around both (`game.mjs` holds what the player does between two sweeps, `terminal.mjs` the keyboard and the screen, `main.mjs` the clock). All chance comes from `dice(seed, stream, ...)`, which has no state, so voices and echo can never disturb the traffic.

**Tech stack:** plain JavaScript modules, Node 20 or newer, only `node:` modules. Tests: Vitest, Playwright, and `node-pty` with `@xterm/headless`, which the repository has already.

**Scope:** P0 of 6.1, 6.2 and 6.3, SW-51 and SW-52. Not SW-15, not SW-35 (by hand), nothing of M2 and M3, no `monitor.mjs`. Of SW-17, 18 and 22 the part in text.

**How it is carried out:** by one hand in this branch, since every file leans on the shape of the world; one reader who has not written it at the end. The owner wants no questions, so nobody is asked to approve this plan.

## Global constraints

- Only `sdk/examples/slack-water/`, `e2e/slack-water.spec.ts`, the configuration of the tests and documents change. Nothing in `src/`, nothing in the interface.
- At most 900 lines without tests and `voices.mjs`. `monitor.mjs` of M2 may have 200 of them, so **M1 stays below 700**.
- Bold and inverse only. No files, no network, no dependencies.
- Failing test first, requirement ID in the title. Time and chance come from outside.
- All numbers of 3.1 stand in `rules.mjs`. Whoever changes one changes the PRD with the reason.
- No text of the game explains `*`. No name of an existing game, film or port.
- Commits without any attribution. No merge, no push.

## Files

| File in `sdk/examples/slack-water/` | What it does |
|---|---|
| `rules.mjs` | The numbers |
| `dice.mjs` | Chance from a seed, without state |
| `ways.mjs` | Geometry: bearings, turns, how close two ways come during a sweep |
| `world.mjs` | A watch, sweep by sweep |
| `orders.mjs` | A typed line becomes an order, or an answer that says what is wrong |
| `voices.mjs` | The lines of the radio, only text |
| `radio.mjs` | What has happened becomes lines of the radio |
| `text.mjs` | A game becomes lines of text |
| `game.mjs` | What the player does between two sweeps: typing, pause, help, report. **The one place through which every order goes: `give(line)`** |
| `terminal.mjs` | Keyboard, alternate screen, writes what has changed, gives everything back |
| `main.mjs` | Options, clock, start and end |
| `testing/` | Operators that play, a terminal to play in; not part of the game |

`dice`, `ways`, `radio` and `game` are not in section 7 of the PRD. They are split off so that `world` and `text` can be read in one piece, and because `main.mjs` cannot be imported by a test. The PRD gets them.

## Interfaces

```js
// dice.mjs
dice(...key) // -> roll(): 0..1, always the same row of numbers for the same key
between(roll, low, high); pick(roll, list)

// ways.mjs   a way is { x, y, dx, dy }, miles from the station, one sweep long; x to the east, y to the north
bearing(x, y); turn(from, to) /* -180..180 */; wayOf(ship); approach(wayA, wayB) /* miles, Infinity with the pilots */; crossing(way, radius) /* 0..1 or undefined */

// world.mjs
createWatch(seed) // -> world
sweep(world, orders = {}) // -> { world, events }; orders: { K: { course?, speed? }, '*': {}, horn: true }
forecast(world) // -> [{ kind: 'near' | 'incident', ships: ['K', 'M'], in: 3, miles, aground }] most urgent first
generator(world) // -> percent; hornReady(world); hasEcho(world)
// world: { seed, sweep, ships, shoals, echo, near, heat, next, count, warnings, tally, over: null | 'DONE' | 'RELIEVED' }
// ship:  { letter, name, number, to: null | bearing, x, y, course, speed: 0..3, wanted: { course, speed }, since }
// events: contact, leaving, order, silence, horn, warning, near, incident, handled, strayed, nothing, end

// orders.mjs
readOrder(line, world, pending) // -> { ship, course?, speed? } | { command } | { problem }

// radio.mjs
listen(radio, world, events) // -> radio: { lines: [{ sweep, text }], said, last }

// game.mjs
createGame({ seeds, calm, columns, rows }) // seeds(): the seed of the next watch
game.press({ name, text }); game.give(line); game.pass(ms) /* -> events of a sweep, or null */; game.resize(columns, rows); game.view(); game.isOver

// text.mjs
draw(view) // -> [{ text, look }], as many as the window has rows; look has one letter for each: ' ', 'b', 'i'
HELP

// terminal.mjs
changes(before, after) // -> the bytes that make one of the other
openTerminal({ stdin, stdout, onKey, onResize }) // -> { show(lines), close() }
```

**For M2:** `game.pass()` returns what has happened, `game.view()` what is to be seen, and a key of the monitor calls `game.press({ name: 'left' })` or `game.give('horn')`. No other way leads to an order.

## Tasks

Each ends with `pnpm test sdk` green and a commit.

- [x] **1. World.** Vitest looks into `sdk/examples/slack-water/`. `rules`, `dice`, `ways`, `world`, `testing/operators.mjs`. Tests: every row of 3.1 as `SW-10 ...`; the same seed and orders give the same watch; SW-12 over 200 seeds, in both directions; SW-17 one echo in each of 200 seeds, ships equal with and without it, no answer, horn does not stop it, never in a warning, handled neither as one of the 8 nor by the generator.
- [x] **2. Fair.** SW-11 with 200 seeds: at least 190 watches without an incident for the careful operator, at least 160 with one for the operator who looks at no other ship. The careful one gives at most one order a sweep, since nobody types more in 4 s. Numbers are changed here if they do not hold.
- [x] **3. Orders.** SW-20 a table of lines and what they mean, with and without spaces, in both cases; SW-21 a table of wrong lines and their answers, the world untouched.
- [x] **4. Radio.** SW-16: each manner answers each kind of order in at most 27 letters and names what it will do; remarks at most every 8 sweeps, never during a warning, never twice, over 200 seeds; the traffic does not change; no text says what `*` is.
- [x] **5. Picture.** SW-30 a world in 80x24, 81x24, 80x40, 100x30, 200x60: as many lines as rows, none wider; the window that is too small says 80 BY 24. SW-31 a warning has words and `!`. SW-13 the report has the numbers of the watch, the chart, the seed. SW-14 the help fits 80x24 and says nothing of `*`.
- [x] **6. Game.** SW-18 while it is paused no time passes, no order is taken, no ship is to be seen, what was typed stays, and the rest of the sweep is not given back as a whole one. SW-19 calm. SW-22 arrows and typed lines end in the same pending order. SW-13 Enter begins another watch, but not the Enter of an order that was being typed when the watch ended.
- [x] **7. Terminal and main.** SW-32 a sweep in which nothing moves writes the clock only. SW-31 no colours in anything written. SW-14, SW-34 with a real process. SW-52 counted. SW-51 only `node:` modules without files and network are imported.
- [x] **8. A whole watch in a PTY.** `testing/play.mjs`: the careful operator plays from what is on the screen alone, without `RETRO_TERM_*`. This proves goal 1, "nothing is missing".
- [x] **9. e2e.** `e2e/slack-water.spec.ts` in the app, as it is and with `env -u`: SW-13, 17, 18, 20, 22, 30, 33 (quit, Ctrl+C, SIGTERM, closed terminal, error), 51 (a folder of its own, under Node's permission model).
- [x] **10. Documents.** PRD: status, 3.1 if numbers changed, 7, 9, 11. `CLAUDE.md`: where the tests are. A review by somebody else, repairs, `pnpm check`, `pnpm build && pnpm test:e2e`.

## Review focus

What the PRD implies and nobody would notice at first:

1. **The watch ends while an order is being typed.** Its Enter must not skip the report (task 6).
2. **Pause and go on in quick turns** must not give more time to look than the sweep has: the clock keeps the rest of the sweep (task 6).
3. **Several arrows within one sweep** must add up, although of several orders the last one counts (tasks 3, 6).
4. **The laptop sleeps for an hour.** The night does not jump: at most one sweep passes (task 6).
5. **The window is dragged smaller and larger** in the middle of a watch: no exception at any size down to 1 by 1, and the whole screen is right afterwards (tasks 5, 7).

## What came out differently

- **Lines:** 900 (892 before the controls were changed) instead of the 700 aimed at. SW-52 is met, but nothing is left for `monitor.mjs`; the decision for M2 stands in section 11 of the PRD.
- **Files:** the owner allowed more lines and asked for a game in several files. It lies in folders now (PRD, sections 7 and 11), so the paths in the tasks above are those of the first version.
- **Controls:** the owner tried the game and found them not intuitive. SW-23 is the answer to that; what was in the way, and why it was solved like this, stands in section 11 of the PRD.
- **Numbers:** three of 3.1 were changed, because ships that do not see each other hardly met (PRD, section 11).
- **The review** found fifteen things in the first version. Repaired: dangers after the first were told by inverse rows alone, two warnings for the same pair were counted as two, the last column lost a letter at a width of 101, 143, 185 and 227, answers stayed on the screen after they had stopped being true, `PASSED AT` was said while two ships were still closing, the latest orders were cut off, half a circle to port went to starboard, and three tests could not have failed.
- **Not repaired:** a SIGTSTP from outside leaves the alternate screen on (Ctrl+Z does nothing, since the keyboard is raw). The PRD does not ask for it.
- **Node 20** is not installed here. The game was run with Node 26, and with the Node 24 of Electron; that it needs nothing newer than 20 was only read.
- While a game in full screen has the Mac, macOS keeps everything else in the background: the app does not even start within the 7 s that the e2e tests give it. That is no defect of the tests.
