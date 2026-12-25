# Monitor v3: design

Requirements: [`docs/PRD.md`](../../PRD.md), priority V3 (4.1, 4.2, 4.7, 4.8, 4.11, 4.25 to 4.30). Plan and task split: [`plans/2026-12-25-monitor-v3.md`](../plans/2026-12-25-monitor-v3.md). The owner asked for autonomous work without questions, so every choice below that the brief does not make is ours and is listed in PRD section 10.

## Intent

1. Clear the PRD backlog, links first; splits stay out.
2. Any shell, not only zsh.
3. The window ends where the monitor ends: no invisible rim, and its edges resize it.
4. The channel switch and a new, identical phosphor switch stand at the right, next to the grille, at every window size.
5. The five square keys are free for the user, set in the settings.
6. An API that programs in the terminal use to work the monitor and to draw on it. The app's own radar is drawn through the same code. The owner will build a hacking game on it, so behaviour must be replaceable: another sonar, an animated chart, own meaning for the keys.

**Anti-goals.** A program must not get power over the user through the API: it cannot type into a shell, read the clipboard or another channel, change a stored setting or turn sound on. The API must not become a second renderer with its own look: everything it draws is light in the same phosphor, through the same passes.

## Window

- `WINDOW_MARGIN` goes. The body fills the window, with corners of at least 16 pt, the radius macOS 27 gives to frameless windows. macOS draws the shadow (`hasShadow: true`); it takes the shape from the picture, so main calls `invalidateShadow()` after a frame with a new layout has been drawn.
- Measured: AppKit offers resizing 2 pt to either side of the window's border. Before, the border lay 14 pt outside of the visible edge. Now both are the same line. Drag regions keep 4 pt away from it.
- Full screen (Ctrl+Cmd+F) and Zoom are commands; a double click on the top strip does what the user chose for title bars in System Settings.

## Chassis

From the right edge inwards: grille, channel switch, phosphor switch, five keys. Gaps are fixed multiples of the scale, so the group keeps together and moves with the right edge; knobs and lamps keep to the left edge. What grows with the window is the bare metal between lamps and keys.

The phosphor switch is the channel switch with five positions. Its lamps have the colours of the phosphors; the chosen one is bright, the others glimmer. Legend: PHOSPHOR.

The keys have a lamp each and a legend of up to six letters stamped above. The legend follows what the key does: `NEW`, `FIND`, `RADAR`, `COIL`, `FULL`; for typed text its first word; for a key that a program has claimed, what the program says. The body is rendered anew when a legend changes.

## Programmable keys

`settings.buttons` holds five actions: nothing, a command from the command table, or a text for the shell, with or without Return. Defaults: New Channel, Find, Process Radar, Degauss, Full Screen. The commands `button-1` to `button-5` (Ctrl+Option+1 to 5) press them from the keyboard. A key shows a steady lamp when its command is a switch that is on (sound, boot sequence, the chosen phosphor, radar, find, settings).

A program may claim keys while its channel is shown. A claimed key does nothing of its own; the program gets an event for press and release.

## Links

- OSC 8: our own store, bounded (NFR-09): 4,096 different targets per channel of at most 2,048 characters, the oldest go first; xterm's own store stays unused.
- Plain addresses: `http`, `https`, `file`, `mailto` and `ftp`, found in the logical line under the pointer only, across wrapped rows; trailing punctuation and unpaired brackets are left out.
- Holding Cmd over a link underlines it and turns the pointer into a hand; Cmd+click opens it. A plain click stays what it was, a selection or a mouse report. The context menu has Open Link and Copy Link.
- Main opens it, and only the schemes above. A `file` link to anything that would run (an app, a script, a binary with the execute bit) is shown in the Finder instead of opened. The whole target of an OSC 8 link stands in the OSD while Cmd is held, because its text can say something else.

## Terminal backlog

- **Find** (Cmd+F): one line at the bottom of the tube over the terminal, matches lit in the text, the current one inverse, `3/17` beside it; Return and Cmd+G go up, Shift+Return and Cmd+Shift+G go down; Esc closes and returns to where the view was, Return on a match leaves the view there. Plain text, case is ignored unless the search has a capital.
- **OSC 52**: write only, at most 1 MB, only for the channel shown while the window has the focus, with an OSD `COPIED`; a query is not answered. Setting `clipboardWrite`.
- **Kitty keyboard protocol**: flags 1, 2, 4, 8, 16 with the push, pop and query sequences, one stack of 16 for each screen buffer. With flags 0 nothing changes, INPUT-02 (Option types Polish letters) holds in every mode.
- **OSC 7**: the working directory of each channel. A new channel starts where the shown one is. **Prompt jumps**: Cmd+Up and Cmd+Down go to the previous and next OSC 133 mark A.
- **Dropping files** inserts their paths, quoted for the shell. **Context menu**: Copy, Paste, Select All, Find, Clear, and for a link Open and Copy.
- **Closing with a job**: Cmd+W on a channel whose foreground process is not its shell asks on the tube: `SLEEP IS RUNNING - AGAIN TO CLOSE`; the same command within 4 s does it. Closing the window or quitting asks with a system dialog, because then nobody may be looking at the tube. Setting `confirmClose`.
- **Ligatures**: arrows and comparison signs that programmers write in two or three characters, drawn on VT323's own pixel grid over the cells they come from. Setting `ligatures`, off by default, because `!=` must be readable as what was typed. The buffer, copying and the cursor do not know of them; the cell under the cursor shows its own letter.
- **VoiceOver**: the live region gets finished lines, at most one message each 250 ms, and a summary instead of a flood; the mirror itself is no longer live.

## Shells

`settings.shell` is empty for the system's shell or a path. Main lists `/etc/shells` and the usual places of Homebrew, MacPorts, Nix and Cargo. Integration (marks, OSC 7, `imgcat`, `retro`) for zsh, bash, fish and nushell through files of our own, never through the user's; every other shell starts plain. fish: `--init-command` sources our file. nushell sends OSC 133 and OSC 7 itself, so it only has to be started as a login shell. A new choice applies to channels opened from then on.

## API

### Approaches

| Way | For | Against |
|---|---|---|
| (a) escape sequences in the terminal's stream | work over ssh, no connection to set up | any file that is `cat`ed could send them, no answers without racing the user's keys, tmux swallows them, they would break NFR-09 |
| **(b) JSON-RPC over a Unix socket, address and token in the environment of each shell** | two-way, events, any language, only processes started from the channel know the token, `cat` cannot reach it | not over ssh without forwarding the socket |
| (c) HTTP or WebSocket on localhost | easy from a browser | reachable by any web page and any user of the machine |

(b). An escape-sequence transport for ssh can be added later on top of the same calls; the schema does not know its transport.

### Shape

```
program --- unix socket ---> main: framing, token, limits, schema ---> page: carries out ---> answer, events back
```

- Main (`src/main/api/`) owns the socket in a private directory (0700), checks each line against `src/shared/api/` and knows which channel a client belongs to. The page (`src/renderer/api/`) owns what clients have asked for.
- Everything a client sets is **held**, not stored: it lies over the user's settings while the client is connected and is gone when it leaves, however it ends. With `keep: true` in `hello` it lives as long as the shell, which is what one-shot scripts need. What several clients hold, the latest wins.
- Holds apply while the client's channel is shown. Another channel, the settings screen and the user's own hand on a knob see the user's settings.
- NFR-08 stands over it: changes of the whole picture (phosphor, brightness, effect level, bell flash, glitch, degauss) go through one gate of three a second, the latest wins.

### Scenes

A scene is a list of elements in the phosphor's light: `text`, `line`, `polygon`, `rect`, `circle`, `arc`, `dot`, and widgets that animate themselves: `sonar`, `chart`, `gauge`. It lies over the text of its channel (`place: "terminal"`), over a chosen area, clear or opaque; or it takes the place of the process radar when nobody is there (`place: "idle"`). Keys and mouse go on to the program, so a full-screen game keeps its input.

Coordinates count columns and rows of the area; with `view: [w, h]` the scene has units of its own, fitted into the area with one scale for both axes, so that circles are round.

The process radar becomes a `sonar` element fed with processes: `src/renderer/scene/` draws, `src/renderer/radar/` only decides which echo stands for which process, and writes the legend.

### For programs

`sdk/` holds a client for Node (one file, no dependencies, with types) and examples; the shell function `retro` covers scripts; `docs/api.md` documents every call. The version of the protocol is a number in `hello`; new calls and fields are added, none change their meaning.

## Left to the builder

File layout inside the folders named above, wording of messages within the limits of the settings screen, figures of the new settings pages.
