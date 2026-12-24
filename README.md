# Retro-Term

A real terminal inside a worn 1979 CRT monitor, for macOS. The monitor, its light and the curved glass are drawn with
WebGPU; the shell behind it is your own.

![Retro-Term with the amber phosphor](docs/screenshots/amber.png)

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
| COLOR, ICE, GREEN, AMBER | Phosphor of the tube |
| Speaker | Sound on or off; off by default |
| Lamps | Power, activity, last command failed |
| Bare metal | Drag it to move the window |

| Shortcut | |
|---|---|
| Cmd+C, Cmd+V, Cmd+A | Copy, paste, select all |
| Cmd+K | Clear everything but the prompt |
| Cmd+=, Cmd+-, Cmd+0 | Text size |
| Cmd+1 to Cmd+4 | Phosphor, in the order of the buttons |
| Cmd+Shift+E | Effects: full, subtle, off |
| Cmd+Shift+S | Sound |
| Cmd+Shift+K | Move the keyboard to the controls: Tab, arrows and Space work them, Esc returns to the shell |

`exit` switches the monitor off. The Monitor menu can turn the boot sequence off. A double click resets a knob.

## Test

```sh
pnpm check                      # types, lint and unit tests
pnpm build && pnpm test:e2e     # the real app, in hidden windows
```

The e2e tests run what is in `out/`, so build first. They use a temporary home folder and never touch your clipboard.
`docs/PRD.md` holds the requirements; the IDs in test titles refer to it.

## Known limits

- One session per window: no tabs or splits. tmux works.
- Shell integration (fault lamp, whole prompt on clear) covers zsh and bash. Other shells run plain.
- Icons in prompts need an installed Nerd Font. Without one they stay blank.
- The app is not signed, so other Macs will refuse to open it at first, and it has no icon of its own.
- HDR highlights, sound, input methods and live resizing have not been checked by hand yet.
