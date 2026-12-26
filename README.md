# Retro-Term

A real terminal inside a worn 1979 CRT monitor, for macOS. The monitor, its light and the curved glass are drawn with
WebGPU; the shell behind it is your own.

![Retro-Term with the amber phosphor](docs/screenshots/amber.png)

- Your own shell in a real terminal: zsh, bash, fish, nushell, elvish or any other. vim, htop, tmux, ssh and Claude Code work in it.
- Five phosphors with their own afterglow. The tube burns in a little, and degaussing takes the ghosts out again.
- Eight channels, each with a shell of its own, and a lamp when one of them needs you.
- Pictures in the text, a radar of your running processes, and a hum that follows the load of the machine.
- Links, a search through everything printed so far, copying without the mouse, and folders that new channels take over.
- A list of everything the monitor can do, one shortcut away. Channels come back after a restart, and a closed one for 10 seconds.
- Careful with you: it asks before pasted lines run at once, and no other app can listen while you type a password.
- Five keys on the case that do what you want them to.
- An interface for programs: a script or a game can turn the knobs, take the keys and draw its own sonar on the tube.
- AppleScript, when you turn it on: other apps can open, show and close channels.
- Settings on the tube itself, worked with the keyboard or the mouse, every shortcut included.
- Quiet when you want it: effects can be turned down or off, macOS Reduce Motion is respected, sound is off by default.

## Run

Needs an Apple silicon Mac, Node 22.12 or newer and pnpm.

```sh
pnpm install
pnpm dev            # with hot reload
pnpm build && pnpm start
pnpm dist           # unsigned app in release/
```

## Controls

| On the monitor | What it does |
|---|---|
| BRT, GLOW, INT | Brightness, glow around the text, interference. Drag up or down, or scroll |
| PHOSPHOR | Phosphor of the tube: COLOR, ICE, GREEN, AMBER, P7. Drag, scroll, click the knob for the next one, or a lamp for that one |
| The five keys | At first New Channel, Find, Process Radar, Degauss (COIL) and Full Screen. Any command or text of yours can go there, see Settings |
| CH | The channels, up to 8, each with a shell of its own. Click a lamp for that channel, click the knob, drag or scroll for the next open one |
| Speaker | Sound on or off; off by default |
| Lamps | Power, activity, last command failed, a channel calls |
| Name plate | Settings |
| Bare metal | Drag it to move the window; its edges resize it |

The monitor keeps its size when the window changes; the tube takes the rest. How large knobs, keys and housing are is set
under CHASSIS on page 6 of the settings. The compact monitor is only the tube with its frame. In full screen (a space of
its own) there is no housing either: move the mouse to the lower edge, and the controls come out.

| Shortcut | |
|---|---|
| Cmd+C, Cmd+V, Cmd+A | Copy, paste, select all |
| Cmd+K | Clear everything but the prompt |
| Cmd+F | Find in everything printed so far. Up and Down go from match to match, Return takes the one you see into copy mode, Esc ends it all. Cmd+G and Cmd+Shift+G go on without the line |
| Cmd+Shift+C | Copy mode: move over the text with the arrows or the keys of vi, select with Shift, `v` or `V`, copy with `y`, leave with Esc |
| `y` | Right after selecting with the mouse: copies it, once. Can be turned off |
| Cmd+Shift+O, Cmd+triple click | Select all that the last command has printed, or the one under the pointer |
| Cmd+Shift+P | A list of all commands, channels and settings, see below. Type a few letters or initials |
| Cmd+Up, Cmd+Down | The previous and the next prompt |
| Cmd+click | Open the link or address under the pointer. Hold Cmd to see where it leads |
| Cmd+=, Cmd+-, Cmd+0 | Text size |
| Cmd+T, Cmd+W | New channel, in the folder of this one; close channel. While something runs there, Cmd+W asks for a second press |
| Cmd+Shift+T | Bring a closed channel back, with all that runs in it, for 10 seconds |
| Cmd+Option+1 to 8, Cmd+Shift+[ and ] | That channel, the previous and the next open one |
| Cmd+J | The channel that calls |
| Cmd+, | Settings, on the tube |
| Ctrl+Option+T | Drop the monitor down from the top edge, from any app; send it away when it is in front |
| Cmd+1 to Cmd+5 | Phosphor, in the order of the switch |
| Ctrl+Option+1 to 5 | The five keys |
| Cmd+Shift+D | Degauss: takes the burn-in out of the tube |
| Cmd+Shift+R | Radar of your running processes. It also comes on by itself after 5 minutes |
| Cmd+Shift+M | Compact monitor: without the housing, and back |
| Ctrl+Cmd+F | Full screen |
| Cmd+Shift+E | Effects: full, subtle, off |
| Cmd+Shift+S | Sound |
| Cmd+Shift+K | Move the keyboard to the controls: Tab, arrows and Space work them, Esc returns to the shell |

![The list of commands, channels and settings](docs/screenshots/palette.png)

`exit` closes a channel, and the last one switches the monitor off. A double click resets a knob. Files dropped on the
glass are typed as paths, quoted for the shell. The right mouse button opens a menu; over a word it can look that up, over a
file it can show it. A click into the command you are typing moves the cursor there.

A channel calls when a command that ran longer than 10 seconds ends, or when a program in it asks for you: its lamp
blinks, and with sound on there is a chime. What a program says about its progress is a line of light at the top of the
tube, and a steady lamp for its channel. A small padlock beside the text says that macOS lets no other app listen: while a
password is typed, or as long as you want (Secure Keyboard Entry in the menu), for passwords behind ssh or in tmux.

`imgcat picture.png` shows a picture in the text (up to 4096 x 4096 pixels and 24 MB); programs that speak the iTerm2,
sixel or kitty protocol do so, too, also with films, and inside tmux when `allow-passthrough` is on there.

## Settings

![The settings, drawn on the tube](docs/screenshots/settings.png)

Cmd+, or the name plate opens them. Arrows choose and change, 1 to 9 and 0 turn the page, `/` finds a setting, R resets a
row, U undoes, Esc closes. The mouse does all of it, too. A change applies and is stored at once.

| Page | |
|---|---|
| 1 Picture | Phosphor, brightness, glow, interference, effects, text size, burn-in, dust on the glass, degauss |
| 2 Behaviour | Boot sequence, reaction to the load, pictures line by line, when the radar comes on, whether channels come back |
| 3 Text & Keys | Copying with `y` or by selecting, asking before pasting, guarding passwords, Option as Alt, length of the history |
| 4 Sound | On or off, volume, mains hum, key clicks |
| 5 Calls | After how long a command calls, whether programs may, whether the Dock shows it |
| 6 Window | The drop-down shortcut and whether it hides by itself, size of the chassis, compact monitor |
| 7 Programs | The shell of new channels, asking before something running is closed, the clipboard, pictures from files, the interface for programs, AppleScript |
| 8 Buttons | What the five keys do: a command, a text with or without Return, or nothing |
| 9 Keys | Every shortcut, with a keyboard that shows what is free |
| 0 Service | Versions, graphics, shell, open channels, reset of everything |

They are kept in `~/Library/Application Support/Retro-Term/settings.json`.

## Programs can work the monitor

![A program draws its own sonar on the tube](docs/screenshots/sonar.png)

In every shell there is the command `retro`:

```sh
retro osd "ACCESS GRANTED"
retro effect glitch
retro set phosphor=green load=0.9
retro release
```

Programs in any language can do more over a socket: hold the phosphor, the knobs and the lamps, take over the five
keys, play the sounds of the monitor, and draw lines, dials, charts and a sonar over their text or on the idle screen.
What they set goes when they go, and your hand on a knob always wins. `sdk/` has a client for Node and examples; try
them inside Retro-Term:

```sh
node sdk/examples/sonar.mjs
```

[docs/api.md](docs/api.md) describes every call. It can be turned off on the page Programs.

## AppleScript

The app that `pnpm dist` builds has a scripting dictionary. Turn on APPLESCRIPT on the page Programs, and macOS asks once
for each app that wants to use it:

```applescript
tell application "Retro-Term"
  set work to new channel in folder "/tmp"
  if busy of channel 1 then show channel 1
  press "Degauss"
end tell
```

A script can list, open, show and close channels and press the commands of the menu. It cannot type into a channel, nor
read or copy its text, and closing a channel with a running program always asks you. Programs inside the channels are
refused: they have `retro`.

## Test

```sh
pnpm check                      # types, lint and unit tests
pnpm build && pnpm test:e2e     # the real app, in hidden windows
```

The e2e tests run what is in `out/`, so build first. They use a temporary home folder and never touch your clipboard.

The app reads these variables. The tests set them; some help by hand, too.

| Variable | |
|---|---|
| `RETRO_TERM_USER_DATA` | Folder for the settings |
| `RETRO_TERM_SHELL` | Path of the shell |
| `RETRO_TERM_NO_GPU=1` | As if there were no graphics adapter |
| `RETRO_TERM_E2E=1` | Test run: hidden window, no boot sequence, own clipboard, no sound, no Dock, no global shortcut |
| `RETRO_TERM_BOOT=1` | In a test run: with the boot sequence |
| `RETRO_TERM_LOAD=0.5` | In a test run: the load of the machine, 0 to 1 |
| `RETRO_TERM_TAKEN=Ctrl+Alt+T` | In a test run: a shortcut that another app holds |

`docs/PRD.md` holds the requirements; the IDs in test titles refer to it.

## Known limits

- One window with up to 8 channels, no splits. tmux works.
- Shell integration (fault lamp, calls, folder of a new channel, jumping between prompts) covers zsh, bash, fish
  and elvish, and nushell by what it reports itself. Other shells run plain. fish and nushell have not been tried on a
  real one yet.
- The padlock cannot see a password that is asked for on another host, in tmux, or by a program that draws its own dots.
- The interface for programs does not reach through ssh, and tmux needs a line in its configuration, see `docs/api.md`.
- AppleScript, and pictures that programs hand over in shared memory, work only in the app that `pnpm dist` builds.
  Scripts from tmux, cron and launch agents are refused.
- Icons in prompts need an installed Nerd Font. Without one they stay blank.
- The app is not signed, so other Macs will refuse to open it at first.
- HDR highlights, sound, input methods, resizing with a real mouse, VoiceOver, the drop-down, the Dock,
  AppleScript and the way into full screen and back have not been checked by hand yet. The whole list:
  [docs/PRD-V5.md](docs/PRD-V5.md).
