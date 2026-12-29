# Slack Water

Two hours at the radar of a harbour in fog. A small game for any terminal of 80 by 24 characters. In Retro-Term the monitor
becomes the radar station: a beam turns, the generator has a dial, five keys steer the ships. It is an example of how a whole
program uses such a monitor without a second version of the game.

```sh
node main.mjs            # a watch of eight minutes
node main.mjs --calm     # the same at half the pace
node main.mjs --help     # the rules and the keys
```

It is the same game on a server, played over ssh: there the monitor asks the player first.

<img src="../../../.github/assets/slack-water.webp" alt="The tube of an old radar in bluish light with a yellow-green trail. On the left a radar with a turning beam, two shoals, eight ships by their letters and an echo without a name; two ships are in rings because they come too close. On the right the table of the ships, what was said on the radio, and a dial for the generator. Below, a red lamp is lit and the five keys say PORT, STBD, SLOW, STOP and HORN" width="80%">

It needs Node 20 or newer and nothing else: no `pnpm install`, no build. Whoever copies the game takes
[`sdk/retro-term.mjs`](../../retro-term.mjs) along, and changes the one line in `monitor/connect.mjs` that imports it.

## How to read it

Every file says in its first line what it is for. **To see how a game uses the monitor, read [`monitor/`](#the-monitor): it can
be understood without the rest.** For the game itself start with `main.mjs`, where the parts meet, and with the first lines
of `game.mjs`. After that each folder can be read by itself, because it knows only what lies beneath it.

| | What it does | Knows |
|---|---|---|
| `main.mjs`, `options.mjs` | Start and end; brings keys, time and screen together | `game.mjs`, `text/`, `monitor/` |
| `game.mjs` | What the player does between two sweeps: typing, pause, help, report | `harbour/`, `radio/` |
| `radio/` | What goes over the radio: a typed line becomes an order (`orders`, `typing`), what has happened becomes a voice (`radio`, `voices`) | `harbour/` |
| `text/` | What is to be seen, as letters: `draw` picks the page, the others each draw a part of it. `terminal` writes what has changed | `harbour/` |
| `monitor/` | The same game as light, sound and keys of the monitor. The only folder that knows of Retro-Term | `harbour/`, the client |
| `harbour/` | The rules, without player, clock or screen. `world` plays one sweep; `rules` has every number | nothing |
| `testing/` | Hands that play the game for the tests, and a program that measures whether it is fair | |

In `harbour/`, `harbour/world.mjs` is the way in. One sweep is `sail` (the ships and what becomes of them), `echo` (the contact
without a name), `traffic` (who is new) and `warnings` (the next sweeps, played ahead). `ships`, `ways`, `generator`,
`tally`, `names` and `dice` are what these are made of.

## Three calls between the game and whoever shows it

```js
const events = game.pass(ms)   // time goes in; when a sweep has ended, what has happened in it comes out
const view = game.view()       // all that is to be seen at this moment
game.give('K 270 SLOW')        // the one place for orders, whoever they are from
```

A sweep is one turn of the radar: four seconds for the player, and a minute of the night. What can happen in one, and what each
event looks like, is said above `sweep` in `harbour/world.mjs`.

`text/` lives on `view` alone: `draw(game.view())` is the whole screen. Its `world` is the harbour, as `createWatch` in
`harbour/world.mjs` describes it, with the count of the watch (`world.tally`) from `harbour/tally.mjs`. `pending` are the orders
that have not been sent yet, and `selected` is the letter of a ship. `cover` is what hides the watch, `'help'`, `'pause'` or
`'report'`, and `null` as long as the watch is to be seen.

A monitor uses the same three, so neither the rules nor the text had to change for it.

## The monitor

**The text is always written, all of it. The monitor only lays light over it.** So there is no second screen to keep up to
date, nothing is missing in another terminal, and when the monitor goes away in the middle of a watch, the text is there.

```js
// main.mjs, all that it takes
const monitor = openMonitor({ give })      // lines that could have been typed come out: from its keys, or a pause
monitor.show(view, placesOf(view))         // after every change: what is to be seen, and where in the text it stands
monitor.play(events)                       // after every sweep, when that has been shown: what has happened
await monitor.close()                      // at the end
```

Without a monitor these do nothing. The client looks for one on this computer and, over ssh, on that of the player, so the game does not
know where it runs. One thing it has to know: a monitor far away answers where the player types. So the keys are read from
`monitor.input`, which is the keyboard without these answers. In tmux the light lies on the pane of the game, whose first and last cell
show the monitor where that is. In `monitor/` there is one small file for each question:

| File | The question | Calls |
|---|---|---|
| `monitor/monitor.mjs` | How do the parts come together? | events `key`, `shown`, `idle` |
| `monitor/connect.mjs` | What if there is no monitor, or it goes away? | `followMonitor` |
| `monitor/changes.mjs` | How do I send only what is new? | `scene.show`, `scene.update`, `scene.remove`, `lamps.set`, `keys.set` |
| `monitor/radar.mjs` | How do I draw something that moves? | a scene with `sonar`, `polygon`, `circle`, `arc`, `line`, `text` |
| `monitor/panel.mjs` | How do I use the monitor itself as an instrument? | what goes into `monitor.set` and `lamps.set`, a scene with `gauge` |
| `monitor/hand.mjs` | What if the user turns a knob that I hold? | `monitor.set`, event `values` |
| `monitor/keys.mjs` | How do I get keys of my own? | what goes into `keys.set` |
| `monitor/moments.mjs` | How do I make one thing be heard and seen? | `sound.play`, `effect.play`, `osd.show` |
| `monitor/lighthouse.mjs` | What is shown while nobody plays? | a scene with the place `idle`, `idle.set` |
| `monitor/report.mjs` | How do I draw numbers? | a scene with `chart` |

Most of them only describe: `radarScene(view, area)` gives the scene as it should be now and calls nobody. `monitor/changes.mjs`
finds out what is different from the last time and sends that.

### Adding a call of your own

| What you want | Where |
|---|---|
| A sound or an effect when something happens | A word in the table of `monitor/moments.mjs`, by the type of the event |
| A lamp, or a value of the monitor, for as long as something lasts | `lampsFor` or `valuesFor` in `monitor/panel.mjs`. The red lamp, `fault`, has the warnings; `activity` is free |
| Light in a key, or another word for one | `keysFor` and the table in `monitor/keys.mjs`. All five have a meaning already |
| Something more in the radar, beside the dial, in the lighthouse or in the report | An element with an `id` of its own in the scene of that file |
| A scene of its own | A function that describes it, like `dialScene` in `monitor/panel.mjs`; a line for it in `show` of `monitor/monitor.mjs`; and its place on the page in `placesOf` of `text/draw.mjs`, or for a watch in `placesOfWatch` of `text/watch.mjs` |

A scene or an element that you leave out is taken off the tube. A lamp and a value have to be there in every case: 0 is off, and
`null` gives them back to the user.

The tests know what there is, so some of them fail until you have told them of the new part: `pnpm test sdk/examples/slack-water`,
from the root of the repository. One keeps `monitor/` at 400 lines, so that it can be read in one go. A game of your own does not
have to care.

Every call with all its fields is described in [docs/api.md](../../../docs/api.md). Smaller examples, each of a single thing, are
[`../sonar.mjs`](../sonar.mjs), [`../chart.mjs`](../chart.mjs) and [`../keys.mjs`](../keys.mjs).

## Trying things out

```sh
node main.mjs --seed 4711            # the same watch again and again
node testing/fairness.mjs            # 200 watches, played by three operators: how many end in an incident
node testing/play.mjs 4711           # a watch in a terminal of its own, played from the screen alone; needs pnpm install
env -u RETRO_TERM_SOCKET node main.mjs   # in Retro-Term: as on a server. Say NO, and it is the game as any other terminal has it
```

Change a number in `harbour/rules.mjs` and run `testing/fairness.mjs` to see what it does to the game. Why the numbers are
as they are stands in [docs/PRD-slack-water.md](../../../docs/PRD-slack-water.md).
