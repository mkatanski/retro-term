<p align="center">
  <img src=".github/assets/header.webp" alt="A wide, worn metal monitor. Its amber tube shows RETRO-TERM in bands of glowing lines, and below it: a platform for terminal and retro games" width="100%">
</p>

<p align="center">
  <b>A platform for terminal and retro games. For macOS.</b><br>
  The window is a monitor from 1979, and a game can work it: tube, lamps, knobs and keys.<br>
  Behind the glass runs your own shell, so vim, tmux, ssh and Claude Code are at home there, too.
</p>

<p align="center">
  <a href="#install"><img src="https://img.shields.io/badge/macOS-Apple%20silicon-f5c266?style=flat-square&logo=apple&logoColor=cdbfa6&labelColor=2d2d26" alt="macOS on Apple silicon"></a>
  <a href="#how-it-works"><img src="https://img.shields.io/badge/drawn%20with-WebGPU-f5c266?style=flat-square&logo=webgpu&logoColor=cdbfa6&labelColor=2d2d26" alt="Drawn with WebGPU"></a>
  <a href="docs/manual.md#shells"><img src="https://img.shields.io/badge/shell-your%20own-f5c266?style=flat-square&logo=gnubash&logoColor=cdbfa6&labelColor=2d2d26" alt="Shell: your own"></a>
  <a href="#license"><img src="https://img.shields.io/badge/license-PolyForm%20Shield-f5c266?style=flat-square&labelColor=2d2d26" alt="License: PolyForm Shield, source-available"></a>
</p>

<p align="center">
  <a href="#why">Why</a> ·
  <a href="#for-games">For games</a> ·
  <a href="#the-front-panel">Front panel</a> ·
  <a href="#features">Features</a> ·
  <a href="#install">Install</a> ·
  <a href="#first-keys">First keys</a> ·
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

A game in the terminal is made of letters, and in most terminals the window around them is only a frame. Those that look
like a CRT usually lay a filter over the text, and the game does not know that it is there.

Retro-Term is built the other way round. The window *is* the monitor: worn metal, a curved tube, knobs that turn, lamps that
mean something. And it is open to the program that runs in it, so that the machine becomes a part of the game.

- **For any game, tied to none.** The interface speaks of phosphor, lamps, keys and scenes. What they mean is up to the game.
- **An extra, never a condition.** A game stays text that runs in every terminal. Where it finds the monitor, it uses it.
- **Wherever the game runs.** Many of these games are played on another machine. Over plain `ssh` such a game can ask for the
  monitor, and you say yes or no.
- **Games that know nothing of it work as well.** Roguelikes, text adventures, MUDs: what runs in a terminal runs here. The
  light of the tube is computed, not painted, so their letters flash up, fade, and in time burn in.
- **It is a real terminal.** Your own login shell runs in it, with your configuration, in a real PTY. Effects never hold up
  a key or the output, and all of them can be turned down or off.

## For games

<p align="center">
  <img src=".github/assets/slack-water.webp" alt="The tube of an old radar in bluish light with a yellow-green trail. On the left a radar with a turning beam, two shoals, eight ships by their letters and an echo without a name; two ships are in rings because they come too close. On the right the table of the ships, what was said on the radio, and a dial for the generator. Below, a red lamp is lit and the five keys say PORT, STBD, SLOW, STOP and HORN" width="80%">
</p>

| A game can | |
|---|---|
| **Choose the tube** | One of five phosphors, the size of the text, dust on the glass, how much old text stays burnt in |
| **Draw with light** over its text | Lines, dials, moving charts, a sonar with a turning beam |
| **Take over the five keys** | Each with a legend and a lamp of its own |
| **Speak through the machine** | Lamps that blink, a message on the glass, a relay, a bell, the ping of a sonar |
| **Make it suffer** | Interference, a picture that sags under load, tears, or rolls through |
| **Have the last word** | A picture of its own for when nobody is at the keys |

Pictures and films need nothing of ours: they come through the protocols of iTerm2, sixel and kitty, which other terminals
know as well.

What a game sets is gone when the game is, however it ends, and the player's hand on a knob always wins. Sound is heard only
if the player has turned it on. No call can read the screen or the clipboard, or type into a shell.

### Games behind ssh

<p align="center">
  <img src="docs/screenshots/question.webp" alt="The monitor in amber. A game that runs on a server is played there, a radar in letters. In the first row of the tube stands: ada@harbour.example asks for the monitor, 1 once, 2 always, 3 no. The first three keys below the tube have the legends ONCE, ALWAYS and NO" width="80%">
</p>

You type `ssh` as always, and start the game there. If it can work the monitor, one line asks you, and the game goes on
meanwhile. Say ONCE or ALWAYS, and it has the same monitor as a game on your Mac; say NO, and it stays text. There is nothing to
install, neither here nor there. It works in tmux on the server, and in a tmux on your Mac with
[one line in its configuration](docs/manual.md#in-tmux).

### A whole game to read

Both pictures above are Slack Water, a night at the radar of a harbour in fog. It is a game of text for any terminal, and in
Retro-Term the monitor becomes the radar station, over ssh as well. All that it takes for that is in one folder of about 400 lines, with a
small file for each question: how do I draw something that moves, what if the player turns a knob that I hold?
[Its guide](sdk/examples/slack-water/README.md) says where to begin.

```sh
node sdk/examples/slack-water/main.mjs
```

### Start your own

Try the monitor from any shell in it, with the command `retro`:

```sh
retro osd "ACCESS GRANTED"
retro effect glitch
retro set phosphor=green load=0.9
```

For a game in Node there is a [client](sdk/README.md), one file without dependencies, under MIT: `npm install retro-term-sdk`.
This program runs in every terminal, and does more in ours:

```js
import { followMonitor } from 'retro-term-sdk'

console.log('SIGNAL FOUND. Q ENDS IT')
process.stdin.setRawMode(true)

const { input } = followMonitor({ name: 'game' }, (monitor) => {
  if (!monitor) return // it has gone, and the game goes on
  monitor.tell('monitor.set', { phosphor: 'green' })
  monitor.tell('keys.set', { 1: { legend: 'SCAN' } })
  monitor.on('key', ({ action }) => { if (action === 'press') monitor.tell('effect.play', { name: 'glitch' }) })
})
input.on('data', (typed) => { if (String(typed) === 'q') process.exit() })
```

It finds the monitor on your Mac and at the other end of an ssh. From any other language it is a line of JSON over a socket, or
an escape sequence from far away. [docs/api.md](docs/api.md) has every call, both ways to it, and
[recipes for a game](docs/api.md#recipes-for-a-game).

<p align="center">
  <img src=".github/assets/sonar.webp" alt="The tube in green. A program from the examples draws a sonar with a turning beam and five contacts, and a list of them beside it" width="80%">
</p>

The sonar is a smaller example: `node sdk/examples/sonar.mjs`. None of this is for games alone. A script that watches a
server or a long build can work the monitor in the same way.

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

Between two games it is the terminal you work in, with what one expects of that:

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

You need a Mac with Apple silicon and macOS 13 or newer.

1. Download the zip of the [latest release](https://github.com/mkatanski/retro-term/releases/latest), unpack it, and move
   `Retro-Term.app` to your Applications.
2. Open it. macOS refuses, because Apple has not checked this app: that takes a paid membership, which the project does not
   have.
3. If you trust it all the same, open System Settings > Privacy & Security, and choose Open Anyway next to its name
   ([how Apple describes it](https://support.apple.com/guide/mac-help/open-a-mac-app-from-an-unidentified-developer-mh40616/mac)).
   Once is enough for each version.

Each release is built by [a workflow of this repository](.github/workflows/release.yml) from the source you see, and
`SHA256SUMS.txt` beside it has the checksum.

### Build it yourself

What you have built yourself macOS opens without a question. It takes [Node.js](https://nodejs.org) 22.12 or newer and
[pnpm](https://pnpm.io).

```sh
git clone https://github.com/mkatanski/retro-term.git
cd retro-term
pnpm install
pnpm dist
```

That leaves `Retro-Term.app` in `release/mac-arm64/`. AppleScript, and the answer ALWAYS for servers, need the command line
tools of Xcode to be installed when you build.

Only to look at it, `pnpm build && pnpm start` runs it from the folder, without these two.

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

## How it works

<p align="center">
  <img src=".github/assets/signal-path.webp" alt="Diagram, drawn on an ice-blue tube. In the main process your shell writes to a PTY, which batches and paces the output. In the sandboxed page @xterm/headless parses it into cells. WebGPU then draws each frame in passes: text, pictures and scenes, phosphor afterglow, burn-in, glow, glass. Programs connect to a socket with a token for each channel. What they hold while they run, knobs, lamps, keys and scenes, joins in with the pictures. They cannot read the screen, type or use the clipboard" width="100%">
</p>

A program on a server comes in with the output of `ssh` instead of the socket, and only after your yes.

Retro-Term is an Electron app in strict TypeScript. [xterm.js](https://xtermjs.org) does what it is best at, parsing and
state, and never draws anything. The picture is made by our own WebGPU passes, metal and rust included: the source has no
image file in it. A single function says where everything is, for the shaders, the controls and the mouse alike, which is why a click on
the curved glass hits the letter you see.

The page runs in a sandbox and loads nothing from the network, and the main process checks every message that comes from it.

## Good to know

- The platform is young. The only game so far that uses the monitor is the example that comes with it.
- A game behind ssh gets the monitor through ssh and tmux. In GNU screen it stays text, and may show the
  letters `tmux;` once. zellij and mosh have not been tried, and
  nothing is done for them: expect text.
- This version has been tried over ssh to a server on the same Mac. Slow and lossy lines were tried only with an early version
  of it. A server that is really far away, a Mac that sleeps in between, and Wi-Fi that goes and comes back have not been tried yet.
- One window with up to eight channels, no splits. tmux works.
- Made and tried on one Mac with Apple silicon. Tests cover what a test can reach. What needs a person has not been checked
  by hand yet: HDR, sound, input methods, VoiceOver, the drop-down, the Dock, AppleScript, the way into full screen and back
  ([the list](docs/PRD-V5.md#4-checks-by-hand-postponed-and-why), and [that for ssh](docs/PRD-remote.md#12-checks-by-hand)).
- fish and nushell have not been tried on a real one yet. Any shell without integration runs plain.

## Documentation

- For whoever makes a game: [the interface for programs](docs/api.md), [the client for Node](sdk/README.md) and
  [the guide to the example game](sdk/examples/slack-water/README.md).
- For whoever uses the monitor: [the operating manual](docs/manual.md), with panel, shortcuts, channels, settings, shells
  and AppleScript.
- [Requirements](docs/PRD.md): what it does and why, each with an ID that the tests refer to. For ssh and tmux they have
  [a document of their own](docs/PRD-remote.md).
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
