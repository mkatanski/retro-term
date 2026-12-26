<p align="center">
  <img src=".github/assets/header.webp" alt="A wide, worn metal monitor. Its amber tube shows RETRO-TERM in bands of glowing lines, and below it: a real terminal inside a worn 1979 monitor" width="100%">
</p>

<p align="center">
  <b>Your own shell, behind the curved glass of a 1979 CRT monitor. For macOS.</b><br>
  vim, tmux, ssh and Claude Code work in it. So do the knobs.
</p>

<p align="center">
  <a href="#install"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-f5c266?style=flat-square&logo=apple&logoColor=cdbfa6&labelColor=2d2d26" alt="macOS on Apple silicon"></a>
  <a href="#how-it-works"><img src="https://img.shields.io/badge/drawn%20with-WebGPU-f5c266?style=flat-square&logo=webgpu&logoColor=cdbfa6&labelColor=2d2d26" alt="Drawn with WebGPU"></a>
  <a href="docs/manual.md#shells"><img src="https://img.shields.io/badge/shell-your%20own-f5c266?style=flat-square&logo=gnubash&logoColor=cdbfa6&labelColor=2d2d26" alt="Shell: your own"></a>
  <a href="#license"><img src="https://img.shields.io/badge/license-PolyForm%20Shield-f5c266?style=flat-square&labelColor=2d2d26" alt="License: PolyForm Shield, source-available"></a>
</p>

<p align="center">
  <a href="#why">Why</a> ·
  <a href="#the-front-panel">Front panel</a> ·
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#first-keys">First keys</a> ·
  <a href="#programs-can-work-the-monitor">Programs</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#documentation">Docs</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset=".github/assets/demo-still.webp">
    <img src=".github/assets/demo.webp" alt="The monitor in use: it runs its self test, a file is edited in vim, the phosphor switch is turned from amber to green, a program draws a sonar on the tube, and the coil degausses the picture" width="100%">
  </picture>
</p>

<p align="center">
  <sub>Every picture on this page is the app itself. The name above, the labels and the diagram below were drawn on the tube by <a href="scripts/pictures/programs">small programs</a>, through <a href="docs/api.md">an interface that yours can use, too</a>.</sub>
</p>

## Why

Terminals that look like a CRT usually lay a filter over flat text and stop there. Retro-Term begins with the object. The
window *is* the monitor: worn metal, a curved tube, knobs that turn, lamps that mean something.

- **It is a real terminal.** Behind the glass runs your own login shell, with your configuration, in a real PTY.
- **It is a real instrument.** The light of the tube is computed, not painted: text flashes up and fades, old text burns
  in, and a coil takes the ghosts out again.
- **It is meant for work.** Effects never hold up a key or the output, and all of them can be turned down or off.

## The front panel

<p align="center">
  <img src=".github/assets/panel.webp" alt="The monitor explains its own front, with lines on the tube that end above each control. Name plate: settings. Knobs: brightness, glow, interference. Lamps: power, output, the last command failed, a channel calls you. Five keys of your own. Switches: phosphor, channels 1 to 8. Loudspeaker: sound" width="100%">
</p>

Drag a knob, scroll over it, or reach it from the keyboard with Cmd+Shift+K. Click a lamp of a switch to go straight there. The five keys take any
command, or a line of text that they type for you. If the metal takes too much room, Cmd+Shift+M leaves only the tube, and
in full screen the controls wait below the lower edge.

What each part does in detail: [the operating manual](docs/manual.md#the-front-panel).

### Five tubes in one

<p align="center">
  <img src=".github/assets/phosphor-color.webp" alt="COLOR" width="18%">
  <img src=".github/assets/phosphor-ice.webp" alt="ICE" width="18%">
  <img src=".github/assets/phosphor-green.webp" alt="GREEN" width="18%">
  <img src=".github/assets/phosphor-amber.webp" alt="AMBER" width="18%">
  <img src=".github/assets/phosphor-p7.webp" alt="P7" width="18%">
</p>

COLOR shows true colour. The others have one phosphor each, and mean it: colours, emoji and pictures all become light of
that one kind. P7 is the double layer of old radar screens, where new text is bluish and leaves a yellow-green trail.

## Features

- **Eight channels**, each with a shell of its own. A lamp blinks when a long command is done or a program waits for you.
  After a restart they come back, each with a fresh shell in its folder.
- **Everything from the keyboard.** Search through all that was printed, a copy mode with the keys of vi, jumps from prompt
  to prompt, and one list of every command, channel and setting.
- **Pictures and films in the text**, by the iTerm2, sixel and kitty protocols, or with `imgcat picture.png`.
- **Careful with you.** Pasted lines that would run at once ask first, no other app can listen while you type a password,
  and Cmd over a link shows where it leads before you click.
- **A radar of your running processes**, when nobody has touched the keys for a while.
- **From any app** the monitor drops down from the top edge of the display, with one shortcut.
- **Settings on the tube itself**, worked with the keyboard or the mouse, every shortcut included.
- **Quiet when you want it.** Sound is off until you turn it on. Reduce Motion is respected, and the picture never flashes
  more than three times a second.

## Install

There is no release yet, so you build it yourself. You need a Mac with Apple silicon, [Node.js](https://nodejs.org) 22.12
or newer and [pnpm](https://pnpm.io).

```sh
git clone https://github.com/mkatanski/retro-term.git
cd retro-term
pnpm install
pnpm dist
```

That leaves `Retro-Term.app` in `release/mac-arm64/`, to be moved to your Applications. It is not signed, so other Macs
will refuse to open it at first. AppleScript needs the command line tools of Xcode to be installed when you build.

Only to look at it, `pnpm build && pnpm start` runs it from the folder.

## First keys

| Shortcut | What it does |
|---|---|
| Cmd+Shift+P | The list of everything the monitor can do. If you remember one, remember this |
| Cmd+1 to Cmd+5 | COLOR, ICE, GREEN, AMBER, P7 |
| Cmd+T, Cmd+Option+1 to 8 | New channel, that channel |
| Cmd+F, Cmd+Shift+C | Find, copy mode |
| Cmd+Shift+D | Degauss |
| Cmd+Shift+R | Process radar |
| Ctrl+Option+T | Drop down, from any app |
| Cmd+Shift+E | Effects: full, subtle, off |
| Cmd+, | Settings |

All of them can be changed. The rest is in [the manual](docs/manual.md#shortcuts).

## Programs can work the monitor

<p align="center">
  <img src=".github/assets/sonar.webp" alt="The tube in green. A program from the examples draws a sonar with a turning beam and five contacts, and a list of them beside it" width="100%">
</p>

A script or a game can turn the knobs, light the lamps, take over the five keys and draw on the tube: lines, dials, moving
charts, another sonar. In every shell there is the command `retro`:

```sh
retro osd "ACCESS GRANTED"
retro effect glitch
retro set phosphor=green load=0.9
```

And there is a [client for Node](sdk/README.md) without dependencies, or a line of JSON over a socket from any other language:

```js
import { connect } from './sdk/retro-term.mjs'

const monitor = await connect({ name: 'game' })
await monitor.set({ phosphor: 'green' })
await monitor.keys({ 1: { legend: 'SCAN' } })
monitor.on('key', ({ action }) => { if (action === 'press') void monitor.effect('glitch') })
```

What a program sets is gone when the program is, however it ends, and your hand on a knob always wins. No call can read
the screen or the clipboard, or type into a shell. Try `node sdk/examples/sonar.mjs` in a channel, then read
[docs/api.md](docs/api.md).

### A whole game to read

<p align="center">
  <img src=".github/assets/slack-water.webp" alt="The tube of an old radar in bluish light with a yellow-green trail. On the left a radar with a turning beam, two shoals, eight ships by their letters and an echo without a name; two ships are in rings because they come too close. On the right the table of the ships, what was said on the radio, and a dial for the generator. Below, a red lamp is lit and the five keys say PORT, STBD, SLOW, STOP and HORN" width="80%">
</p>

Slack Water is a night at the radar of a harbour in fog. It is a game of text for any terminal, and in Retro-Term the monitor
becomes the radar station. What it takes for that is in one folder of about 400 lines, with a small file for each question: how do I
draw something that moves, what if the user turns a knob that I hold? [Its guide](sdk/examples/slack-water/README.md) says
where to begin.

```sh
node sdk/examples/slack-water/main.mjs
```

## How it works

<p align="center">
  <img src=".github/assets/signal-path.webp" alt="Diagram, drawn on an ice-blue tube. In the main process your shell writes to a PTY, which batches and paces the output. In the sandboxed page @xterm/headless parses it into cells. WebGPU then draws each frame in passes: text, pictures and scenes, phosphor afterglow, burn-in, glow, glass. Programs connect to a socket with a token for each channel. What they hold while they run, knobs, lamps, keys and scenes, joins in with the pictures. They cannot read the screen, type or use the clipboard" width="100%">
</p>

Retro-Term is an Electron app in strict TypeScript. [xterm.js](https://xtermjs.org) does what it is best at, parsing and
state, and never draws anything. The picture is made by our own WebGPU passes, metal and rust included: the source has no
image file in it. A single function says where everything is, for the shaders, the controls and the mouse alike, which is why a click on
the curved glass hits the letter you see.

The page runs in a sandbox and loads nothing from the network, and the main process checks every message that comes from it.

## Good to know

- One window with up to eight channels, no splits. tmux works.
- Made and tried on one Mac with Apple silicon. Tests cover what a test can reach. What needs a person has not been checked
  by hand yet: HDR, sound, input methods, VoiceOver, the drop-down, the Dock, AppleScript, the way into full screen and back
  ([the list](docs/PRD-V5.md#4-checks-by-hand-postponed-and-why)).
- fish and nushell have not been tried on a real one yet. Any shell without integration runs plain.
- Programs behind ssh cannot reach the monitor, and tmux needs [a line in its configuration](docs/api.md#where-the-variables-do-not-reach).

## Documentation

- [Operating manual](docs/manual.md): panel, shortcuts, channels, settings, shells, AppleScript.
- [The interface for programs](docs/api.md) and [the client for Node](sdk/README.md).
- [Requirements](docs/PRD.md): what it does and why, each with an ID that the tests refer to.
- [Designs and plans](docs/superpowers): how it got here.

## Contributing

Bug reports, ideas and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) has the setup, the checks and the
rules of the house. Coding agents start with [CLAUDE.md](CLAUDE.md).

## Security

Found a way to make the terminal do what its user did not ask for? Please report it privately, as
[SECURITY.md](SECURITY.md) describes, not in a public issue.

## License

Retro-Term is source-available under the [PolyForm Shield License 1.0.0](LICENSE) © Michał Katański. Use it, at work too,
read it, change it and share it. What the license keeps back is one thing: providing a product that competes with
Retro-Term. The text of the license is what counts, not this summary.

The client for programs in [`sdk/`](sdk) is under [MIT](sdk/LICENSE), so that you can copy it into programs of your own.

Retro-Term stands on [Electron](https://www.electronjs.org), [xterm.js](https://xtermjs.org) and
[node-pty](https://github.com/microsoft/node-pty) (MIT), and on the font [VT323](https://fonts.google.com/specimen/VT323)
(SIL Open Font License 1.1). They stay under their own licenses.
