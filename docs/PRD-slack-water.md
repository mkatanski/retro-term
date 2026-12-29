# Slack Water: requirements of the example game

Status, 2026-12-26: **M1, M2 and M3 are built**: the game in text, the monitor, and what leads readers to it (section 8). The owner has tried M1 and found the controls not intuitive; they were changed the same day (SW-23). In a second watch the owner did not see where the ships want to go; now the radar shows it (SW-24). Both stand in section 11. **On 2026-12-27, after playing it, the owner approved the game**, so the question of M1, whether it is fun, is settled. Not recorded as done by hand: SW-16, SW-35 and SW-53. A small game that comes with the client library, under MIT like the rest of [`sdk/`](../sdk/README.md). It runs in every terminal. In Retro-Term the monitor becomes the equipment that the game is about.

Priorities: **P0** = first version, **P1** = later. IDs are stable: never renumber or reuse one. The interface itself is described in [`api.md`](api.md), the app in [`PRD.md`](PRD.md).

## 1. Why

Retro-Term is a platform: it knows no game, and any program may use its monitor. So far only three small examples show how (a sonar, a chart, five keys). None of them is a whole program, and none has to work anywhere else. Whoever thinks about using the interface has three questions that no document answers well:

1. Do I have to write my game twice, once for each kind of terminal?
2. What happens to my game when the monitor is not there, or goes away in the middle?
3. Is it worth it?

Slack Water is the answer in code, short enough to be read in one evening and good enough to be played for its own sake. It also puts the interface to the test: what a game misses while it is being built is worth more than what we imagine.

**Who it is for**

| Who | What they want |
|---|---|
| Somebody who writes a terminal program | To see the pattern, copy it, and know what it costs |
| Somebody who has just installed Retro-Term | Eight minutes that show what the monitor can do |
| Somebody without Retro-Term | A good small game |

## 2. Goals, non-goals, anti-goals

**Goals**

1. It is complete in any terminal of 80 by 24 characters: nothing is missing, nothing is hinted at.
2. In Retro-Term it feels like sitting at the radar of a harbour, not like a game with effects.
3. All that knows of Retro-Term is in one folder. Without its calls the game is the same game, and whoever wants to know how to use the interface reads that folder alone.
4. A watch takes eight minutes, sixteen for those who want it calm, and the rules fit on one screen.
5. The night has somebody in it: voices on the radio, and one echo that nobody explains. All of it is text, so every terminal has it.
6. What the interface lacks is written down while the game is built (section 9).

**Non-goals:** saved games, a list of best results, several players, levels, a story that is told, other languages than English, Windows. A package of its own on npm is a decision for later.

**Anti-goals**

- An advantage for those who have Retro-Term. The monitor gives mood, never knowledge.
- A tour of the interface in which every call is used once because it exists. What does not serve the harbour stays out (section 5.2).
- A framework. The game is code to be read, not a library to build upon.
- Anything that only the game needs being added to the app.

## 3. The game

It is one o'clock at night and there is fog. The tide stands still for two hours, and only then can ships pass the mouth of the harbour. You sit in the station on the breakwater and see them as echoes. They do not see each other. You tell them by radio where to go.

```text
 SLACK WATER   02:14   LEFT 0:46   HANDLED 9   NEAR 1   INCIDENTS 0 OF 3
               .............                SHIP        BRG  RNG  CRS SPD  TO
           ....          O  ....            K KITTIWAKE 214  6.2  034 HALF MOUTH
        ...                     ...         M MARGIT    231  5.0  146 HALF MOUTH
      ..                           ..       B BRANTA    078  9.4  080 FULL 090 b
    ..                               ..     T TERN      318  4.1  140 SLOW MOUTH
   ..             .......       *     ..    O OLD ANNA  012 11.6  190 HALF MOUTH
  ..          ..           ..          ..   * -------   051  8.6  --- ---- -----
 ..          .  T            .          ..
..       #####                ..     B   ..
..        ###                  .         .. TAB OR A LETTER SELECTS A SHIP
..         .         +         .         .b 02:11 T: SLOW. NO HURRY, STATION
..         .       mouth       .         .. 02:12 * NO ANSWER
..         ..                 ..         .. 02:14 NEW CONTACT, OLD ANNA
 ..          .M              .          ..
  ..          .K           .###        ..   GENERATOR  35 %
   ..             .......   ####      ..    [============                      ]
    ..                               ..
      ..                           ..       HORN READY
        ...                     ...
           ....             ....
               .............
! K AND M PASS AT 0.7 MILES IN 3 SWEEPS
> K 340_
```

From top to bottom: the state of the watch; the radar with the station `+`, shoals `#` and ships by their letter; the table of ships, what was said on the radio, the generator and the horn; the most urgent warning; the order that is being typed. North is up. On the radar capital letters are ships, and small ones are where they want to go: `mouth` below the station, and a letter on the rim for each ship that leaves (SW-24). Rows that a warning speaks of are inverse. When a ship is selected, a row of `:` on the radar shows its way, and the line below the table says where it is heading and which course it needs (SW-23). What `*` is, is said in 3.3, and nowhere in the game.

### 3.1 Rules

They stand together in one file (`harbour/rules.mjs`) and are tuned while M1 is played. The pace was tried on 2026-12-26 with a throwaway simulation of 200 watches for each row:

| Numbers | First ship handled after | Handled by a careful operator | Still at sea at the end | Incidents of one who sends every ship straight home |
|---|---|---|---|---|
| The first draft: half the speed, fewer ships | 39 sweeps | 8.1 of 15.5 | 7.3 | 1.6 a watch |
| Twice the speed, no new ships for the last 20 sweeps | 20 | 17.5 of 19.8 | 2.3 | 2.5 |
| More ships, none for the last 30 sweeps | 20 | 19.6 of 20.2 | 0.6 | 2.5 |
| **Those below**, measured in the game itself (section 11): wider distances, as many ships out as in | 19 | 19.6 of 20.4 | 0.7 | 2.8 |

| Thing | Rule |
|---|---|
| Time | One sweep of the radar takes 4 s and is one minute of the night. Everything happens at the end of a sweep. A watch has 120 sweeps: 01:00 to 03:00, eight minutes. With `--calm` a sweep takes 8 s and a watch sixteen minutes; nothing else is different |
| Radar | 12 nautical miles to the rim. Two shoals, about two miles across, 3.5 to 7.5 miles from the station, in other places each watch |
| Speed | STOP 0, SLOW 0.2, HALF 0.4, FULL 0.6 miles a sweep. A ship changes by one step a sweep |
| Course | A ship turns by up to 15 degrees a sweep, the shorter way |
| Ships that arrive (`MOUTH`) | Appear at the rim, at HALF, up to 30 degrees off the right course. Handled when they are within 0.5 miles of the station at SLOW or slower |
| Ships that leave (`090`) | Start at the station, at HALF, up to 30 degrees off the right course, too. Handled when they cross the rim within 15 degrees of the bearing in the last column |
| Strayed | A ship that crosses the rim anywhere else. It is not an incident, but the report names it |
| Near miss | Two ships closer than a mile. Counted once, until they have been a mile and a half apart |
| Incident | Two ships closer than half a mile, or one on a shoal. The ships in it leave the radar. The third one ends the watch: you are relieved |
| Near the station | Within 0.5 miles the pilots take over: ships there are neither near misses nor incidents |
| Traffic | Three ships at the start, at about 7 and 10 miles and at the rim. Then one every 4 to 7 sweeps, in the second hour every 2 to 4; half of them want to leave. Never more than 8 at once. None appears at the rim within 3 miles of another, or leaves the station while another is closer than 1.2 miles to it |
| The end | No new ship in the last 30 sweeps: whoever is at the rim then can still make it. A ship that is at sea at 03:00 is handed over to the next watch, and counts as neither handled nor strayed |
| Warnings | Whatever will be a near miss or an incident within 5 sweeps, if nobody changes course or speed |
| Generator | 20 %, and 3 % for each ship on the radar |
| Horn | Every ship within 4 miles stops at the next sweep, without an order. It adds 50 % to the generator, which goes down by 5 % a sweep. It is ready below 50 % |

Distances count on the whole way of a sweep, not only at its end: ships cannot jump through each other.

### 3.2 Orders

| Input | What it does |
|---|---|
| `K 270` | Ship K, course 270 |
| `K +20`, `K -20` | 20 degrees to starboard, to port; up to 179. A ship always turns the shorter way (3.1), so turns that add up to more than half a circle go round the other side |
| `K slow`, `half`, `full`, `stop` | Speed |
| `K 270 slow` | Both |
| `K` | Selects ship K as soon as it is typed, so that `K` and an arrow steer K. A letter that begins a word does not: `slow` is not for ship S |
| `270`, `+20`, `slow`, `270 slow` | The same orders for the selected ship |
| `horn`, `pause`, `help`, `quit` | As they say. Space on an empty line pauses, too |
| Tab | Selects the next ship. An order selects its ship as well |
| Left, Right | The selected ship 10 degrees to port, to starboard |
| Down, Up | The selected ship one speed slower, faster |
| Ctrl+C | Ends the game at once |

Orders are carried out at the end of the sweep; of several for one ship the last course and the last speed count. A turn counts from the course the ship was told last, so three times Right are 30 degrees. Upper and lower case are the same.

**A pause is a pause.** It stops the night, covers the radar and the table with `PAUSED`, and takes no orders: only going on (Space or Enter), `help` and `quit`. What has been typed of an order stays. So nobody can plan while the clock stands still. Whoever wants more time to think plays with `--calm`. Help, a window that is too small and another channel on the tube (SW-45) are the same pause.

### 3.3 Voices in the fog

The radio is where the mood is, in every terminal alike.

**The ships.** Each has one of five manners, chosen by the seed. It answers every order in that manner, and now and then says something of its own:

| Manner | Answers `slow` | Says when it is quiet |
|---|---|---|
| Brisk | `SLOW, AYE` | `WHAT A SOUP TONIGHT` |
| Old hand | `SLOW. NO HURRY, STATION` | `MY FATHER KNEW THIS WATER` |
| Worried | `SLOWING. IS THAT ENOUGH?` | `I HEAR BELLS. DO YOU?` |
| Formal | `REDUCING TO SLOW, STATION` | `STATION, WE ARE STILL HERE` |
| Tired | `SLOW` | `IS THERE COFFEE ASHORE?` |

An answer tells what the ship will do, whatever the manner. A remark tells nothing that could be of use, so nobody has to read it. It has at most 27 letters, comes at most every 8 sweeps, never while there is a warning, and never twice in a watch.

**The echo that does not answer.** Once in each watch, between 01:20 and 02:10, there is one echo more, `*`. It has no name, and the table has only its place. It comes from the rim at the pace of SLOW, in a straight line that would pass 3 to 6 miles from the station. After 20 to 35 sweeps, before it gets so far, it is not there any more.

- An order to it is answered by `* NO ANSWER`. The horn does not stop it. Tab passes it by.
- Nothing can happen to it or by it: no warning, no near miss, no incident. It is not one of the 8 ships, and the generator does not feel it.
- The first ship that comes within 2 miles of it says `WE SEE NOTHING THERE`.
- The report has a line for it, `1 CONTACT, NO NAME`, and no more than that. Neither the help nor any other text of the game explains it.

## 4. The rule that makes it work everywhere

**The text is always written, all of it. The monitor only lays light over it.**

A scene of Retro-Term can hide the text beneath it without changing it. So the game draws its 24 lines in any terminal, in Retro-Term too, and the radar of the monitor lies on top of the radar of characters. Three things follow, for free:

- There is no second version of the screen, and no code that decides between two.
- When the monitor goes away in the middle of a watch, the light goes and the text is there.
- What is copied, and what a screen reader reads, is the text.

Tried on 2026-12-26 with a throwaway mock-up in the real app: the text under the scenes was the same, character for character, before and after the connection was closed, and everything that was held was given back.

## 5. The monitor

### 5.1 What it adds

The right column is always in the text already. That is the test for a new row in this table.

| In Retro-Term | Call | In the text of every terminal |
|---|---|---|
| The tube is that of an old radar: what is new is bluish and leaves a yellow-green trail | `monitor.set` `phosphor` `p7` | Nothing: mood only |
| A turning beam, echoes with the letters of the ships, shoals as surfaces, a ring around each ship that a warning speaks of | `scene.show` with `sonar`, `polygon` and `circle` | The radar of characters, and the inverse letters |
| A dial for the generator | `gauge`, over the bar | `GENERATOR 35 %` and the bar |
| The picture sags as the generator works harder | `monitor.set` `load` | The same number |
| The way of the selected ship | `scene.show`, a line | The row of `:` on the radar |
| Where the ships want to go: the mouth, and a place on the rim for each that leaves | `scene.show`, `arc` and `text` | The small letters on the radar |
| Five keys: PORT, STBD, SLOW, STOP, HORN. HORN is lit when it is ready | `keys.set`, event `key` | Arrow keys, `stop`, `horn`, and `HORN READY` |
| The red lamp | `lamps.set` `fault` | A warning in the line above the orders |
| `K AND M` and `0.7 MILES` on the glass when a warning is new. If a worse one is there, only `ALSO K AND M`, as in the text | `osd.show` | The same warning |
| A ping for a new ship, a relay for an order, the bell for a warning, a thump for an incident, the chime at the end; only if the user has sound on | `sound.play` | The lines of the radio |
| The picture tears at a near miss, and rolls at an incident | `effect.play` `glitch`, `roll` | The counters in the first line |
| The coil takes away the ghost that the rim of the radar has burnt into the tube | `effect.play` `degauss`, at the end of a watch and of the game | The report |
| When the player pauses: a lighthouse with a turning light, until the first key. The scenes of the radar are taken away for the whole pause | `scene.show` with `place` `idle`, `idle.set`, `scene.remove` | `PAUSED`, in place of radar and table |
| The echo that does not answer is dimmer than the others, and there is no ping for it | `sonar`, `light` of the echo | `*`, and `NO ANSWER` |
| The report draws how close ships came during the watch | `chart` | A line of small bars, `▁▂▅▇` |

### 5.2 What it leaves alone, and why

| Value | Why |
|---|---|
| `fontSize` | It changes the number of columns under the player's hands |
| `brightness`, `glow`, `glass`, `hum` | They belong to the user's eyes, ears and desk. The harbour says nothing about them |
| `burnIn` | How the tube ages is the user's business. The game only cleans up behind itself, with the coil |
| `effects`, `keyClicks`, `slowScan` | Wishes of the user, not of a game |
| `lamps.set` `activity`, `effect.play` `flash`, `sound.play` `click` | Nothing in the harbour would explain them |

## 6. Requirements

How each is checked: **U** unit test, **E** e2e test in the real app, **M** by hand.

### 6.1 The game

| ID | P | Requirement | Done when | V |
|---|---|---|---|---|
| SW-10 | P0 | The rules of 3.1, as a pure function: world and orders in, world out. Seed and time come from outside | The same seed and the same orders give the same watch, sweep for sweep | U |
| SW-11 | P0 | A watch is fair | Over 200 seeds a simple scripted operator who looks ahead gets through at least 19 of 20 watches without an incident (simulated: 97 %). One who sends every ship straight home has an incident in at least 8 of 10 (simulated: 91 %), and so has one who steers clear of the shoals but never looks at other ships | U |
| SW-12 | P0 | A warning is right | If nobody acts each warning comes true, and nothing happens that no warning has told of, except to ships that have been there for fewer than 5 sweeps | U |
| SW-13 | P0 | A report at the end: handled, strayed, near misses, incidents, those handed over, the closest approach over the watch, the contact without a name, and the seed. Enter begins another watch | Its numbers are those of the watch | U E |
| SW-14 | P0 | `--seed N` plays a certain watch, `--help` explains the game | As stated | U |
| SW-15 | P1 | Squalls: for some sweeps a part of the radar is blind. Ships in it keep their last place, marked `?`, in the text as on the monitor, where `interference` rises with it | Both show the same ships as lost | U E |
| SW-16 | P0 | The voices of 3.3. They have a random stream of their own, so that a new line never changes the traffic of a seed | Every order is answered. Remarks keep to their limits, and a person has read that none of them is a hint | U M |
| SW-17 | P0 | The echo that does not answer (3.3) | It comes once in each of 200 seeds, and with or without it the watch of the ships is the same, sweep for sweep | U E |
| SW-18 | P0 | A pause stops everything (3.2) | While it lasts no sweep passes, no order is taken, also none from a key of the monitor, and neither text nor monitor shows a ship | U E |
| SW-19 | P0 | `--calm` | The same seed and orders give the same watch, at half the pace. The report says `CALM` | U |

### 6.2 Input

| ID | P | Requirement | Done when | V |
|---|---|---|---|---|
| SW-20 | P0 | The orders of 3.2 | Each works, also without spaces and in lower case | U E |
| SW-21 | P0 | What cannot be read is answered, never ignored: `NO SHIP X`, `COURSE IS 000 TO 359` | Every wrong order leaves the world as it was and says why | U |
| SW-22 | P0 | A key of the monitor is a second way to give an order that the keyboard can give | Both lead to the same order, in one place of the code | U E |
| SW-23 | P0 | A player sees at once what an order does, and what a ship needs. A letter selects its ship. The radar shows the way of the selected ship in the next 10 sweeps, with the orders that are not sent yet. The line below the table says what it steers, and the course to where it wants to go; within 2 miles of the station it adds the speed that the pilots ask for | Each is there before the sweep ends. The way that is drawn is the way that is sailed. It hides no ship and no shoal, and ends where the pilots take the ship, or at the rim | U E |

### 6.3 The screen of text

| ID | P | Requirement | Done when | V |
|---|---|---|---|---|
| SW-30 | P0 | 80 by 24 is enough, and a larger window gives the radar the room. In a smaller one the game pauses and says which size it needs | The lines of a world are never wider or more than the window | U E |
| SW-24 | P0 | Every ship has a goal of its own, and the radar shows it: `mouth` below the station, and for each ship that leaves its letter, small, on the rim. For the selected ship it is as wide as the ship may miss it (15 degrees to either side). The table has the same letter: `090 b` | Each goal is to be seen without a ship being selected, also when several ships have the same one. It hides no ship and no shoal | U E |
| SW-31 | P0 | Bold and inverse only, no colours: the user's theme stays. Nothing is told by the look alone | Every warning has words and a `!` | U |
| SW-32 | P0 | Only what has changed is written, once a sweep and after each key | A sweep in which nothing moves writes the clock and nothing else | U |
| SW-33 | P0 | The terminal is given back: the alternate screen, the cursor, the keyboard. After `quit`, Ctrl+C, SIGTERM, a closed terminal, and an error of the game | The text of the shell is there again, and typing works | E |
| SW-34 | P0 | Without a terminal, for instance in a pipe, it says so in one line and ends with code 1 | As stated | U |
| SW-35 | P0 | It works in Terminal.app, iTerm2, Ghostty and tmux, and over ssh | Played in each for one watch | M |

### 6.4 The monitor

| ID | P | Requirement | Done when | V |
|---|---|---|---|---|
| SW-40 | P0 | Without Retro-Term, with programs turned off in its settings, or with an interface that refuses, the game starts all the same and says nothing about it | A full watch without the variables, and one with nobody at the socket | U E |
| SW-41 | P0 | The monitor gives no advantage (section 4) | A watch played with and without the monitor writes the same text, byte for byte; in tmux but for the two cells that show the monitor where the pane is. What the game says to a monitor through the terminal, and the one question whether there is any, no terminal shows, and it does not count | U E |
| SW-42 | P0 | The connection may end at any time | It is cut in the middle of a sweep: the game goes on, and the whole text is to be seen | U E |
| SW-43 | P0 | The rows of 5.1 | Each is asked for at its moment, and only then | U E |
| SW-44 | P0 | The user's hand wins. A value that the user has changed is not set again until the next watch | Turn a knob during a watch: it stays | U E |
| SW-45 | P0 | Another channel is on the tube: the game pauses by itself and goes on when the player says so | No sweep passes while `shown` is false | U E |
| SW-46 | P0 | The idle screen of the monitor does not come during a watch, in which a player may only look for minutes (`idleMinutes` 0) | As stated; after the game the user's value counts again | U E |
| SW-47 | P0 | It asks for little: at most 5 calls a sweep, unless something happens | Counted over a watch | U |
| SW-48 | P0 | No ghost of the radar stays on the user's tube (5.1) | After a whole watch and `quit` the coil has been used, and nothing is held | E |

### 6.5 The code

| ID | P | Requirement | Done when | V |
|---|---|---|---|---|
| SW-50 | P0 | One folder knows of Retro-Term, `monitor/`, with one file for each part of the interface (section 7) and at most 400 lines. The rest cannot tell whether there is a monitor | Only `monitor/` imports the client, and only `main.mjs` imports `monitor/` | U |
| SW-51 | P0 | No dependencies, no build, no files written, no network. Node 20 or newer | `node sdk/examples/slack-water/main.mjs` in a fresh clone, without `pnpm install` | E |
| SW-52 | P0 | It can be read in one evening: at most 1400 lines, without tests, without the lines of the radio (`radio/voices.mjs`) and without `monitor/`; no file longer than 180. Each file says at its top what it is for, a folder knows only what lies beneath it, and a guide (`README.md`) says where to begin | Counted, and read from the imports | U |
| SW-53 | P0 | It contains no name, text, sound or look of an existing game, film or port | Read by a person | M |
| SW-54 | P0 | A reader finds the game, and in it the place for a call of their own: from the README, from `sdk/README.md`, and from the recipes of `api.md`, which lead straight to the part about the monitor | No link leads nowhere. A person who does not know the code finds in ten minutes where to add a call | U M |

## 7. How it is built

| File in `sdk/examples/slack-water/` | What it does |
|---|---|
| `main.mjs`, `options.mjs` | Start and end the game, turn the clock, bring the others together: `terminal.show(draw(view))` writes the text, `monitor.show(view, placesOf(view))` lays light over it |
| `game.mjs` | What the player does between two sweeps: typing, pause, help, report. `give(line)` is the one place through which every order goes, whoever it is from; `pass(ms)` gives what has happened; `view()` gives what is to be seen |
| `harbour/` | The rules. Knows neither player nor time nor terminal. `world` is one sweep: world and orders in, world and what has happened out. `sail`, `echo`, `traffic`, `warnings` are its steps; `ships`, `ways`, `generator`, `tally`, `dice` what they are made of; `rules` has all numbers of 3.1, `names` those of the ships |
| `radio/` | `orders`: a typed line becomes an order, or an answer that says what is wrong. `typing`: the line, key by key. `radio`: what has happened becomes lines, who says what and when. `voices`: only text, sorted by manner |
| `text/` | A game becomes lines of text. `draw` picks the page, and `placesOf` says where on it the radar, the generator and the bars of the report stand; `watch` (with `radar`, `table`, `station`), `report` and `help` are the pages, `page` the sheet they write on. `terminal`: raw keyboard, alternate screen, writes what has changed, gives everything back |
| `monitor/` | What is to be seen becomes scenes, lamps and values, what has happened becomes sounds and effects, a key of the monitor becomes a line. Without a monitor every function does nothing |
| `testing/` | Operators, and what the tests share |
| `README.md` | The guide for those who read the code |

A folder knows only what lies beneath it: `radio/`, `text/` and `monitor/` know `harbour/` and not each other, `harbour/` knows nobody. A test keeps it so, and each folder can be read by itself.

**The folder `monitor/`** is what the example is for, so it is cut the way a reader asks, one small file for each question.

| File | The question it answers | Calls |
|---|---|---|
| `monitor` | How do the parts come together? The only file that `main` knows | events `key`, `shown`, `idle` |
| `connect` | What if there is no monitor, or it goes away? | `followMonitor` |
| `changes` | How do I send only what is new? | `scene.show`, `scene.update`, `scene.remove`, `lamps.set`, `keys.set` |
| `radar` | How do I draw something that moves? | `sonar`, `polygon`, `circle`, `arc`, `line`, `text` |
| `panel` | How do I use the monitor itself as an instrument? | what goes into `monitor.set` and `lamps.set`, `gauge` |
| `hand` | What if the user turns a knob that I hold? | `monitor.set`, event `values` |
| `keys` | How do I get keys of my own? | what goes into `keys.set` |
| `moments` | How do I make one thing be heard and seen? | `sound.play`, `effect.play`, `osd.show` |
| `lighthouse` | What is shown while nobody plays? | a scene with the place `idle`, `idle.set` |
| `report` | How do I draw numbers? | `chart` |

Most of them describe and call nobody: a view goes in, and a scene, values or lamps come out, all of it, each time. `changes` remembers what was sent last and sends the difference. What has no place on the page of text gets no light, so in a pause, in the help and in a window that is too small there is none, without anybody having to think of it.

`world` tells what has happened in a sweep as a list (`contact`, `warning`, `near`, `incident`, `order taken`). Text and monitor both live on that list and never on each other. That is the pattern the example is there to show.

**Tests.** First the test, then the code, with the ID in the title, as in the rest of the repository. Unit tests stand next to the files as `*.test.mjs`. Those of `monitor/` have each call read by the parser of the app itself, and `connect` and SW-41 use its socket, too. `e2e/slack-water-monitor.spec.ts` has the monitor in the real app; to see what is asked for, it listens in on the socket (`e2e/support/wiretap.ts`). `e2e/slack-water.spec.ts` plays in the real app, once as it is and once with `env -u RETRO_TERM_SOCKET -u RETRO_TERM_TOKEN` and REMOTE PROGRAMS off, which makes any other terminal of it. A shorter sweep for tests comes in from outside, so no test waits for 4 s: `SLACK_WATER_SWEEP_MS`. In `testing/` are the operators of SW-11, and one who plays a whole watch in a pseudo terminal and sees nothing but its 80 by 24 characters.

## 8. Milestones

| | What | It is done when |
|---|---|---|
| M1 | The game in text: 6.1, 6.2, 6.3, and SW-51, 52 | Somebody who has never seen it plays a watch in Terminal.app without help, and wants another one. **If not, the rules are changed before anything else is built** |
| M2 | The monitor: 6.4, SW-50. Built on 2026-12-26 by the word of the owner, before M1 was judged again; the owner approved the game on 2026-12-27 | The same watch in Retro-Term, filmed; text and result are the same |
| M3 | For readers: SW-54, the list in `sdk/README.md`, a link in the recipes of `api.md`, a picture for the README by `pnpm pictures`, section 9 with what was found. Built on 2026-12-26 | A person who does not know the code finds in ten minutes where to add a call |

M1 comes first on purpose. A game that needs the monitor to be fun would prove the opposite of what we want to show.

## 9. What the game teaches us about the interface

Filled while it is built. A wish becomes a change of the interface only if at least one quite different program would have use for it, too, for instance a monitor of servers. "Show a dial" passes, "show the danger of a collision" does not.

Known from the design, the mock-up, and from building M2 (the rows from `values` on):

| Found | What it means for the game | For the interface |
|---|---|---|
| Echoes move when the beam strikes them, and a program cannot say where the beam is | The radar of light is up to one sweep behind the table. It is never ahead, so nobody gains anything; the table is the truth | A place to start the beam from would help every program with a clock of its own |
| The key that ends the idle screen goes nowhere else | From the lighthouse back to the game it takes two keys: one for the light, one to go on | None: it protects the shell. The event `idle` tells the program |
| A program gives back what it held, but what it has burnt into the tube stays: after 5 minutes a still picture leaves a trace (TUBE-01) | It uses the coil before it leaves. After a crash the ghost fades by itself, in about 10 minutes | A line in the recipes of `api.md`: whoever shows a still picture for minutes should clean up. **Written with M3** |
| There is no sound like a horn | The horn is silent, only the picture sags | Wait for a second program that needs a deep, long tone |
| `values` tells all values and not which one the user has touched, nor whether it comes before or after a call that is on its way | 30 lines (`hand`) for a rule that every polite program needs: it compares with what the monitor has confirmed, not with what was asked for | The names of what the user has just taken, in the event. A monitor of servers that holds `phosphor` needs the same |
| A scene that is shown again after `scene.remove` begins anew: its beam has struck nothing yet | At the beginning of a watch and after each pause the radar of light is empty until the beam has gone round once, for up to 4 s. The table has everybody meanwhile | Together with the place to start the beam from: echoes that are there at once |
| The glass has one place for messages, in the upper right corner | In a window of 80 columns `K AND M 0.7 MILES` lies over the end of the first rows of the table for a moment | A place to choose would help everybody who has text there, for instance a list of servers |
| A scene counts the cells of the whole screen. In tmux a program has a part of it and cannot know which | At first no light in tmux at all (`connect`): the radar would have covered another pane | A sentence in `api.md`, where tmux is described: `area` does not follow a pane. **Written with M3. Since version 2 of the protocol there is `part.set`**, and the light is where the pane is (REMOTE-46 in [`PRD-remote.md`](PRD-remote.md)). With an older monitor there is still none in tmux |
| The client tells of events that come in one piece with an answer before the program has the answer. A `shown` that comes right behind the answer to `hello` is lost, and `state` keeps the old value | `hand` takes a value for its own when it is what was confirmed or what was asked last. The lost `shown` is not repaired: another channel would have to come on the tube within a millisecond of the start | **Repaired** in `sdk/retro-term.mjs`: the client takes over the state before it reads the next line. A listener that is added after `connect` still does not hear of an event that came before, but `state` has it |
| `tell` gives no answer, so nobody hears that a call was refused as wrong | The tests have each call read by the parser of the app. A game of somebody else has no such thing | A sentence in `sdk/README.md`: use the methods with an answer while you build, `tell` when it works. **Written with M3.** An event for refused calls would be better still |
| The client throws from within the socket when the other side does not speak JSON, where no `catch` of the program reaches it | Not handled: it takes another server under the variables of Retro-Term. The game would end with an error, and give the terminal back | **Repaired** in `sdk/retro-term.mjs`: the client hangs up, calls that wait reject, and `close` is told as for any other end. The code is `CLOSED`, also from `connect`: somebody did listen, so `UNREACHABLE` with its advice to look at the settings would mislead, and `connect` has always said `CLOSED` when the other side hangs up on its greeting. The message says what was wrong |
| Programs behind ssh do not reach the monitor | Over ssh it was a game of text | **Fulfilled with 0.2.0**, and not by forwarding the socket, which players would have to know: the game asks through its terminal, and the player says yes ([`PRD-remote.md`](PRD-remote.md)). It uses `followMonitor` instead of `connect`, reads its keys from the `input` of that, and has its radar over ssh (REMOTE-54). The text is the same |

## 10. Risks

| Risk | What we do about it |
|---|---|
| It is not fun | M1 is judged alone, and by playing. The numbers stand in one file |
| The example grows into a product | Limits for lines (SW-50, SW-52), and the non-goals |
| Typing is too slow when it gets busy | Arrow keys for the selected ship, and `--calm`. Not the pause: it would take the tension away |
| The voices get on one's nerves, or hide what matters | The limits of 3.3. Whoever plays M1 is asked |
| The echo without a name is taken for a mistake of the game | The report has a line for it. If players of M1 still think so, the ships speak of it once more |
| It breaks when the interface changes | It is part of the e2e run, like the other examples |
| Readers copy a mistake | It is reviewed like the code of the app, although it is an example |

## 11. Decisions made in this document

The owner asked for this document and wants no questions, so these were made here. Change them by editing this file.

**The idea.** Five were weighed:

| Idea | For | Against |
|---|---|---|
| **Radar of a harbour at night** | The monitor is a thing in the game. Sonar, dial, keys, lamp and P7 all have a reason. That such a game works in plain text was shown long ago by `atc` of the BSD games | It needs good numbers |
| Hunt with a submarine's sonar | Fits the sonar as well | War; and `sonar.mjs` is almost that already |
| Control room of a reactor | Dials, lamps, alarms | Done often; in text it is a table of numbers |
| Ground station of a space probe | Quiet, signals as charts | Waiting is its core; hard to explain in one screen |
| Dungeon | Everybody knows it | The monitor would be decoration, which is what we do not want to show |

**The name.** Slack water is the time between the tides when the water stands still. It says when ships can enter, and how long a watch is. A short search on the web found no game of that name, and on npm `slackwater` and `slack-water` were free on 2026-12-26. The first choice, Fairlead, is a tool on npm.

**Further**

- Plain JavaScript as in the other examples, not TypeScript: it runs without a build, and can be read by those who do not know our setup.
- It lies in `sdk/examples/`, so it is under MIT and may be copied.
- Sweeps instead of smooth movement: a real radar is like that, any terminal can show it, and tests need no clock.
- Pace, voices and pause are as the owner chose on 2026-12-26, after the first draft. In that draft half of the ships could not arrive in time, the night was empty, and orders could be given while the clock stood still.
- No new ships for the last 30 sweeps, not 20 as first proposed: at HALF it takes 29 sweeps from the rim to the station, and in the simulation 2 ships were left over with 20.
- The pause covers the radar in every terminal. In Retro-Term the lighthouse does so anyway, and otherwise the other terminals would have an advantage.
- The echo without a name is harmless. Were it a danger, it would need a warning, and a warning is an explanation.
- No colours in text. The monitor has one phosphor anyway, and in other terminals the user's theme is left alone.
- No best results: they would need a file, and SW-51 forbids that.

**While M1 was built**, 2026-12-26

- **Three numbers of 3.1 are different:** an incident is half a mile instead of 0.2, a near miss a mile instead of half a mile (over when the two are a mile and a half apart), and half of the ships leave. Reason: ships that do not see each other are what the game is about, and with the first numbers they hardly met. An operator who steered clear of the shoals and never looked at another ship had an incident in only 97 of 200 watches; nearly all incidents of the one who sends every ship straight home were shoals. Besides, a letter of the radar stands for 0.6 by 1.2 miles, so nobody could see 0.2 miles coming.
- Measured in the game over the seeds 1 to 200 (`testing/fairness.mjs`), watches with an incident: the careful operator 5, the one who sends every ship straight home 198, the one who sees only shoals 177. Tried, too: 0.4 and 0.8 miles (1 careful, 163 blind to ships, too close to the limit), half a mile and a mile with 35 % leaving (3 and 153).
- 1.2 miles of room at the station are enough. In the first runs a careful operator had an incident in 15 % of the watches, always between a ship that came in and one that had just cast off. That was the operator, who did not count ships at the edge of the pilots' half mile, not the number.
- The careful operator of SW-11 gives one order a sweep at most, because nobody types more in 4 seconds, and reads places as rounded as the table shows them. Without that limit the number would say nothing about people.
- The game opens with its help, as a pause: whoever has never seen it reads the rules while nothing happens, and Enter begins the watch. Another watch begins at once.
- A pause covers the radio, the warning and the generator, too, not only radar and table: all of them speak of ships. While it lasts, what is typed goes to a line of its own.
- Whoever goes on after a pause gets the rest of the sweep, not a new one. Otherwise pausing again and again would give all the time in the world to look.
- If the watch ends while an order is being typed, its Enter does not skip the report. Only Enter on an empty line begins another watch.
- Of several orders in one sweep the last course and the last speed count, and turns add up. Taken literally, "the last one counts" would have lost the course of `K 270` when `K slow` follows, and two of three arrows.
- What will be sent stands beside the line that is typed (`SENT K 340 SLOW`), since a ship answers only when the sweep ends, up to four seconds later.
- `HOLDING. WHAT A SOUP` became `WHAT A SOUP TONIGHT`: on the radio, holding means that a ship keeps its place or its course, and a remark must not say such a thing.
- The warning line names everybody who is in danger, the most urgent with what will happen, the others after `ALSO`. The first version only counted them, so they were told by their inverse rows alone (SW-31).
- A near miss is announced as `NEAR MISS, K AND M`, without miles: when it begins to count, the two are still closing. How close they came is in the report.
- The horn stops ships at once, not step by step: it is the emergency brake. An order in the same sweep loses against it, and the answer says so (`STOP`).
- Ships that leave start up to 30 degrees off, too, like those that arrive.
- A ship that a warning speaks of has its row and its letter inverse; the selected one is bold and has a `>` before its row. Ships in the same place of the radar stand side by side.
- A letter is given to a second ship only when all have been used, so that an order that is on its way never reaches another ship.
- Chance has no memory (`dice(seed, 'traffic', sweep)`): every part of the game rolls for itself, so nothing that is said or shown can change the traffic.
- Warnings come from the rules themselves, run five sweeps ahead without orders. So they cannot disagree with what happens.
- Four files more than planned (`game`, `radio`, `ways`, `dice`), because `world` and `text` are to be read in one piece and a test cannot import `main`.
- M1 took all of the 900 lines that SW-52 allowed then, and `monitor.mjs` was to have 200 more. What came of that stands at the end of this section.
- For tests, `SLACK_WATER_SWEEP_MS` sets the length of a sweep. It is not in the help.

**After the owner had played M1**, 2026-12-26

- The owner found the controls not intuitive, and asked whether a ship that leaves the radar is a success: neither the screen nor the help had made that clear. M1 says what to do then (section 8): change it before anything else is built. The rules and numbers of 3.1 stay as they are; what is new is SW-23.
- What was in the way: `K` and an arrow steered another ship, the one selected with Tab. `270` was answered with `WHICH SHIP?` although one was selected. After the sweep nothing said any more what a ship had been told, although a turn takes up to 12 sweeps. The course to the station had to be worked out in the head (bearing and 180). A ship that went past the pilots too fast was not taken, and nothing said why.
- The way of the selected ship is drawn for 10 sweeps, four miles at HALF: five, as far as a warning looks, would be three letters of the radar. It is drawn for one ship only, so whether two ways meet is still for the player to see.
- The course to the goal is given as a number, but no ship finds its way by itself: an order such as `K home` would play the game for the player. Straight home still ends in an incident in 198 of 200 watches (SW-11).
- The help says for both kinds of ships when they have made it, and has a line for `STRAYED`.
- Nothing is selected when a watch begins: an arrow that is touched by chance changes no course. The line below the table says how to select.
- The monitor (M2) lies over the radar of characters, so it has to draw the way of the selected ship, too. Otherwise those who have Retro-Term would know less than others (section 4).

**The code in folders**, 2026-12-26

- The owner allowed more lines, and asked for a game in several files, cut so that in the end anybody can easily read how to use the interface for a game. SW-50 and SW-52 are changed accordingly: 1400 lines for the game and 400 for the monitor, instead of 900 for both.
- 900 lines had become a reason to write tightly: two files of more than 200 lines, several things in one line. The same game in 27 files, and one with the lines of the radio, has about 1280 lines. The longest is `game.mjs` with 171, which is the state of the game and cannot be cut without handing that state around.
- The rules are cut into the steps of a sweep, and each step gives back what has happened in it. The tally is counted from those events, so the report cannot disagree with the radio.
- What the monitor will need as well as the text does not lie in `text/`: the way of the selected ship and the course to its goal are in `harbour/ships.mjs`.
- `monitor/` is one folder with a file for each question that a reader has, not one file. It is not there yet: an empty folder would promise something.
- Nothing that can be seen has changed. Before the commit, the old and the new version played the same 79 watches, half of them with keys pressed at random: 87 479 pages and 20 540 states were the same.

**After the owner's second watch**, 2026-12-26

- The owner asked where to bring the ships, and whether each has a goal of its own. It has, but only the column `TO` said so, in a word (`MOUTH`) that stood nowhere on the radar and in a number that had to be turned into a place. The first lines of the help did not say it either.
- Goals are small letters on the radar, capitals are ships. So a goal needs no sign of its own and no legend, and it names its ship. Two ships never have the same letter at the same time.
- All goals are to be seen all the time, not only that of the selected ship: whoever looks at the radar first plans for everybody. Only the selected one is drawn as wide as it may be missed, or the rim would be full of letters.
- `mouth` stands below the station and not `HARBOUR`, because the table says `MOUTH`. A ship hides it, and it hides nothing.
- This makes the game no easier for the operators of SW-11, who have always read the column `TO`: the numbers there are the same.
- The game has 1315 lines now, so SW-52 allows 1400 instead of the 1300 of the same day.

**While M2 was built**, 2026-12-26

- **Descriptions, and one file that finds the difference.** The first idea was a file for each part that decides itself when to call. Every one of them would have had to remember what it had sent, and what to do after a pause, a new watch or a monitor that answers late. Now each says what should be there, and `changes` sends what is new: a quiet sweep takes one call.
- Three files more than proposed: `monitor` (how the parts come together), `changes` (SW-47) and `hand` (SW-44). Each is a question of its own that a reader has.
- **Light stands where the text says it stands** (`placesOf`), instead of being worked out a second time. `main` hands it over, so that `monitor/` does not have to know `text/`. A test reads the places out of the pages in six sizes of windows.
- `tenths` and the distance from which the report shows no danger moved to `harbour/`, because text and monitor have to say the same. No letter of the text has changed: the pages of 40 watches with random keys, 38 617 of them, are the same as before M2.
- Echoes carry the letter and not the name. Eight names would fill the radar, and the letter is what is typed.
- **Rings for danger** are not in the first table of 5.1. The text has inverse letters there, and without the rings those who have Retro-Term would know less (section 4). The ring is at the place of the table, the echo follows with the beam.
- Shoals are drawn a little larger than they are, never smaller, like the `#` of the text.
- The beam needs as long for a turn as a sweep (8 s with `--calm`). It is not in step with the sweeps, because a program cannot start it (section 9). `SLACK_WATER_SWEEP_MS` does not change it: that is for tests only.
- **What the lamps and the load tell is covered in a pause, too.** The lamp speaks of a warning, the light in HORN and the load speak of the generator, and the text shows neither meanwhile. So all of them rest, not only the scenes.
- The red lamp is held at 0 while there is no warning, not given back: it would show whether the last command of the shell has failed.
- **The lighthouse comes when the player pauses**, and only then. Who comes back from another channel, or makes a window large enough again, sees the text of the pause, which says how to go on. A lighthouse would cover that for another key. When the user's own idle time is over in a pause, it comes by itself: `idleMinutes` is held in a watch only.
- A key of the monitor names the ship whose way the radar shows (`K -10`), also when its letter has only just been typed. A line without a ship would have gone to the one selected before.
- `SLOW` and `STOP` are words and not steps as the arrows are: a key says what it does.
- Of several new warnings in one sweep each is written on the glass, the most urgent last, because the last one stays.
- A watch may begin with a warning (43 of 3000 seeds). The lamp is lit then and the text has it, but there is no bell and nothing on the glass: nothing has happened yet.
- **One way out** for `quit`, Ctrl+C and signals: the terminal is given back at once, then the game waits until the coil has been asked for, 2 seconds at most. A crash does not wait: the monitor gives back by itself what a program held.
- A connection that was cut is not made anew. The next start of the game does that, and the code stays short enough to be read.
- SW-41 is checked with the game itself in a pseudo terminal, once alone and once at the socket of the app. The clock of the game stands still there until the test lets a sweep pass, so that the same keys always write the same bytes.

**After a review of M2 by somebody who had not written it**, 2026-12-26

- The glass said more than the text: how close two ships would come, although a worse warning stood in the text and theirs was only named there. In 200 watches without orders that was so in 170 sweeps. Now it says as much as the text, and `play` comes after `show`, since that depends on what is to be seen.
- A key of the monitor left the letter that had just been typed in the line, so the next letter was no longer the first one and selected nobody. `give` now does what an arrow did already. Nothing changes for the keyboard.
- The process radar, which the user can call at any time, brought a lighthouse that said `PAUSED` while the night went on. Now the idle screen pauses a watch as another channel does.
- After `quit` the clock went on for the moment in which the game waits for the monitor, and a warning in that moment would have ended it with an error. A game that is over passes no more time.
- In tmux the light would have lain over another pane, so there was none. It came with REMOTE-46 (section 9).
- The tests measured the radar of light with its own way line, so all of it but the echoes could have stood on its head. They now measure with the sonar, whose angles `api.md` describes.

**After the owner's first watch on the monitor**, 2026-12-26

- **The right part of a wide window stays empty**, as the owner has decided. The radar is round, so the height of the window sets its size, and the column beside it is 36 wide: of 138 by 25 the game takes 80 columns. A third column with all that was said on the radio, from about 118 columns on, was offered and declined.

**While M3 was built**, 2026-12-26

- M3 has an ID now, SW-54. A test follows every link of the four documents that lead a reader to the game, headings included.
- **The picture is the first warning of a night that nobody has steered yet** (seed 41131, 01:24): eight ships, the echo, two rings, the lamp, and one order on its way. It is taken at the pace of the game, so `pnpm pictures slack-water` needs two minutes. A faster clock would have shown echoes that lag behind the table.
- The window of the picture has 83 columns, so nothing of it is empty.
- README and guide show the same picture. The sonar stays the picture of the section on programs, because it is the smaller example, and the one to start with.
- The recipes of `api.md` lead to the part of the guide about the monitor, not to its beginning: who comes from there knows what a monitor is, and does not want to learn the game.
- **Two trial readers**, agents and not persons, began at the README without the PRD and the plans, though they knew `CLAUDE.md`. The first had to add a sound, a lamp and a drawing. It found all three places, but the guide told of scenes only and left the rest to be guessed. So it has a table now: what you want, and where. It also says what a sweep is and what `view` holds.
- The second had to add an effect, a value and a scene with the new table, and found the places as it says. It ran into the limit of 400 lines for `monitor/` without having been told, so the guide names it now. The limit stays.
- The first reader also found three gaps in `api.md`, which are closed: which lamp is which, which sound is which, and which of two scenes stands in front.
- The trial with a person, ten minutes by the clock, is still to be done.
