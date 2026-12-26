# retro-term V5: what became of it

Status: **built**, 2026-12-26. This file was the plan of V5. Its requirements have moved to [`PRD.md`](PRD.md) with the priority **V5**, and its decisions to section 10 there, with those that were made on the way. What stays here is why V5 was made, what was postponed and why: two functions (section 3) and the checks that need a person (section 4). How the work was cut up, and what was measured: [`superpowers/plans/2026-12-26-monitor-v5.md`](superpowers/plans/2026-12-26-monitor-v5.md).

## 1. Why

Retro-Term was compared with Ghostty 1.4.0 (October 2026), and the owner tried the search in daily use. Three things came out:

1. **The search led nowhere.** It found text, but nothing could be done with what was found, and its light stayed on the screen. Its parts worked as they were specified; the specification was wrong.
2. **Some things looked or acted wrong**: emoji fell apart, underlines had one shape, a paste could run commands without a question, passwords could be read by other programs.
3. **Comforts and protocols were missing** that a current terminal has.

Not wanted, then and now: splits, several windows, themes, a transparent background, shaders of the user's, Linux, the clipboard protocol of kitty (OSC 5522), rectangular selection, key tables, setting the text and background colour by OSC 10 and 11 (queries are answered).

## 2. What was built

| Part | Requirements | Where in `PRD.md` |
|---|---|---|
| Find, select, copy | FIND-05 to 09, SEL-01 to 09 | 4.26, 4.31 |
| Emoji and underlines | TEXT-08 to 12, TERM-12 | 4.3, 4.2 |
| Safe pasting, passwords | INPUT-14, 15, SEC-01 to 05 | 4.8, 4.32 |
| At the prompt, with the mouse | INPUT-16 to 21, APP-16 | 4.8, 4.1 |
| Progress, history, elvish | TERM-13 to 16, NFR-11, SHELL-13 | 4.2, 5, 4.11 |
| Channels that come back | CHAN-09, 10, APP-17, 18 | 4.16, 4.1 |
| Command palette | PAL-01 to 04 | 4.33 |
| Films, pictures from files and in tmux | IMG-07 to 13 | 4.20 |
| Colours and pointer shapes | COLOR-07, 08, INPUT-22 | 4.4, 4.8 |
| AppleScript | SCRIPT-01 to 04 | 4.34 |
| Settings and shortcuts for all of it | PANEL-18, KEYS-10 | 4.14, 4.15 |

## 3. Postponed, and why

| What | Why | When it can be done |
|---|---|---|
| Quick Look by a force click (part of APP-16). The dictionary comes with a force click, and Quick Look stands in the context menu | Impossible in Electron 45: a force click is told to no page and to no code in main. Chromium answers it by itself, with the dictionary only | When Electron reports the gesture |
| Typing by AppleScript: `input text`, and a text for `new channel` (parts of SCRIPT-02) | It would be a step back in safety. macOS allows an app once and for everything, and a program in a channel can have an allowed app do its typing, which no program may do (API-06). Spike 3 of the plan had this as the condition | When macOS says who is behind an order, or never. For one's own programs there is the interface (API) |

## 4. Checks by hand: postponed, and why

Every requirement is built, and tests cover all of it that a test can reach. What is left needs a person at this Mac. The owner's rule for automated runs is the reason in most cases: they must never show a window, take the keyboard, use the real clipboard or HOME, or switch on what counts for the whole Mac. The other reason is a program that is not installed here. None of this holds up the use of V5; each row can be done on its own, at any time.

| What | What tests show already | Why the rest is postponed | How, once somebody is there |
|---|---|---|---|
| Passwords (SEC-01 to 04) | When the switch is turned, with real shells and the question of a real ssh, through a double | The real switch takes the keyboard from every other program (SEC-04 forbids it in tests) | `sudo -k; sudo true`, `ssh`, `read -s`: the padlock comes and goes. Meanwhile, in another terminal, `ioreg -l -w 0 \| grep SecureInput` names our app; it names nobody after Cmd+Tab, while Spotlight is open, after a change of channel, and after the app was quit or killed. Then the command Secure Keyboard Entry in the menu |
| Option (INPUT-21) | Each side, and Polish letters, with synthetic keys | Accents that wait for a letter come from the text input of macOS, which serves only a window in front | Left and right Option on the Polish layout, with such accents, once with OPTION AS ALT off and once for each side |
| Dictionary and Quick Look (APP-16) | Which word and which file, where the word lies on the glass, and that typing goes on | Both are panels of macOS that come to the front; only fingers make a force click | Look Up from the context menu and with a force click; where the pop-up stands. Quick Look in full screen and over the drop-down window |
| Channels that come back (CHAN-09, APP-17) | Closing and reopening with a program in it; restarts after quitting, closing and a kill | It needs a restart of the Mac, and a folder for which macOS asks for a permission | Restart the Mac with several channels, one of them in Documents |
| Progress in the Dock (TERM-15) | What the Dock is told, through a double | The Dock is seen by everybody at this Mac | A program that reports it, such as `ninja` or Claude Code, while another app is in front |
| VoiceOver (SEL-09, PAL-04, SEC-02) | Roles, names and what is announced | VoiceOver speaks and takes over the whole Mac | Copy mode, the command palette, the padlock |
| `kitten icat` (IMG-07, 11, 12), mpv | The protocol, with our own data: films, files, shared memory, also in the packed app | Neither is installed here | `kitten icat` with a GIF, with `--transfer-mode=file` and `stream`; in the packed app with `memory`; mpv with `--vo=kitty --vo-kitty-use-shm=yes` |
| Colours and pointer (COLOR-07, INPUT-22) | Setting, asking and resetting, contrast, the shape that the page asks for | No theme script is installed; the pointer itself is drawn only over a window that can be seen | pywal or base16-shell on AMBER and COLOR; a program that sets the shape of the pointer |
| fish, nushell, elvish (SHELL-12, 13) | Unit tests; elvish 0.19.2 and 0.21.0 were tried once from a temporary folder | None of them is installed here | Each with a configuration of one's own |
| AppleScript (SCRIPT-01 to 03) | Everything from the event on, the addon with events of its own process, and the dictionary in the packed app | macOS asks the user for a permission, and only the user may give it | The steps below |

Tried with real programs, in hidden windows: chafa 1.18.3 (picture and GIF, also in tmux by placeholders), previews in yazi, Neovim, tmux, vim. The emoji of zsh were measured (PRD, section 10), and so was the memory of the history (NFR-11).

AppleScript exists only in the packed app, and macOS asks for a permission, so tests stop at our side of the interface:

1. `pnpm dist`, quit every other copy, and open `release/mac-arm64/Retro-Term.app` in the Finder.
2. Script Editor, File > Open Dictionary, Retro-Term: the words are there.
3. In Terminal, not in tmux: `osascript -e 'tell application "Retro-Term" to get number of channels'`. macOS asks; allow it. The answer is an error that says AppleScript is off.
4. Settings, 7 PROGRAMS, APPLESCRIPT on; the same line gives the number.
5. `new channel in folder "/tmp"`, `show channel 1`, `press "Green"` work. `press "Paste"` is refused.
6. `sleep 100` in channel 1, then `close channel 1` from the script: the script gets an error, and the tube asks.
7. The line of step 3 inside a channel of Retro-Term is refused, even when macOS has been told to allow it.
8. The same from Shortcuts. Whether it is let in is not known.

An app without a signature has to be allowed again after each build. The permission can be taken back under Privacy & Security > Automation.
