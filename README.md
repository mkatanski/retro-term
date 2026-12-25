# Retro-Term

A real terminal inside a worn 1979 CRT monitor, for macOS. The monitor, its light and the curved glass are drawn with
WebGPU; the shell behind it is your own.

![Retro-Term with the amber phosphor](docs/screenshots/amber.png)

- Your own zsh or bash in a real terminal: vim, htop, tmux, ssh and Claude Code work in it.
- Five phosphors with their own afterglow. The tube burns in a little, and degaussing takes the ghosts out again.
- Eight channels, each with a shell of its own, and a lamp when one of them needs you.
- Pictures in the text, a radar of your running processes, and a hum that follows the load of the machine.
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
| COLOR, ICE, GREEN, AMBER, P7 | Phosphor of the tube |
| CH | The channels, up to 8, each with a shell of its own. Click a lamp for that channel, click the knob, drag or scroll for the next open one |
| Speaker | Sound on or off; off by default |
| Lamps | Power, activity, last command failed, a channel calls |
| Name plate | Settings |
| Bare metal | Drag it to move the window |

| Shortcut | |
|---|---|
| Cmd+C, Cmd+V, Cmd+A | Copy, paste, select all |
| Cmd+K | Clear everything but the prompt |
| Cmd+=, Cmd+-, Cmd+0 | Text size |
| Cmd+T, Cmd+W | New channel, close channel |
| Cmd+Option+1 to 8, Cmd+Shift+[ and ] | That channel, the previous and the next open one |
| Cmd+J | The channel that calls |
| Cmd+, | Settings, on the tube |
| Ctrl+Option+T | Drop the monitor down from the top edge, from any app; send it away when it is in front |
| Cmd+1 to Cmd+5 | Phosphor, in the order of the buttons |
| Cmd+Shift+D | Degauss: takes the burn-in out of the tube |
| Cmd+Shift+R | Radar of your running processes. It also comes on by itself after 5 minutes |
| Cmd+Shift+E | Effects: full, subtle, off |
| Cmd+Shift+S | Sound |
| Cmd+Shift+K | Move the keyboard to the controls: Tab, arrows and Space work them, Esc returns to the shell |

`exit` closes a channel, and the last one switches the monitor off. A double click resets a knob.

A channel calls when a command that ran longer than 10 seconds ends, or when a program in it asks for you: its lamp
blinks, and with sound on there is a chime. `imgcat picture.png` shows a picture in the text (up to 4096 x 4096 pixels
and 24 MB); programs that speak the iTerm2, sixel or kitty protocol do so, too.

## Settings

![The settings, drawn on the tube](docs/screenshots/settings.png)

Cmd+, or the name plate opens them. Arrows choose and change, 1 to 7 turn the page, `/` finds a setting, R resets a
row, U undoes, Esc closes. The mouse does all of it, too. A change applies and is stored at once.

| Page | |
|---|---|
| 1 Picture | Phosphor, brightness, glow, interference, effects, text size, burn-in, dust on the glass, degauss |
| 2 Behaviour | Boot sequence, reaction to the load, pictures line by line, when the radar comes on |
| 3 Sound | On or off, volume, mains hum, key clicks |
| 4 Calls | After how long a command calls, whether programs may, whether the Dock shows it |
| 5 Window | The drop-down shortcut and whether it hides by itself |
| 6 Keys | Every shortcut, with a keyboard that shows what is free |
| 7 Service | Versions, graphics, shell, open channels, reset of everything |

They are kept in `~/Library/Application Support/Retro-Term/settings.json`.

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
- Shell integration (fault lamp, whole prompt on clear) covers zsh and bash. Other shells run plain.
- Icons in prompts need an installed Nerd Font. Without one they stay blank.
- The app is not signed, so other Macs will refuse to open it at first.
- HDR highlights, sound, input methods, live resizing, the drop-down and the Dock have not been checked by hand yet.
