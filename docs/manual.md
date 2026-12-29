# Operating manual

Everything the monitor can do, and how to make it do that. What it is, and how to build it, is in the
[README](../README.md). Whoever wants to make a game for it reads [the interface for programs](api.md).

- [The front panel](#the-front-panel)
- [Shortcuts](#shortcuts)
- [Finding, selecting, copying](#finding-selecting-copying)
- [Channels and calls](#channels-and-calls)
- [Passwords and pasting](#passwords-and-pasting)
- [Pictures](#pictures)
- [The process radar](#the-process-radar)
- [Settings](#settings)
- [Shells](#shells)
- [Programs and scripts](#programs-and-scripts)
- [Programs on servers](#programs-on-servers): the question, trusted servers, tmux
- [Files](#files)

## The front panel

![The monitor with its front explained by labels on the tube: name plate, three knobs, four lamps, five keys, two switches, loudspeaker](../.github/assets/panel.webp)

| Part | What it does |
|---|---|
| **BRT, GLOW, INT** | Brightness, glow around the text, interference. Drag up or down, or scroll. A double click resets a knob |
| **Lamps** | Power, activity, last command failed, a channel calls |
| **The five keys** | At first New Channel, Find, Process Radar, Degauss (COIL) and Full Screen. Any command or text of yours can go there, see [Settings](#settings) |
| **PHOSPHOR** | COLOR, ICE, GREEN, AMBER, P7. Drag, scroll, click the knob for the next one, or a lamp for that one |
| **CH** | The channels, up to 8. Click a lamp for that channel; click the knob, drag or scroll for the next open one |
| **Loudspeaker** | Sound on or off. It is off by default |
| **Name plate** | The settings |
| **Bare metal** | Drag it to move the window. Its edges resize it |

The monitor keeps its size when the window changes, and the tube takes the rest. How large knobs, keys and housing are is
set under CHASSIS on page 6 of the settings.

**Compact** (Cmd+Shift+M) is only the tube with its frame. In **full screen** (Ctrl+Cmd+F, a space of its own) there is
no housing either: move the mouse to the lower edge, and the controls come out in a drawer.

Everything on the front works without a mouse: Cmd+Shift+K moves the keyboard to the controls, where Tab, the arrows and
Space work them. Esc returns to the shell.

## Shortcuts

All of them can be changed on page 9 of the settings, which also shows what is still free.

**Text**

| Shortcut | |
|---|---|
| Cmd+C, Cmd+V, Cmd+A | Copy, paste, select all |
| Cmd+K | Clear everything but the prompt |
| Cmd+F | Find in everything printed so far. Cmd+G and Cmd+Shift+G go on without the line |
| Cmd+Shift+C | Copy mode |
| Cmd+Shift+O, Cmd+triple click | Select all that the last command has printed, or the one under the pointer |
| Cmd+Up, Cmd+Down | The previous and the next prompt |
| Cmd+click | Open the link or address under the pointer. Hold Cmd to see where it leads |
| Cmd+=, Cmd+-, Cmd+0 | Text size |

**Channels**

| Shortcut | |
|---|---|
| Cmd+T, Cmd+W | New channel, in the folder of this one; close channel |
| Cmd+Shift+T | Bring a closed channel back, with all that runs in it, for 10 seconds |
| Cmd+Option+1 to 8 | That channel |
| Cmd+Shift+[ and ] | The previous and the next open one |
| Cmd+J | The channel that calls |

**The monitor**

| Shortcut | |
|---|---|
| Cmd+Shift+P | A list of all commands, channels and settings. Type a few letters or initials |
| Cmd+, | Settings |
| Cmd+1 to Cmd+5 | Phosphor, in the order of the switch |
| Ctrl+Option+1 to 5 | The five keys |
| Cmd+Shift+D | Degauss: takes the burn-in out of the tube |
| Cmd+Shift+R | Radar of your running processes |
| Cmd+Shift+E | Effects: full, subtle, off |
| Cmd+Shift+S | Sound |
| Cmd+Shift+K | Move the keyboard to the controls |

**The window**

| Shortcut | |
|---|---|
| Ctrl+Option+T | Drop the monitor down from the top edge, from any app; send it away when it is in front |
| Cmd+Shift+M | Compact monitor, and back |
| Ctrl+Cmd+F | Full screen |
| Cmd+M, Cmd+Shift+W | Minimize, close the window |

![The list of commands, channels and settings](screenshots/palette.webp)

Option is not Alt: Option and a letter type what your keyboard layout has there, such as ą, ć or ł. One Option key or both
can be made Alt on page 3 of the settings.

## Finding, selecting, copying

**Find** (Cmd+F) looks through everything that is still in the history. Up and Down go from match to match, Return takes
the one you see into copy mode, Esc ends it all.

**Copy mode** (Cmd+Shift+C) works without a mouse. Move with the arrows or the keys of vi, select with Shift, `v` or `V`,
copy with `y`, leave with Esc.

After selecting with the mouse, `y` copies as well, once. That is the only key the monitor ever keeps from your shell, and
only while something is selected, in view and not copied yet. It can be turned off on page 3.

A click into the command you are typing moves the cursor there. The right mouse button opens a menu: over a word it can
look that up, over a file it can show it.

Files dropped on the glass are typed as paths, quoted for the shell.

## Channels and calls

Each of the eight channels has a shell of its own, with its own history. The lamps around the CH switch tell them apart:
dark is free, dim is open, bright is the one on the tube, blinking is calling.

**A channel calls** when a command that ran longer than 10 seconds ends, or when a program in it asks for you. Its lamp
blinks, and with sound on there is a chime. What a program says about its progress is a line of light at the top of the
tube, and a steady lamp for its channel.

**Closing.** `exit` closes a channel, and the last one switches the monitor off. While something runs in a channel, Cmd+W
asks for a second press. A closed channel can be brought back for 10 seconds.

**After a restart** the channels that were open come back, each with a fresh shell in its folder. No text, title or
command is stored.

## Passwords and pasting

A small padlock beside the text says that macOS lets no other app listen to the keyboard. It is on while a program reads a
password. For passwords that are asked for behind ssh or in tmux, which the monitor cannot see, turn it on by hand:
Secure Keyboard Entry in the menu.

A paste of several lines that would run at once asks first. Paste again within 4 seconds, and it goes in. zsh, vim and
other programs that can take a paste as a whole are not asked about.

## Pictures

`imgcat picture.png` shows a picture in the text, up to 4096 x 4096 pixels and 24 MB. Programs that speak the iTerm2,
sixel or kitty protocol do so, too, also with films, and inside tmux when `allow-passthrough` is on there.

On all phosphors but COLOR a picture becomes light of that one colour. Pictures that a program hands over in shared memory
work only in the app that `pnpm dist` builds.

## The process radar

After 5 minutes without input and output, or with Cmd+Shift+R, the tube turns into a radar of your own running processes.
Each one keeps its bearing; busy ones are near the middle, large ones have a large echo. Any key, a click or a move of the
mouse brings the terminal back, and that key goes nowhere else.

## Settings

![The settings, drawn on the tube](screenshots/settings.webp)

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
| 7 Programs | The shell of new channels, asking before something running is closed, the clipboard, pictures from files, the interface for programs, [programs on servers and which of them are trusted](#programs-on-servers), AppleScript |
| 8 Buttons | What the five keys do: a command, a text with or without Return, or nothing |
| 9 Keys | Every shortcut, with a keyboard that shows what is free |
| 0 Service | Versions, graphics, shell, open channels, reset of everything |

**When it is too much.** Effects have three levels. `subtle` halves the curvature, takes most of the noise away and stops
flicker and glitches. `off` is crisp text on a flat picture. Reduce Motion of macOS is respected: nothing flickers,
glitches or rolls.

## Shells

The monitor starts your login shell. Another one can be chosen on page 7, from those that are installed.

| Shell | What works |
|---|---|
| zsh, bash (also the 3.2 of macOS) | Everything: the lamp for a failed command, calls, the folder of a new channel, jumping between prompts, `imgcat`, `retro` |
| fish, elvish | The same, through a file of ours that leaves your configuration alone |
| nushell | What it reports itself |
| Any other | Runs plain |

fish and nushell have not been tried on a real one yet. If the integration fails, a plain shell starts instead.

Icons in prompts need an installed Nerd Font. Without one they stay blank.

## Programs and scripts

In every shell there is the command `retro`, which works the monitor:

```sh
retro osd "ACCESS GRANTED"
retro effect glitch
retro set phosphor=green load=0.9
retro release
```

`retro --help` lists all of it. It is there on your Mac only, not on a server. Programs in any language can do more:
[api.md](api.md) describes every call, and [`sdk/`](../sdk/README.md) has a client for Node and examples. All of it can be turned off
with PROGRAM INTERFACE on page 7.

**AppleScript.** The app that `pnpm dist` builds has a scripting dictionary. Turn on APPLESCRIPT on page 7, and macOS asks
once for each app that wants to use it:

```applescript
tell application "Retro-Term"
  set work to new channel in folder "/tmp"
  if busy of channel 1 then show channel 1
  press "Degauss"
end tell
```

A script can list, open, show and close channels and press the commands of the menu. It cannot type into a channel, nor
read or copy its text, and closing a channel with a running program always asks you. Programs inside the channels are
refused: they have `retro`. So are scripts from tmux, cron and launch agents.

## Programs on servers

A game on another machine can work the monitor, too, if you let it. Type `ssh` as always and start the game. Nothing has to be
installed or set up, neither on your Mac nor on the server.

![A game on a server asks for the monitor: the line at the top of the tube names the server, and the first three keys say ONCE, ALWAYS and NO](screenshots/question.webp)

The question stands in one row of the tube, and names the server that your `ssh` goes to: the user and the address that `ssh` makes of what you
typed, not a short name from your configuration. The name that the game gives itself is not shown, since it could be any. Answer with a click on the words or on the keys 1 to 3 of the monitor, or with Ctrl+Option+1 to 3.
All that you type goes to the game as before, so you cannot say yes by accident while you play.

| Answer | |
|---|---|
| **ONCE** | The game has the monitor, and so has every game after it, until this `ssh` ends |
| **ALWAYS** | The same, and this server is not asked about again. The first time a game has the monitor in a later `ssh`, the glass names the server for a moment |
| **NO** | The game stays text. You are not asked again until this `ssh` ends. 30 seconds without an answer are a no as well |

**What a yes allows** is what every program on your Mac may do with the monitor: its tube, lamps, knobs, keys and drawings. It
cannot read the screen or the clipboard, type into a shell, or store a setting. When the game ends, all is as you have set it. When
the line is cut, that takes six seconds at most, and when it comes back within the same `ssh`, so does the light, without a question.

**To take it back** at any time, choose Take Monitor Back in the menu Monitor or in the list of commands (Cmd+Shift+P). It is for the channel on the tube
and counts as a no: to give it again, log in anew. A game on your own Mac has not asked, and gives the monitor back when you end it.

**When there is no ALWAYS**, the monitor cannot be sure which server it is. That is so for everything that is not `ssh`, such as telnet or
a container; in tmux on your Mac; and when your configuration of ssh does not compare the key of the host, takes new ones unseen, gives
the host another name, or shares one connection (`ControlPath`). For the last one `ssh -S none` helps. The same when that configuration has changed
since the `ssh` began, or depends on commands or variables. [All reasons](PRD-remote.md#43-servers-that-are-trusted) are in the requirements. If not even the name of the server is certain,
the line says A PROGRAM IN THIS CHANNEL.

A question in a channel that is not on the tube waits, and the lamp of that channel calls.

### Whom you trust

Two rows on page 7 of the settings:

| Row | |
|---|---|
| **REMOTE PROGRAMS** | `ASK`: servers ask you first; that is how it is from the start. `TRUSTED`: only servers of the list get the monitor, you are asked about no other, and what you have allowed with ONCE ends at once. `OFF`: nobody who asks through the terminal gets it |
| **TRUSTED SERVERS** | The servers that you have answered with ALWAYS: user, address and port, and since when. Return takes one off the list, or all of them. A light that is on from there goes out at once |

**Trust counts for all programs on that server**, those of other people who use it as well, and for whatever is reached from there. On a server
that you share, rather say ONCE. FACTORY SETTINGS on page 0 empties the list.

With PROGRAM INTERFACE off no program gets the monitor, near or far.

### In tmux

**tmux on the server** needs nothing to be set. The drawings lie on the pane of the game and go along with it. When you look at another window they go at
once, colours and keys within six seconds, and all of it comes back with the window. If tmux there does not run in UTF-8, there are no drawings, and the
rest works.

**tmux on your Mac**, with `ssh` in it, needs one line in `~/.tmux.conf`, the same that pictures in tmux need:

```sh
set -g allow-passthrough on
```

It counts for a tmux that is started after that; in one that runs already type `tmux set -g allow-passthrough on`. There the game asks
with the first key that you type into it. The question names nobody, there is no ALWAYS, and each game asks for itself. Games on your own Mac may ask there, too, when that tmux was started
in another channel or another app.

After Ctrl+B the keys of the monitor may do nothing for a moment: the monitor waits until it is certain that it reaches the game and
not the pane beside it. Typing something into the game is enough.

### When a game does not ask

- It has to know Retro-Term. Most games do not, and are played as text.
- REMOTE PROGRAMS is `OFF`, or `TRUSTED` and the server is not on the list; or PROGRAM INTERFACE is off.
- In this `ssh` you have said NO, taken the monitor back, or let a question pass. Leave it and log in anew.
- It runs in GNU screen, where it stays text, or in zellij or over mosh, which have not been tried: expect text there, too. With `ssh` in a GNU screen on your Mac you may see the letters `tmux;` once.
- It runs in tmux on your Mac without the line above. There, too, three questions in a row without a yes are enough: no other game asks then until you
  detach that tmux and attach it again.

## Files

| Where | What |
|---|---|
| `~/Library/Application Support/Retro-Term/settings.json` | The settings |
| `~/Library/Application Support/Retro-Term/channels.json` | Number, shell and folder of the open channels |
| `~/Library/Application Support/Retro-Term/trusted-servers.json` | The trusted servers: user, address, port and the day. Nothing else, and only you can read it |
| `~/Library/Application Support/Retro-Term/errors.log` | The first errors of a run, if there were any |
| `~/Library/Caches/Retro-Term/bin` | The command `retro`, for scripts |
