# retro-term V5: product requirements

Status: **planned, nothing of it is built**, 2026-12-26. Written to be carried out in a session of its own.

This file holds only what V5 adds or changes. [`PRD.md`](PRD.md) stays the truth about the app as it is; its conventions count here, too: the columns `P` and `V` (**U** unit, **E** e2e, **L** lab, **M** by hand), stable IDs, and new IDs that go on from the last one of their family. When a requirement is done, its row moves to `PRD.md`, the rows that section 4 names are changed there, and the decisions of section 7 go to its section 10.

## 1. Problem

Retro-Term was compared with Ghostty 1.4.0 (October 2026), and the owner tried the search in daily use. Three things came out:

1. **The search leads nowhere.** It finds text, but nothing can be done with what was found, and its light stays on the screen.
2. **Some things look or act wrong**: emoji fall apart, underlines have one shape, a paste may run commands without a question, passwords can be read by other programs.
3. **Comforts and protocols are missing** that a current terminal has.

### What the search does today

Reproduced in the app on 2026-12-26, 200 rows with `cat` in every fiftieth:

| Step | What happens | Why |
|---|---|---|
| Type `cat ` | `4 of 4`, the nearest match from below is current | as meant |
| Return | `3 of 4`; the view jumps 39 rows up | the first Return already leaves the match that the user is looking at (`Hunt.go`) |
| Cmd+C | the clipboard stays empty | the current match is no selection while the line is open (`find.ts`, `target.selection`) |
| Up, Down | nothing | the field knows only Return, Esc and Tab (`find-field.ts`) |
| Esc | the line closes, the match stays lit | `Hunt.end()` turns it into an ordinary selection (FIND-03 asked for that) |
| Esc again, typing, running a command | it is still lit | no key clears a selection; only a click, a resize, Clear or another screen buffer does (`terminal-session.ts`) |

So the parts work as they were specified. The specification was wrong.

## 2. Goals and non-goals

**Goals**

1. Text can be found, selected and copied without the mouse, and with it, and the way out is always one Esc.
2. Text looks as its program meant it: whole emoji, all underlines.
3. Nothing pasted runs by accident, and no other program reads a password.
4. The comforts of section 3.4 and the protocols of section 3.5 work, in the manner of this monitor and not as a copy of another terminal.
5. Everything that holds today still holds: NFR-01 (latency), NFR-08 (3 flashes a second), NFR-09 (hostile output), the user's own shell configuration.

**Non-goals:** splits, several windows, themes, a transparent background, shaders of the user's, Linux, the clipboard protocol of kitty (OSC 5522), rectangular selection, key tables, setting the text and background colour by OSC 10 and 11 (queries go on being answered).

## 3. Requirements

All of it was asked for. Priority **A** = first: the search and what looks or acts wrong today; **B** = after that; **C** = last, begins with a spike (section 6) that may change or end it.

### 3.1 FIND and SEL: find, select, copy

One idea carries this part: **copy mode**. While it is on, the keyboard belongs to the text on the tube and not to the shell. The search ends in it, a shortcut starts it, and the mouse works in it.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| FIND-05 | A | In the find line Up and Cmd+G go to the next older match, Down and Cmd+Shift+G to the next newer one, around the ends | With 4 matches: Up gives 3 of 4, Down 4 of 4 again. The caret in the field stays where it was. Cmd+C copies the current match when nothing is selected in the field | U E |
| FIND-06 | A | Return accepts the match that is current, without moving on: the field gives the keyboard to copy mode, and the match is selected | After `cat ` and Return the count is still `4 of 4`; Cmd+C and `y` both put `cat ` on the clipboard | U E |
| FIND-07 | A | Esc ends the search at once, from the field and from copy mode: no match is lit and nothing is selected. Without Return the view goes back to where it was; after it, it stays at the match | After one Esc the picture is the terminal's own, Cmd+C copies nothing, and the next key reaches the shell | U E |
| FIND-08 | A | Cmd+G and Cmd+Shift+G without the line open copy mode at the next match of the last search | They never leave a selection behind that Esc does not clear | U E |
| FIND-09 | A | The line says what its keys do, as far as there is room. Where it is short, the hints are left out first, then the count, never the field | At 78 columns: `UP/DOWN MORE  RETURN SELECT  ESC CLOSE`. At 40 columns there are field and count without hints | U L |
| SEL-01 | A | Copy mode (command `copy-mode`, Cmd+Shift+C): a cursor of its own on the text, at first at the cursor of the terminal, or on the match after a search. A line at the bottom says `COPY`, the count of a search, and the keys | No key reaches the shell while it is on; output goes on being parsed, and the view and the cursor of the mode stay on their text while it arrives | U E L |
| SEL-02 | A | It moves by the keys of vi and of the Mac: see the table below. The view follows | Each row of the table; across wrapped rows, wide characters and whole emoji (TEXT-08); at both ends of the scrollback | U E |
| SEL-03 | A | `v` selects by character, `V` by line, from the cursor on; the same key again drops the selection; Shift with an arrow selects as in any Mac text | Selected text equals the buffer; wrapped lines join; trailing blanks are dropped (INPUT-05) | U E |
| SEL-04 | A | `y` copies the selection, else the word under the cursor, ends the mode and says COPIED; `Y` does so with the whole line, Cmd+C copies and stays | The clipboard is exact, the light is gone after `y`, and the shell got nothing | U E |
| SEL-05 | A | The mouse works in the mode: a click puts the cursor there, a drag, a double and a triple click select; then the keys go on from there | Drag over text, `y`: it is on the clipboard | U E |
| SEL-06 | A | Outside of the mode, too, `y` copies what the **mouse** has selected, once, unless turned off (setting `selectionKeys`, on). It is the only key that is ever taken: not after Cmd+C, not when the selection is out of view, not with a modifier, not while something is being composed | Select with the mouse, `y`: copied, COPIED, selection gone, nothing in the shell. `y` again: it is in the shell. With the setting off, or after Cmd+C, the first `y` is in the shell | U E |
| SEL-07 | A | A selection made with the mouse ends as soon as the user types: the key goes to the shell and the light goes out. Esc does the same | Select, type `ls`: nothing is lit, and `ls` stands at the prompt | U E |
| SEL-08 | A | The mode ends by itself when its channel is left, when the settings, the radar or the find line open, and when its text is erased. Held keys that scroll the view step at most 3 times a second (NFR-08) | Nothing stays lit in the channel that was left; no key meant for the mode reaches a shell | U E |
| SEL-09 | A | A screen reader hears that the mode began and ended, and what was selected | Status region `data-testid=copy-line`; the text of the selection is announced, at most 1000 characters | U E M |

Keys of copy mode. Letters are taken as typed; where the layout has no Latin letters, the physical key counts.

| Keys | |
|---|---|
| `h j k l`, arrows | one character or row |
| `w b e`, Option+Left / Right | words, with the same word ends as a double click |
| `0 ^ $`, Cmd+Left / Right | first column, first letter, end of the line |
| `g`, `G` | top, bottom of the scrollback |
| Ctrl+U, Ctrl+D, PageUp, PageDown | half a page, a page |
| `[`, `]` | prompt before, after (SHELL-09) |
| `n`, Return, `N`, Shift+Return | next older, newer match; without a search they do nothing |
| `/`, Cmd+F | the find line, with the last search |
| `v`, `V`, `o`, `y`, `Y` | select, select lines, other end of the selection, copy, copy the line |
| Esc, `q`, Cmd+Shift+C | leave |

### 3.2 TEXT: emoji and underlines

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TEXT-08 | A | Characters that belong together are one sign in one place (grapheme clusters, UAX #29): emoji joined by ZWJ, flags, skin tones, and U+FE0F, which makes an emoji two columns wide | Columns: family `👨‍👩‍👧` 2 (today 6), flag `🇵🇱` 2 as one picture (today two letters), `👍🏽` 2 (today 4), `❤️` 2 (today 1). `ł`, `é` as two code points, `漢` as before (TERM-03) | U E L |
| TEXT-09 | A | Mode 2027 is answered as always on, so that programs count as we do | `CSI ? 2027 $ p` gives `CSI ? 2027 ; 3 $ y` | U |
| TEXT-10 | A | Selecting, copying, finding, the mirror, the cursor and rewrapping treat a cluster as one character | It is copied whole, is never cut at the edge of the screen, and is found by the emoji itself | U E |
| TEXT-11 | A | Underlines: straight, double, curly, dotted, dashed (`SGR 4:0` to `4:5`, 21, 24), and overline (53, 55) | Lab scene `attributes` tells them apart at every zoom step, through the CRT at default knobs; at 12.5 px they may fall back to straight | U L |
| TEXT-12 | A | Underlines have a colour of their own (`SGR 58`, `59`), in all notations of 38 | COLOR shows it as given; a monochrome tube turns it into light of its phosphor (COLOR-02) that differs from the text; without one it follows the text | U L |
| TERM-12 | A | Programs find out about this without configuration: DECRQSS for SGR gives the attributes that are really set, and XTGETTCAP answers for `Smulx`, `Setulc`, `RGB`, `TN` and `Co` | Today `CSI 4:3 m` followed by DECRQSS says `0m`, and XTGETTCAP says nothing. Neovim with its default settings draws curly lines under diagnostics (skip if it is not installed) | U E |

### 3.3 SEC and INPUT: safety

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| INPUT-14 | A | A paste that would run at once asks first, on the tube, unless turned off (setting `confirmPaste`, on): the program shown has not asked for bracketed paste, is not on the alternate screen, and the text holds a line end. The same paste again within 4 s goes in, as with Cmd+W (APP-11) | In `cat`, two lines, Cmd+V: nothing arrives and the OSD says `2 LINES RUN AT ONCE. PASTE AGAIN?`; the second Cmd+V pastes. At a zsh prompt, in vim and with a single line nothing asks | U E |
| INPUT-15 | A | The question belongs to its text and its channel | Another clipboard, another channel or 4 s later it is asked anew; the menu and the context menu ask as well; the text that goes in is the one that was asked about | U E |
| SEC-01 | A | While the program in the channel shown reads without an echo, and our window has the keyboard, secure keyboard entry of macOS is on: no other program can listen | On within 300 ms after `read -s`, `sudo` or the password question of `ssh` waits; off within 300 ms after it, and at once when the window loses the keyboard, the channel changes or the app quits | U E M |
| SEC-02 | A | The user sees it: a steady sign on the tube while it is on, in every form of the monitor | It comes and goes without a flash, and it hides no text | E L |
| SEC-03 | A | It can be turned off (setting `secureInput`, on) and switched on by hand (command `secure-input`, no shortcut), for what the app cannot see: a password asked for on another host or inside tmux | By hand it stays on until it is switched off, but still only while our window has the keyboard | U E |
| SEC-04 | A | Automated runs never touch the real switch: it counts for the whole Mac | A double in main, `globalThis.retroTermMain.secureInput`; no test calls the Electron API | U E |
| SEC-05 | A | Looking for it costs nothing that can be felt | Nothing is asked while nothing happens; at most 5 questions a second, only for the channel shown, only after output or a key; NFR-01 and NFR-03 hold | U E |

### 3.4 Comforts

**At the prompt and with the mouse**

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| INPUT-16 | B | A click into the command being typed moves the shell's cursor there. Only at a prompt with shell integration, on the main screen, without a drag, a modifier or a mouse mode | Click into the third word of a command, also in a wrapped row and before `ł` and an emoji: a letter typed lands there. A click on output does what it does today | U E |
| INPUT-17 | B | It never changes the command: a click behind its end goes to its end, and suggestions of the shell (zsh-autosuggestions, fish) are not accepted by it | With a suggestion shown, a click into it leaves the command line as it was | E |
| INPUT-18 | B | A shell that wants the clicks gets them (`click_events=1` and `2` in OSC 133;A), in SGR notation | With `=2` rows count from the first row of the prompt | U E |
| INPUT-19 | B | Cmd+triple click selects the whole output of the command under the pointer; on a link Cmd+click stays what it is (LINK-02). Command `select-output` (Cmd+Shift+O) does it for the last command, or in copy mode for the one under its cursor | From the row after the command to the row before the next prompt; also with output that is still running; without marks nothing happens | U E |
| INPUT-20 | B | Copy on select (setting `copyOnSelect`, off): letting go of a selection made with the mouse copies it, and says so | A click alone copies nothing; matches and copy mode do not copy by themselves | U E |
| INPUT-21 | B | Option as Alt (setting `optionAsAlt`: off, left, right, both; off). An Option key that is Alt sends ESC and the letter; the other one goes on typing what the layout gives | With `left`: left Option+B sends `ESC b`, right Option+A types `ą`; dead keys of the Alt side do not begin a composition; with the kitty protocol the modifier is reported. With `off` every byte is as today (INPUT-02, KBD-02) | U E M |
| APP-16 | B | Look Up: a word under the pointer in the dictionary of macOS, a file that exists in Quick Look; by the context menu and by force click or a tap with three fingers, where macOS tells us of it | The menu names it only where there is a word or a file. Only on the user's own hand; only local files, relative ones from the folder of OSC 7; never a file on another host | U M |

**Progress**

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TERM-13 | B | OSC 9;4 shows progress as a thin line of light at the top edge of the raster, drawn by the tube: states 0 none, 1 value, 2 error, 3 unknown, 4 paused | Values are clamped to 0 to 100; damaged sequences are ignored; it covers no text; error and pause differ from the rest without blinking; `off` and reduced motion show state 3 without movement | U E L |
| TERM-14 | B | It ends with state 0, with the command (133;D), a reset or the shell; without shell integration also 60 s after the last word of the program | A program that is killed leaves no line behind | U E |
| TERM-15 | B | Other channels: the lamp of a channel with progress glows steadily between open and shown; the Dock icon shows the progress of the channel shown while another app is in front (follows `callDock`) | Progress still raises no call (CALL-02). Dock: a double | U E M |

**Channels that come back**

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CHAN-09 | B | Undo Close Channel (Cmd+Shift+T): a channel closed with Cmd+W lives on unseen for 10 s and can be brought back, the latest first, with its shell, its program, its scrollback and its number, or the lowest free one | `sleep 100` goes on; output that arrived meanwhile is there. The OSD tells of it when the channel closes. After 10 s its processes end as in CHAN-05 | U E |
| CHAN-10 | B | What waits to be ended is no burden: it raises no calls, is no channel for the API, does not count as open, and ends at once when the window closes or the app quits, without a question | With all 8 numbers taken again the OSD says ALL CHANNELS IN USE. A shell that ended by itself does not come back. Closing the last channel closes the window as before | U E |
| APP-17 | B | Channels come back after a restart (setting `restoreChannels`, on): their numbers, their shells, their folders, and which one was shown | Three channels in three folders, quit, start: the same three. A folder that is gone gives the home folder, a shell that is gone the next choice (SHELL-10). Also after a crash | U E |
| APP-18 | B | Only that is stored: no text, no title, no command, no environment. The file belongs to the user alone (0600), is written atomically, and a damaged one gives one ordinary channel | As stated. No program is started again: what comes back is a fresh shell | U E |

**Command palette, history, elvish**

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| PAL-01 | B | Command palette (command `palette`, Cmd+Shift+P): a list on the tube, over the terminal, of every command with its shortcut, every open channel with its number, title and folder, and every row of the settings | It is made from `COMMANDS` and the catalogue of the settings: a new command or setting is in it without further work. Channels, the search and output go on | U E L |
| PAL-02 | B | Typing narrows it: parts of words and initials (`nc` finds New Channel), without regard to case and accents; the ones used last come first while nothing is typed | A table of cases; the order is always the same for the same input | U |
| PAL-03 | B | Up, Down, Return and the mouse choose; Esc closes. A command acts as if its shortcut had been pressed; a setting opens the settings on its row | Commands that mean nothing now are dim and do nothing. No key reaches the shell | U E |
| PAL-04 | B | Screen readers get a `combobox` with a `listbox` | Roles, names and the chosen option agree with the picture | U E |
| TERM-16 | B | The length of the history can be set (setting `historyLines`: 1,000, 5,000, 10,000, 25,000, 50,000, 100,000; default 10,000), for all channels at once | More keeps what is there; less drops the oldest rows. The settings say what it may cost. FIND-04 and NFR-01 hold with 100,000 rows | U E |
| SHELL-13 | B | elvish has marks, exit codes and the working directory, through a file of ours that leaves the user's configuration alone | Like SHELL-12; the test skips when elvish is not installed | U E |

**AppleScript**

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SCRIPT-01 | C | The packaged app has a scripting dictionary: the application with its channels; a channel with number, title, folder, and whether it is shown and busy | Script Editor opens the dictionary; `tell application "Retro-Term" to get number of channels` answers | M, and U behind the interface |
| SCRIPT-02 | C | Commands: new channel (with folder and with text to type), show, close (asks as in APP-11), input text, press a command of `COMMANDS` by name | Each has a unit test at the place where an event becomes a command; bad input gives an error, never a crash | U M |
| SCRIPT-03 | C | Off until the user turns it on (setting `scripting`, off). macOS asks for its permission besides | Off: every event is refused. A program in one of our own channels gains nothing by it that it could not do before (API-06): checked by hand, see spike 3 | U M |
| SCRIPT-04 | C | No event can read the text of a channel or the clipboard | There is no such word in the dictionary | U |

### 3.5 Protocols for programs

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| IMG-07 | B | Kitty animations: frames (`a=f`), control (`a=a`: stop, wait, loop, loops, current frame, gaps), composition (`a=c`) with all keys of the specification | The answers and errors of the specification (ENOENT, EINVAL); gapless frames are never shown; default gap 40 ms | U E L |
| IMG-08 | B | They play within our limits: only in the channel shown, at most 30 pictures a second, and never more than 3 flashes a second together with everything else (NFR-08): a frame that would be one too many waits. Reduced motion shows the first frame. Slow scan (IMG-04) applies to the first frame only | A black and white animation at 25 Hz stays under the limit by the meter of the tests; an unseen one costs no frames (NFR-03) | U E |
| IMG-09 | B | Relative placements (`P`, `Q`, `H`, `V`) | They move and go with their parent; chains up to 8, then ETOODEEP; ECYCLE, ENOPARENT; the cursor does not move | U E |
| IMG-10 | B | Unicode placeholders (`U=1`, U+10EEEE with diacritics; image in the text colour, placement in the underline colour) | A picture shows inside tmux and scrolls with its text; rows and columns that are left out follow from the left neighbour | U E L |
| IMG-11 | B | Transfer by file (`t=f`) and temporary file (`t=t`), read by main | Regular files only, checked on the opened file, so that no device or pipe can hold us up; at most 32 MB; every failure gives the same answer. `t=t` is deleted afterwards, only in a temporary folder and only with `tty-graphics-protocol` in its path. Can be turned off (setting `pictureFiles`, on) | U E |
| IMG-12 | C | Transfer by shared memory (`t=s`), read once and unlinked | As IMG-11. Until it exists a query is refused, and programs fall back to another way | U |
| IMG-13 | B | All delete commands of the specification, small and capital; all frames count towards the 256 MB of IMG-05 | A table of cases. The oldest pictures go first, whole, never single frames | U |
| COLOR-07 | B | OSC 4 answers and sets the 256 colours, OSC 104 sets them back; per channel, until reset or closed, never stored | A query gives what the tube shows, ended the way the question was. A monochrome tube shows a set colour as light (COLOR-02); 0 to 15 keep their contrast (COLOR-04) | U E |
| COLOR-08 | B | A change of colours that lights or darkens much of the screen counts as a flash (NFR-08) | A program that turns the palette over 50 times a second changes the picture at most 3 times; the last state is always shown | U |
| INPUT-22 | B | OSC 22 sets the shape of the pointer: set, push, pop and query, a stack of 16 for each screen buffer, the names of the specification | Our own shapes win: the hand over a link, everything beside the glass, a drag. Reset, and with shell integration the end of the command, bring the usual one back | U E |

### 3.6 Settings, menu, limits

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| PANEL-18 | A | Every new setting has a row and every new command a place in the menu, on the keys page and in the palette. New settings: `selectionKeys`, `confirmPaste`, `secureInput`, `copyOnSelect`, `optionAsAlt`, `restoreChannels`, `historyLines`, `pictureFiles`, `scripting` | PANEL-02 holds. BEHAVIOUR would become too long: a page TEXT & KEYS takes what is about selecting, pasting and typing | U E |
| KEYS-10 | A | New commands: `copy-mode` Cmd+Shift+C, `select-output` Cmd+Shift+O, `palette` Cmd+Shift+P, `channel-undo-close` Cmd+Shift+T, `secure-input` none | None of them is taken today; a user who has given one of these to another command keeps it (KEYS-05, KEYS-06) | U |
| NFR-11 | A | Memory of the history stays what the settings say | Measured in xterm alone at 120 columns: 10,000 rows take 18 MB, 100,000 take 156 MB. The app stays within 1.5 times that for each channel | U M |

## 4. What this changes in the present rules

The new session must change these places on purpose, tests included, and not work around them.

| Today | V5 |
|---|---|
| FIND-02: Return goes to older matches | FIND-05, FIND-06: Up does; Return accepts |
| FIND-03: Return, then Esc selects the match | FIND-07: Esc leaves nothing behind. The e2e tests `FIND-02 Return goes to older matches…`, `FIND-02 Cmd+G goes on…` and `FIND-03 after Return, Escape stays at the match and selects it` say the opposite and are rewritten |
| KEYS-04 and `CLAUDE.md`: no key is ever taken from the shell | One exception: `y`, once, with a selection made by the mouse (SEL-06). Copy mode and the palette have the keyboard as the find line has it |
| INPUT-05: a selection ends when its text changes or the grid is resized | Also when the user types (SEL-07) |
| INPUT-07: without bracketed paste lines run as they arrive | After a question (INPUT-14) |
| TERM-03: Unicode 11 widths | Clusters (TEXT-08) |
| TERM-04: 10,000 lines | The default of a setting (TERM-16) |
| IMG-05: no file is ever read; `PRD.md` section 2: no animated pictures | IMG-07 to IMG-13, with the limits stated there |
| `CLAUDE.md`: Option is not Meta | Still the default. INPUT-21 is the user's own choice |
| `CLAUDE.md`: one of boot log, terminal, settings and radar has the tube | Unchanged. Palette, copy mode and find line lie over the terminal, and only one of them at a time |

## 5. Findings for whoever builds it

Read in the code or tried out on 2026-12-26.

- **Clusters.** `terminal/unicode.ts` registers the provider of the Unicode 11 addon. `@xterm/headless` 6.0.0 has the hook for joining (`charProperties` of its unicode service). `@xterm/addon-unicode-graphemes` 0.4.0 exists and calls itself experimental; whether it runs without a page was not tried. A provider of our own on `Intl.Segmenter` is the other way.
- **Underlines.** xterm's inner cell knows style, colour and overline (`getUnderlineStyle()`, `getUnderlineColor()`, `isOverline()`), all checked; its public API does not. `CellGrid.flags` is a `Uint16Array` with 13 of 16 bits taken, so style and colour need fields of their own. That is a shared contract: change it first and alone.
- **Links** put their own underline into the inner cell (`osc-links.ts`); keep both apart.
- **OSC 4.** xterm parses it and tells its inner `onColor` (query, set, reset), which nobody listens to in headless. No parser of our own is needed.
- **Passwords.** The terminal's own flags tell: `read -s` and `getpass` have ICANON on and ECHO off; `cat` has both on, vim both off. `/bin/stty -a -f /dev/ttysNNN` from main sees it in 5 to 7 ms (81 ms the first time). Behind `ssh` and tmux the local terminal is raw, so what is asked there cannot be seen: hence SEC-03. Electron has `app.setSecureKeyboardEntryEnabled()`; it needs care that every way out turns it off again.
- **Command marks.** `shell-marks.ts` keeps A, C and D, and `prompt-history.ts` at most 256 prompts. INPUT-16 needs B, INPUT-19 the rows of C and D. Each marker costs on every scrolled row, so keep the bound.
- **Click into the command.** Arrow keys are the common way, and the trap is INPUT-17: at the end of the line the right arrow accepts a suggestion. In zsh and in bash from 4 on our integration can offer a widget that takes a position; bash 3.2 has only the keys.
- **Kitty frames** are accepted today and thrown away (`kitty-pictures.ts`, `receive`); placements beside the cursor and other media are refused in `refusal` and `open`. Keep refusing until each one works, because programs ask first.
- **Closing** ends the shell at once (`channel-bank.ts`, `end`; `pty-manager.ts`, `kill`). CHAN-09 needs a state between open and ended.
- **Look Up.** The text is a picture, so macOS finds no word under the pointer. `webContents.showDefinitionForSelection()` works on a selection of the page, `BrowserWindow.previewFile()` on a path. A word placed unseen at its position and selected is one way; try it early.
- **AppleScript.** Electron offers nothing for it. It needs a dictionary in the bundle and native code in the process, and works only in the packaged app.
- **Specifications:** [graphics](https://sw.kovidgoyal.net/kitty/graphics-protocol/), [underlines](https://sw.kovidgoyal.net/kitty/underlines/), [pointer shapes](https://sw.kovidgoyal.net/kitty/pointer-shapes/), [clicks](https://sw.kovidgoyal.net/kitty/shell-integration/), [progress](https://conemu.github.io/en/AnsiEscapeCodes.html), [mode 2027](https://github.com/contour-terminal/terminal-unicode-core). The proposal on semantic prompts (`cl=line`) could not be opened; read it before INPUT-16.

## 6. Order of work

Each phase ends with `pnpm check`, `pnpm build && pnpm test:e2e`, a look at new pictures, and an app that could be released as it is.

| Phase | Content | Depends on |
|---|---|---|
| 1 | FIND-05 to 09, SEL-01 to 09, their settings and commands | - |
| 2 | TEXT-08 to 12, TERM-12. First the contract `CellGrid`, then the rest | - |
| 3 | INPUT-14, 15, SEC-01 to 05 | - |
| 4 | INPUT-16 to 21, APP-16 to 18, CHAN-09, 10, TERM-13 to 16, PAL-01 to 04, SHELL-13 | 1 (copy mode for INPUT-19), 2 (clusters for INPUT-16) |
| 5 | IMG-07 to 11, 13, COLOR-07, 08, INPUT-22 | 2 (underline colour for IMG-10) |
| 6 | SCRIPT-01 to 04, IMG-12 | spike 3 |

PANEL-18 and KEYS-10 belong to every phase: a setting or a command comes together with what it is for. NFR-11 goes with TERM-16. Phases 2 and 3 may run beside phase 1. Within phase 4 every block of the tables is a task of its own.

**Spikes, before the phase they belong to. Throw the code away and write down what came out.**

1. *Clusters (phase 2):* the addon or our own provider, in headless, with rewrapping in a full scrollback and with `xterm-repairs.ts`. zsh counts a family as 6 columns: see how far its line editor drifts, and whether that is bearable while editing.
2. *Look Up (phase 4):* does the pop-up stand at the word, does the force click arrive at all?
3. *Native code (phase 6):* a small addon for Apple events and `shm_open`, built for arm64 and x64, packed by `electron-builder`. Question that decides: can a program in one of our channels drive the app by `osascript` without macOS asking, because the app is its own parent? If so, SCRIPT-02 loses `input text`. If the addon costs more than it gives, phase 6 is dropped and the reason goes to the PRD.

**By hand at the end,** since tests use doubles or synthetic events: secure entry with another program that listens, left and right Option on the Polish layout with dead keys, force click, the Dock, VoiceOver in copy mode and palette, AppleScript in the packaged app.

## 7. Decisions made in this document

The owner asked for no questions, so these are decided. The first five are the ones to look at before work begins, because they can be felt every day.

1. **`y` without copy mode** (SEL-06). The owner asked for it for text selected with the mouse. It costs the shell one `y`, for instance the answer to a question, in exactly one case: something is selected with the mouse, in view, and not copied yet. COPIED shows what became of it, and the next `y` goes through. It can be turned off.
2. **Return no longer moves on** (FIND-06). It used to leave the match one was looking at. Up, `n` and Cmd+G go on.
3. **One Esc ends everything** (FIND-07), not first the selection and then the mode.
4. **Channels come back after a restart** (APP-17) by default, as fresh shells in their folders. Text is not stored, because it may hold secrets.
5. **AppleScript is off by default** (SCRIPT-03), because it can type into a shell. The interface for programs still cannot (API-06).
6. Copy mode has the keys of vi, because the owner named `y`, and those of the Mac beside them, so that nobody has to know vi.
7. Clusters count as two columns even where the shell counts more. Programs that ask (mode 2027) agree with us; an old one may be off by some columns in a line with such an emoji.
8. The question before a paste is the one that Cmd+W already asks: the same key again. It says how many lines there are and not what they say.
9. Undo keeps a closed channel for 10 s: long enough to notice the mistake, short enough that nobody wonders why a program still runs. The question for running jobs stays (APP-11).
10. Progress is a line of light on the tube and no bar of macOS, so that it is there in the compact monitor and in full screen, too.
11. Pictures from files may be read (IMG-11), against IMG-05, because programs in tmux and file managers send them this way. What is read is only drawn, never sent back, and every failure sounds alike, so that a host at the other end of ssh cannot find out which files there are.
12. Set colours stay after the program has ended (COLOR-07): programs that set a palette do so and quit.
