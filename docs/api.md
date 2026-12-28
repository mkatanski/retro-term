# The interface for programs

A program that runs in Retro-Term can work the monitor it is shown on: turn the phosphor to green, make the picture
glitch, write on the glass, give the five keys a meaning of its own, and draw over its text with the light of the tube:
lines, dials, moving charts, another sonar. When it ends, however it ends, the monitor is again as the user has set it.

Retro-Term is a platform for terminal and retro games, and this is the part of it that a game talks to. It knows no game: it
speaks of phosphor, lamps, keys and scenes, so a script that watches a server can use it just as well. Whoever wants to
know first what a game does with it starts with the [recipes](#recipes-for-a-game).

This document is for whoever writes such a program. A test keeps it in step with the app: every method, field, range
and default below is checked against the code, and every JSON example is read by the real parser.

- [Quick start](#quick-start)
- [Connection](#connection)
- [Who wins](#who-wins)
- [Methods](#methods)
- [Scenes](#scenes)
- [Elements](#elements)
- [Events](#events)
- [Errors](#errors)
- [Limits](#limits)
- [What it cannot do, and why](#what-it-cannot-do-and-why)
- [Versions](#versions)
- [Recipes for a game](#recipes-for-a-game)

## Quick start

From a shell or a script, with the command `retro`:

```sh
retro osd "ACCESS GRANTED"
retro effect glitch
retro set phosphor=green load=0.9
retro release
```

From Node 20 or newer, with [the client](../sdk/README.md), which has types and no dependencies (`npm install retro-term-sdk`):

```js
import { connect } from 'retro-term-sdk'

const monitor = await connect({ name: 'game' })
await monitor.set({ phosphor: 'green' })
await monitor.show({ id: 'hello', view: [100, 100], elements: [{ type: 'arc', center: [50, 50], radius: 40, from: 0, to: 270, spin: 30 }] })
monitor.on('key', ({ key, action }) => console.log(key, action))
```

From any other language: open a Unix socket and write a line of JSON for each call. [`sdk/examples/hello.py`](../sdk/examples/hello.py)
does it in some 40 lines of Python without a library. By hand, in zsh or bash:

```sh
{
  printf '{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"%s"}}\n' "$RETRO_TERM_TOKEN"
  printf '{"jsonrpc":"2.0","id":2,"method":"effect.play","params":{"name":"glitch"}}\n'
} | nc -U "$RETRO_TERM_SOCKET"
```

The examples in `sdk/examples/` are a sonar, an animated chart and programmable keys. Ctrl+C ends each of them.

### The command `retro`

| Command | What it does |
|---|---|
| `retro osd LABEL [VALUE]` | Writes on the glass. A number from 0 to 100 is drawn as a bar |
| `retro effect NAME` | `glitch`, `flash`, `roll`, `degauss` |
| `retro sound NAME` | `click`, `relay`, `bell`, `chime`, `thump`, `ping` |
| `retro set NAME=VALUE ...` | Holds values, see [`monitor.set`](#monitorset). `NAME=` gives one back |
| `retro lamps NAME=VALUE ...` | `activity`, `fault`. `NAME=` gives one back |
| `retro idle on` or `off` | The idle screen |
| `retro remove [SCENE]` | Takes one scene away, or all |
| `retro release` | Gives everything back |
| `retro get` | The state of the monitor, as JSON |
| `retro call METHOD [JSON]` | Any method of this document. `-` instead of the JSON reads it from the input |

`retro` is on the `PATH` of every shell in Retro-Term, after everything of the user's. It connects with `keep`, so what
it sets stays until `retro release` or until the shell ends. Errors go to stderr, with exit code 1.

## Connection

Each shell in Retro-Term has two variables in its environment:

| Variable | What it is |
|---|---|
| `RETRO_TERM_SOCKET` | Path of a Unix socket (`SOCK_STREAM`) |
| `RETRO_TERM_TOKEN` | A secret that says which channel a program belongs to. It is valid until that shell ends |

If they are missing, the program does not run in Retro-Term. If they are there and nobody listens, the user has turned
programs off in the settings. Both are normal: a program should go on without the monitor.

The protocol is [JSON-RPC 2.0](https://www.jsonrpc.org/specification): one JSON object per line, in UTF-8, ended by a
line feed. `"jsonrpc": "2.0"` is required. The first call has to be [`hello`](#hello). Then:

```json
{"jsonrpc":"2.0","id":1,"method":"hello","params":{"token":"...","name":"game"}}
{"jsonrpc":"2.0","id":2,"method":"monitor.set","params":{"phosphor":"green"}}
{"jsonrpc":"2.0","id":2,"result":null}
```

- An `id` is a number or a text of up to 64 characters. The answer carries the same one.
- A call without `id` gets no answer, even if a parameter is wrong. That is good for updates many times a second.
- A line that cannot be read as a call gets an error whose `id` is `null`.
- Calls are carried out in the order in which they come. There is no need to wait for one before sending the next.
- Batches (a list of calls in one line) are refused. Write several lines at once instead.
- A field that is not known is an error, so that a typing mistake does not go unnoticed.
- After the program has closed its side for writing it still gets the answers it waits for. Then the monitor hangs up.
- When the greeting fails, the monitor sends the error and hangs up. The line with `hello` has at most 4096 bytes.

What a program sets belongs to its connection and is gone when that ends. With `"keep": true` in `hello` it belongs to
the shell instead and stays until the shell ends, or until somebody calls [`release`](#release) with `keep`: all kept
connections of a channel hold things in common. That is for scripts that set something and leave.

A channel that the user closes can be brought back for ten seconds, and its shell and programs go on meanwhile. For the
interface it is closed all the same: the monitor hangs up on its programs, what they held is gone, also with `keep`, and
the token is refused with -32002. It is good again once the channel is back; a program may then connect anew.

### Where the variables do not reach

- **tmux** gives a new pane the environment of its server. So the pane has the token of the shell in which that was started,
  which may be one of another channel, or gone. `set -ga update-environment ' RETRO_TERM_SOCKET RETRO_TERM_TOKEN'`
  in `~/.tmux.conf` takes both from the shell that attaches; panes that are open already keep the old ones.
  An [area](#area) counts the cells of the whole terminal, so a scene may lie over another pane, unless the program says
  which part it has: with [`part.set`](#partset), or with `markPart(monitor)` of the client, which does all of it.
- **sudo** clears the environment: `sudo --preserve-env=RETRO_TERM_SOCKET,RETRO_TERM_TOKEN ...`
- **ssh**: the socket is on this Mac. There is no way for remote programs yet.

## Who wins

- **The user, always.** What programs set lies over the user's settings and is never stored. A knob, key or row that the
  user changes takes that value away from every program of the channel. What a program sets while the hand is on it counts
  two seconds after the last change.
- **The channel on the tube.** What a program holds counts while its own channel is shown. The program may go on setting
  things in the background: they count when the user comes back.
- **The settings screen and the boot log are the monitor's own.** Nothing that is held counts there, except the text size,
  and no program writes on the glass, plays or sounds there.
- **The search.** While its line is open, the scenes of the channel make room for the text that the user looks through.
- **Between programs of one channel the last one.** When it gives a value back, or leaves, the one before it counts again.
- **Safety.** No large part of the picture flashes more than three times a second, whatever is asked: effects, jumps of
  the phosphor, brightness that goes up and down, surfaces that light up, text that a scene hides and shows again. Of
  several changes that wait, the last one is shown. Fades are not slowed down. This cannot be turned off, because flashing
  pictures can hurt people. See [Large surfaces](#large-surfaces).
- **The user's wish for calm.** `effects` never goes above what the user has set. With `reducedMotion`, or with effects
  off, widgets do not turn, glide or blink; new values are simply there.

### Large surfaces

Small things are not held back, however often they change, as long as those in one part of the screen take less than
about 140 by 140 pixels together. That is 14 columns by 6 rows of text in its usual size. Nor is what only moves, as long
as it lights up less than that within a tenth of a second: a window of 6 rows may cross the screen in one second.

Everything larger needs a place among the flashes of a second: a surface with `fill` that comes on, a plate of `inverse`
text, bright text of the terminal that comes back when a scene goes. Programs get two such places a second, all together
and with `effect.play`, and the bell of the monitor can take those as well. Until there is one, the surface stays almost
dark, or the text hidden, mostly for less than half a second, and hardly ever for more than two. So:

- A screen that is built up piece by piece within 0.3 seconds needs one place, not one for each piece.
- To draw a scene anew, `scene.show` it again or change it with `scene.update`. `scene.remove` and `scene.show` right after
  each other look the same, as long as no picture is drawn between the two.
- `blink` with 0.5 needs both places of every second. Let small things blink, or use a second or more.

## Methods

The tables name each field with its type, and with the default it has when it is left out. `a..b` includes both ends.

### `hello`

Has to be the first call. The answer is the same as that of [`monitor.get`](#monitorget), and `protocol`, the version
that the monitor knows (see [Versions](#versions)).

| Field | Type | Default | Meaning |
|---|---|---|---|
| `token` | text, up to 256 | required | The content of `RETRO_TERM_TOKEN` |
| `name` | text, up to 32 | `""` | Who is there |
| `keep` | `true` or `false` | `false` | What is set belongs to the shell, not to this connection |
| `protocol` | whole number 1..1000000 | `1` | The newest version the program knows |

### `monitor.get`

Takes nothing. The answer:

| Field | Type | Meaning |
|---|---|---|
| `channel` | number | The channel of the program, 1..8 |
| `shown` | `true` or `false` | It is the one on the tube |
| `cols`, `rows` | numbers | Size of the terminal, or of the part that the program has told with [`part.set`](#partset) |
| `cell` | `{"width", "height"}` | Size of one cell in CSS px, to draw something in proportion |
| `idle` | `true` or `false` | The idle screen is on |
| `reducedMotion` | `true` or `false` | The user wants nothing to move by itself. Widgets see to it; a program that animates should, too |
| `sound` | `true` or `false` | The user has sound on |
| `values` | object | All values of [`monitor.set`](#monitorset), as they are for this channel |

### `monitor.set`

Holds values of the monitor. Those that are left out stay as they are; `null` gives one back to the user.

```json
{"jsonrpc":"2.0","id":3,"method":"monitor.set","params":{"phosphor":"green","brightness":0.4,"load":0.9}}
{"jsonrpc":"2.0","id":4,"method":"monitor.set","params":{"brightness":null}}
```

| Field | Type | Meaning |
|---|---|---|
| `phosphor` | `"color"`, `"ice"`, `"green"`, `"amber"` or `"p7"` | The tube. All but `color` show one colour only |
| `brightness` | 0..1 | The knob BRT |
| `glow` | 0..1 | The knob GLOW: light around the text |
| `interference` | 0..1 | The knob INT: noise, jitter, rolling bars |
| `effects` | `"off"`, `"subtle"` or `"full"` | Never more than the user allows |
| `burnIn` | 0..1 | How much of old text stays visible |
| `glass` | 0..1 | Reflections and dust |
| `fontSize` | `12.5`, `18.75`, `25`, `31.25`, `37.5`, `43.75` or `50` | Size of the text in CSS px. The terminal gets another number of columns and rows: wait for the event `resize` |
| `hum` | 0..1 | Loudness of the hum, if sound is on |
| `keyClicks` | `true` or `false` | Clicks while typing, if sound is on |
| `slowScan` | `true` or `false` | Pictures appear line by line |
| `load` | 0..1 | Pretended load of the machine: the picture sags and the hum gets rougher. `null` while nobody holds it |
| `idleMinutes` | `0`, `1`, `3`, `5`, `10` or `30` | When the idle screen comes; 0 for never |

### `effect.play`

Plays an effect once. The answer `{"played": false}` means that it was not to be seen: another channel, the settings or
the boot log is on the tube, the user has effects turned down, or it would have been one flash too many. That is not an error.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `name` | `"glitch"`, `"flash"`, `"roll"` or `"degauss"` | required | See below |

- `glitch`: the picture tears for a moment. Only with effects `full`.
- `flash`: the picture lights up, as for the bell. Weaker with fewer effects.
- `roll`: the picture loses its hold and rolls through once. Only with effects `full`.
- `degauss`: the coil, which also removes burnt-in text. It has to cool down before it can be used again.

### `sound.play`

Plays a sound once, only while the channel is on the tube and the user has sound on; `click` only if key clicks are on as
well. The answer `{"played": false}` means that nothing was to be heard. The same sound cannot follow itself at once: `chime` has to wait
two seconds, `thump` one, the others a fraction.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `name` | `"click"`, `"relay"`, `"bell"`, `"chime"`, `"thump"` or `"ping"` | required | See below |

- `click`: a key. `relay`: a relay that switches.
- `bell`: the bell of the terminal. `chime`: the call of a channel.
- `thump`: the power of the tube. `ping`: a sonar.

### `lamps.set`

Holds lamps on the front. Those that are left out stay as they are; `null` gives one back.

| Field | Type | Meaning |
|---|---|---|
| `activity` | 0..1 | The second from the left, which follows the output |
| `fault` | 0..1 | The third, red, for a command that has failed |

A lamp blinks at most three times a second. Of what is sent faster it shows the last.

### `keys.set`

Claims keys on the front of the monitor by number, `1` to `5` from the left. While the channel is shown such a key does
what the program wants, with its own legend, and each press comes as the event [`key`](#key). Keys that are left out stay
as they are; `null` gives one back, and it has its old meaning again.

```json
{"jsonrpc":"2.0","id":5,"method":"keys.set","params":{"1":{"legend":"SCAN"},"2":{"legend":"TRACE","light":1},"5":null}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `legend` | text, up to 6 | `""` | Letters above the key, shown in capitals: A to Z, digits, spaces and the hyphen. Accents and other characters are left out |
| `light` | 0..1 | `0` | The lamp in the key |

A new legend is engraved in the front, which takes a moment: it changes at most three times a second. For something that
moves use `light`.

### `osd.show`

Writes on the glass for a moment, as the knobs do. Only while the channel is on the tube; a message for another moment is
not kept. One of the monitor itself goes first. It changes at most ten times a second, and the last one is always seen.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `label` | text, up to 32 | required | Not empty. Emoji and wide letters become `?` |
| `value` | 0..100, or text, up to 32 | `""` | A number is drawn as a bar |

### `scene.show`

Shows a [scene](#scenes), in place of the one with the same `id`. The parameters are the scene. A new one stands in front of
those that are there; one that is shown again keeps its place.

### `scene.update`

Changes a scene that is shown, without sending all of it again. The parts are carried out in this order: `remove`, `set`,
`push`. If one of them is wrong nothing changes.

```json
{"jsonrpc":"2.0","method":"scene.update","params":{"id":"load","push":{"cpu":[41.5]},"set":[{"type":"text","id":"now","at":[1,0],"text":"42 %"}]}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | text, up to 64 | required | Of the scene |
| `set` | list of elements | `[]` | New ones come in front; one with an `id` that is there takes its place. Here each needs an `id` |
| `push` | object | `[]` | Values for charts: `{"id of the chart": [oldest, ..., newest]}` |
| `remove` | list of texts | `[]` | Elements to take out, by `id` |

An element in `set` replaces the old one completely: fields that are left out have their defaults, not the old values.
A sonar and a gauge go on from where they are.

### `scene.remove`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | text, up to 64, or `null` | `null` | Which scene; left out or `null` for all of this program |

### `part.set`

For a program that has only a part of the terminal, such as a pane of tmux. The monitor cannot know where that is. So the
program writes [two marks](#the-marks) into its text, into the first and into the last cell of its part, and tells with this
call which ones they are, and how large the part is.

```json
{"jsonrpc":"2.0","id":9,"method":"part.set","params":{"marks":"3f09a1c27be45d86","cols":60,"rows":20}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `marks` | 16 hexadecimal digits | required | Made by chance, in small letters: 8 for the first mark, then 8 for the last |
| `cols` | whole number 1..4096 | required | Width of the part |
| `rows` | whole number 1..4096 | required | Its height |

- **Scenes over the text count from there.** Without `area` a scene has the whole part; an [area](#area) counts from its
  first cell, a negative one from its right or lower edge. Nothing leaves the part: no light, no letter, and an opaque scene
  hides nothing beside it. Scenes with `"place": "idle"` have the whole screen, as always.
- **While the marks are not found, these scenes are not shown.** That is so when one of them is missing or there twice, or
  when they are not as far apart as `cols` and `rows` say, as for a moment while tmux moves its panes, or for as long as it
  shows another window. The scenes come back with the marks, without a call.
- When the part gets another size, call it again, write the last mark to its new place, and a blank to the old one.
- `cols` and `rows` in the state of the monitor are those of the part from now on. The event [`resize`](#resize) does not
  come for a size that the program has told itself.
- It stays until the connection ends, also after `release`; until then there is no way back to the whole screen. After `hello`
  with `keep` it is `refused`, since kept connections have everything in common.

#### The marks

A mark is one cell with the character U+10EEED, followed by 8 of the signs below, one for each digit. In the example above
the first cell has `3f09a1c2` and the last one `7be45d86`. tmux takes them for letters and moves them along with the text,
as long as it runs in UTF-8. The monitor draws, copies and reads them out as blanks.

The two cells belong to the marks. Write them again after whatever has written over them, such as clearing the screen, and
write blanks there before you leave.

| Digit | Sign |
|---|---|
| `0` | U+0305 |
| `1` | U+030D |
| `2` | U+030E |
| `3` | U+0310 |
| `4` | U+0312 |
| `5` | U+033D |
| `6` | U+033E |
| `7` | U+033F |
| `8` | U+0346 |
| `9` | U+034A |
| `a` | U+034B |
| `b` | U+034C |
| `c` | U+0350 |
| `d` | U+0351 |
| `e` | U+0352 |
| `f` | U+0357 |

### `idle.set`

Shows the idle screen now, or goes back to the terminal. It is the process radar, or a scene with `"place": "idle"`.
`true` is refused while the settings or the boot log are on the tube, while the monitor has something else to say, for
instance that the shell has ended, and for five seconds after the user has ended the idle screen. Both are refused while
another channel is on the tube.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `on` | `true` or `false` | required | |

### `release`

Takes nothing. Gives back all that this program holds, claims or shows: values, lamps, keys and scenes. The connection
stays, and so does the [part of the screen](#partset) that the program has told.

## Scenes

A scene is a list of elements, drawn with the light of the tube over the text of the channel. The terminal does not know
of it: keys and mouse reach the program as if it were not there, and a copy of the text does not contain it.

```json
{"jsonrpc":"2.0","id":6,"method":"scene.show","params":{
  "id": "target", "view": [100, 60], "area": {"col": -41, "row": 1, "cols": 40, "rows": 12}, "opaque": true,
  "elements": [
    {"type": "rect", "at": [1, 1], "size": [98, 58], "light": 0.5},
    {"type": "circle", "center": [50, 30], "radius": 20, "fill": 0.2},
    {"type": "line", "id": "hand", "points": [[50, 30], [50, 12]], "spin": 60},
    {"type": "text", "at": [50, 55], "text": "LOCKED", "align": "center", "tone": "bright", "blink": 1}
  ]}}
```

(Here on several lines to be read; on the wire it has to be one.)

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | text, up to 64 | required | To change, replace or remove it later. Other programs may use the same one |
| `place` | `"terminal"` or `"idle"` | `"terminal"` | Over the text, or instead of the process radar when nobody is there |
| `area` | object or `null` | `null` | A part of the terminal, see below; `null` for all of it |
| `view` | two numbers above 0, or `null` | `null` | Units of its own, see below |
| `opaque` | `true` or `false` | `false` | Hides the text, the cursor and the pictures of the terminal under the area |
| `elements` | list of elements | `[]` | Later ones stand in front |

### Area

Cells of the terminal. A negative column or row counts from the right or the lower edge, so that a scene keeps to its
corner when the window changes. What reaches beyond the screen is cut off. After [`part.set`](#partset) all of this is meant
within the part of the program.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `col` | whole number -4096..4096 | required | First column, from 0 |
| `row` | whole number -4096..4096 | required | First row, from 0 |
| `cols` | whole number 1..4096 | required | Width |
| `rows` | whole number 1..4096 | required | Height |

### Coordinates

A position is `[x, y]`, from the upper left corner, with parts of a unit if you like. A size is `[width, height]`.

- **Without `view`** they count columns and rows of the area: `[0, 0]` is the corner of the first cell, `[0.5, 0.5]` its
  middle. That suits what stands next to text. Cells are higher than wide; a radius counts rows, and circles are round.
- **With `view`** the scene has units of its own: `"view": [100, 60]` is 100 wide and 60 high, fitted into the middle of
  the area with one scale for both axes. That suits drawings, which then look the same in every window.

All numbers of a position lie within -10000..10000. Angles are in degrees, clockwise, 0 is straight up.

Letters always stand in the cells of the terminal: a text goes to the cell its position is in and does not grow with
`view`.

## Elements

Every element has a `type` and these fields:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | text, up to 64 | `"#0"` | Needed to change it later, and unique in its scene. The default is its place in the list |
| `blink` | 0 or 0.5..60 | `0` | Seconds of one on and one off together, rounded to half seconds: 0.7 is 0.5, 0.8 is 1. 0 for steady |

Everything that is drawn with lines, which is all but [`text`](#text) and [`sonar`](#sonar), also has these:

| Field | Type | Default | Meaning |
|---|---|---|---|
| `light` | 0..2 | `1` | 1 is the light of text, less is dimmer, more is hotter |
| `width` | 0.5..16 | `1.5` | Of the line. It grows with the monitor |
| `spin` | -360..360 | `0` | Degrees a second around its middle, clockwise |

### `text`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `at` | position | required | The cell of the first letter; of the middle or the last one with `align` |
| `text` | text, up to 256 | required | One line. It replaces the letters under it |
| `align` | `"left"`, `"center"` or `"right"` | `"left"` | |
| `tone` | `"dim"`, `"normal"`, `"bright"` or `"inverse"` | `"normal"` | `inverse` is dark on light |

### `line`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `points` | list of positions, at least 2 | required | From one to the next |

### `polygon`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `points` | list of positions, at least 3 | required | The last one is joined to the first |
| `fill` | 0..2 | `0` | Light inside; 0 for none |

### `rect`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `at` | position | required | Upper left corner |
| `size` | size | required | |
| `fill` | 0..2 | `0` | Light inside; 0 for none |

### `circle`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `center` | position | required | |
| `radius` | 0..10000 | required | |
| `fill` | 0..2 | `0` | Light inside; 0 for none |

### `arc`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `center` | position | required | |
| `radius` | 0..10000 | required | |
| `from` | -10000..10000 | required | Degrees, 0 is straight up |
| `to` | -10000..10000 | required | Degrees. Clockwise when it is more than `from`, counter-clockwise when it is less: 90 to 0 is a quarter, not three. Once around at most |

### `dot`

| Field | Type | Default | Meaning |
|---|---|---|---|
| `at` | position | required | |
| `width` | 0.5..16 | `3` | Its size |

### `sonar`

A widget: a turning beam that makes echoes light up. Send the echoes as often as you like. Each moves, comes or goes when
the beam strikes it, so nothing has to be animated by the program. The process radar of the app is made of it.

```json
{"jsonrpc":"2.0","id":7,"method":"scene.show","params":{"id":"sonar","opaque":true,"view":[100,100],"elements":[
  {"type":"sonar","id":"sonar","center":[50,50],"radius":46,"sweep":4,"rings":[{"at":0.5,"label":"10"}],
   "echoes":[{"id":"a","bearing":40,"distance":0.6,"size":0.5,"label":"KESTREL"},{"id":"b","bearing":210,"distance":0.3}]}]}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `center` | position | required | |
| `radius` | 0..10000 | required | |
| `sweep` | 0 or 1..60 | `5` | Seconds of one turn; 0 for no beam |
| `rings` | list, up to 12 | `[]` | See below |
| `scale` | `true` or `false` | `true` | Ticks on the rim, a cross, and 000, 090, 180, 270 where there is room |
| `echoes` | list, up to 512 | `[]` | See below. Each `id` once |

#### Rings

| Field | Type | Default | Meaning |
|---|---|---|---|
| `at` | 0..1 | required | Share of the radius |
| `label` | text, up to 8 | `""` | Written beside it |

#### Echoes

| Field | Type | Default | Meaning |
|---|---|---|---|
| `id` | text, up to 64 | required | An echo with the same one is the same thing in another place |
| `bearing` | -10000..10000 | required | Degrees, 0 is straight up, clockwise |
| `distance` | 0..1 | required | Share of the radius |
| `size` | 0..1 | `0.3` | |
| `light` | 0..1 | `0.5` | What it keeps between two passes of the beam |
| `label` | text, up to 32 | `""` | Written beside it, with a mark around the echo. The first ones in the list get the best places |

### `chart`

A widget: values that move to the left as new ones come. Give it a size and a `capacity`, then `push` values with
[`scene.update`](#sceneupdate); it glides by itself.

```json
{"jsonrpc":"2.0","id":8,"method":"scene.show","params":{"id":"load","elements":[
  {"type":"chart","id":"cpu","at":[1,1],"size":[30,8],"kind":"area","capacity":120,"min":0,"max":100,"grid":[3,5]}]}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `at` | position | required | Upper left corner |
| `size` | size | required | |
| `kind` | `"line"`, `"bars"` or `"area"` | `"line"` | |
| `values` | list of numbers, up to 1024 | `[]` | Oldest first; the newest is at the right |
| `capacity` | whole number 2..1024 | `60` | So many fit side by side. With `values`, as many as there are |
| `min` | -1000000000000000..1000000000000000, or `null` | `null` | Lower edge; `null` fits it to the values |
| `max` | -1000000000000000..1000000000000000, or `null` | `null` | Upper edge, above `min` |
| `grid` | two whole numbers up to 40, or `null` | `[0, 0]` | Lines across and down behind it; `null` for no frame either |

### `gauge`

A widget: a dial with a needle that follows its value with a little inertia. To move it, `set` it with a new `value`.

```json
{"jsonrpc":"2.0","method":"scene.update","params":{"id":"panel","set":[
  {"type":"gauge","id":"trace","center":[20,20],"radius":15,"max":100,"value":64,"label":"TRACE"}]}}
```

| Field | Type | Default | Meaning |
|---|---|---|---|
| `center` | position | required | |
| `radius` | 0..10000 | required | |
| `value` | -1000000000000000..1000000000000000 | required | |
| `min` | -1000000000000000..1000000000000000 | `0` | Left end of the scale |
| `max` | -1000000000000000..1000000000000000 | `1` | Right end, above `min` |
| `ticks` | whole number 1..20 | `5` | Spaces between the long ticks |
| `label` | text, up to 32 | `""` | Under the needle |

## Events

The monitor sends them on its own, as notifications without `id`. They can come between a call and its answer. Ignore
names you do not know: there will be more.

A program hears of what changes after `hello`, whatever changed it. It does not hear of values that it set itself.

### `key`

A key that the program has claimed. When the user turns to another channel while the key is down, `release` comes as well.

```json
{"jsonrpc":"2.0","method":"key","params":{"key":2,"action":"press"}}
{"jsonrpc":"2.0","method":"key","params":{"key":2,"action":"release"}}
```

### `resize`

The terminal has another size. A scene without `area` and those with `view` adapt by themselves. A program that has told
its part with [`part.set`](#partset) knows its size better, and does not hear this.

```json
{"jsonrpc":"2.0","method":"resize","params":{"cols":120,"rows":40}}
```

### `shown`

The channel has come on the tube or left it.

```json
{"jsonrpc":"2.0","method":"shown","params":{"shown":false}}
```

### `idle`

The idle screen has come or gone.

```json
{"jsonrpc":"2.0","method":"idle","params":{"idle":true}}
```

### `values`

A value has changed, because the user or another program wanted it. The parameters have the field `values` with all of
them, as in [`monitor.get`](#monitorget).

## Errors

```json
{"jsonrpc":"2.0","id":3,"error":{"code":-32602,"message":"brightness must be a number from 0 to 1"}}
```

The message is for the programmer and says where in the parameters the mistake is, such as `elements[2].points[0]`. Its
wording may change; rely on the code.

| Code | Name | When |
|---|---|---|
| -32700 | `parse` | The line is not JSON, or not UTF-8 |
| -32600 | `request` | It is JSON, but not a call: no `"jsonrpc": "2.0"`, no method, a batch, a line that is too long, a second `hello` |
| -32601 | `method` | There is no such method |
| -32602 | `params` | A field is missing, unknown, or has a wrong value. Nothing was changed |
| -32000 | `refused` | It makes no sense now: no scene with this `id`, too many scenes, no answer from the monitor |
| -32001 | `greeting` | The first call was not `hello`, or it came too late. The monitor hangs up |
| -32002 | `token` | No open channel has this token. The monitor hangs up |
| -32003 | `tooFast` | Too many calls, see below |

## Limits

They are there so that no program can stop the terminal. A game does not come near them.

| Limit | Name | What happens beyond it |
|---|---|---|
| 262144 bytes a line | `lineBytes` | The line is skipped, error `request` without an `id` |
| 240 calls a second | `callsPerSecond` | That call is not carried out, error `tooFast`. Then the monitor stops reading for a tenth of a second |
| 480 calls at once | `burst` | So many can be saved up before the limit above counts |
| 4096 bytes a call | `bytesPerCall` | A longer line counts as several calls, one for each time this fits into it |
| 8 programs a channel | `clientsPerChannel` | `hello` is refused. Every open connection counts, also those with `keep` |
| 32 programs | `clients` | The same, for all channels together |
| 5 seconds for `hello` | `greeting` | Error `greeting`, and the monitor hangs up |
| 1048576 bytes not read | `unreadBytes` | The monitor hangs up: read what it sends, or call without `id` |
| 8 scenes a program | `scenes` | Error `refused` |
| 512 elements a scene | `elements` | Error `params` or `refused` |
| 4096 points a scene | `points` | The same, for all its lines and polygons together |
| 512 echoes a sonar | `echoes` | Error `params` |
| 1024 values a chart | `values` | Error `params`. Of pushed values the oldest ones go |
| 256 characters a text | `text` | Error `params` |
| 64 characters an `id` | `id` | Error `params` |
| 32 characters a name or label | `name` | Error `params` |

All sonars of a scene together have at most 2048 echoes, and all its charts have room for at most 16384 values: beyond
that `scene.show` and `scene.update` are `refused` and change nothing.

One picture has room for 16384 strokes; they may cover the screen 8 times over, and texts 2 times over. A side of a
polygon is one stroke, a circle 30 to 80, a whole screen with `fill` about 240, a sonar 200 to 900. What lies outside the
area takes no room, but the monitor does not look at more than three times as many strokes as it can draw. Every program
of the channel has an even share of all that, and gets what the others leave. When a program wants more than its share,
the last elements of its scenes are missing; the calls are answered as usual. A sonar writes at most 48 labels, of the
first echoes in the list that have one.

Connecting anew does not help: what a program has used up counts for the next one of the same channel, and `hello` can
be answered with `tooFast`, too.

With 64 calls unanswered the monitor stops reading until it has answered some. To see whether you are too fast, wait for
the answer of every tenth update or so.

Send what has changed, about 20 to 30 times a second at most. Widgets move by themselves between two updates, and `spin`
and `blink` need none at all.

## What it cannot do, and why

A program gets no power over the user. There is no call to

- type into a shell or run a command,
- read the text of the screen, the clipboard, keys on the keyboard, or anything of another channel,
- change a setting that is stored, turn sound on, or raise effects above what the user allows,
- open a window, a page or a file,
- draw in a colour of its own: a scene is light on the same phosphor.

So it does no harm to run a program that uses the interface, no more than any other program in a terminal.

The other side of it: the token is in the environment, and other programs **of the same user** can read that. They could
do all this and far more without it. Other users cannot reach the socket: its folder belongs to the user alone. A token
is only good for its own channel, and only until its shell ends. Please do not write it to a file or print it.

Escape sequences would also work over ssh, but any file that is printed with `cat` could send them. That is why there
are none.

## Versions

This is version 2 of the protocol. `hello` answers with the version the monitor knows, in `protocol`.

- Version 2: [`part.set`](#partset) is new.
- The number grows by one when something is added: a method, a field, a value, an element, an event.
- What exists keeps its name and its meaning. A program that was written for an older version goes on working.
- A monitor refuses methods and fields it does not know. So before using something newer than version 1 look at `protocol`
  in the answer of `hello` first, and do without it if the number is lower.
- Ignore events and fields of answers that you do not know.

## Recipes for a game

**All of it in one program.** [Slack Water](../sdk/examples/slack-water/README.md#the-monitor) is a small game of text that
does most of what follows. Its guide says which file answers which question, and where to add a call of your own.

**A place of its own.** Switch to the alternate screen (`ESC [ ? 1049 h`), read keys from stdin as always, and draw text
with escape sequences. Add scenes for what text cannot do. Say goodbye in a handler for Ctrl+C and for the end of the
program; what was held is given back even if that never runs.

**Somebody is breaking in.** Each call lasts a moment, nothing has to be undone:

```json
{"jsonrpc":"2.0","method":"effect.play","params":{"name":"glitch"}}
{"jsonrpc":"2.0","method":"lamps.set","params":{"fault":1}}
{"jsonrpc":"2.0","method":"monitor.set","params":{"phosphor":"p7","interference":0.7,"load":1}}
{"jsonrpc":"2.0","method":"osd.show","params":{"label":"TRACE","value":35}}
```

**A trace that comes closer.** A gauge, and `osd.show` with a number for the bar. Let `load` rise with it: the picture
sags and the hum gets rougher, which is felt before it is noticed.

**Tools on the keys.** Claim `1` to `5` with short legends, light the one that is active, and give them back with `null`
when the tool is gone. Keep a way on the keyboard, too: the keys are small, and not everybody uses a mouse.

**A map.** One scene with `view` for streets and buildings, shown once, and a second one in front for what moves. Then an
update carries only the moving parts.

**The screen for when nobody is there.** A scene with `"place": "idle"` replaces the process radar for as long as the
program runs. `idle.set` shows it at once, for a cutscene.

**Another machine.** `phosphor`, `fontSize`, `glass` and `burnIn` make another monitor of it. After `fontSize` wait for
`resize` before you draw.

**A clean tube.** What stands still for minutes burns a trace into the tube, and that is not given back with the rest. Play
the effect `degauss` before you leave.

**Without Retro-Term.** Ask `isRetroTerm()` of the client, or look for `RETRO_TERM_SOCKET`. Make the monitor an extra,
not a condition.

**Politeness.** Look at `shown`: in the background a game can rest. Look at `reducedMotion`, and do not let anything
flash that way. Use `sound` to decide whether a hint has to be seen as well.
