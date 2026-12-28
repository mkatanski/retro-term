# The settings screen

Chosen from three designs that were drawn through the real picture chain and judged twice. The base is "the dial", the design that began with the hard cases. Find, undo and the wording of conflicts come from the one that began with the keyboard, the figure per row and the overview of all shortcuts from the one that began with the atmosphere. The three drafts are not kept. Where this document and a picture differ, this document counts. The third version added the pages PROGRAMS and BUTTONS and the lists a row can open.

## 1. The idea

**Everything is a scale with a needle.** Pages are stations on a tuning dial, a slider is a scale, a choice is a scale with named stops, a switch is one with two, the scroll bar is one. One form, one gesture, one pair of keys (left, right). Only what has too many values for a scale, a command or a shell, is chosen from a **list** that opens at its row.

**What is left over is a measuring field**, wired to the focused row, on which the monitor shows what that row does. It is never needed to use a page.

**Every change counts at once and is saved; undo takes it back.** There is no OK and no Cancel.

No meaning depends on colour. States differ by frame, fill, hatching and light, so all five phosphors and `off` get the same screen. No bold: it closes the letters at 18.75 px. Capitals mean a control, mixed case a sentence.

## 2. Layout

**Text size:** `panelFontSize(window, dpr)` in `src/renderer/panel/panel-font-size.ts`: the largest of `FONT_SIZES` from 25 up that gives at least 104 x 20 cells, else 18.75. Never smaller when the window grows. The radar uses it too.

| Rows of the screen | R >= 18 | R < 18 |
|---|---|---|
| Dial: names, then scale | 0, 1 | 0, 1 |
| Blank (KEYS uses it for its overview) | 2 | - |
| Content | 3 .. R-4 | 2 .. R-4 |
| Rule (stroke at 0.6 of the row) | R-3 | R-3 |
| Help of the focused row | R-2 | R-2 |
| Keys that work now | R-1 | R-1 |

Every help text fits into the smallest window. A message that is longer (`DEGAUSS is now ... NEXT EFFECT LEVEL has no shortcut.`) takes the line of the keys as well while it lasts.

**Columns.**
- **C >= 104, wide:** controls `P = clamp(floor(C / 2), 55, 74)` columns from 0; field from P + 3 to C with its title in its first row, so control rows start one row lower.
- **74 <= C < 104, narrow:** controls take 55 columns; from column 58 a small field without title and graph paper shows the same figure in its compact form. With 9 or more rows left below the controls the field goes there instead, at full width.
- **C < 74:** controls only, in all columns.

**A row:** 0 changed lamp; label from 2, at most 20 letters; from 24 on 31 columns of control: a slider has 24 for the scale and 7 for the reading, right-aligned; a choice, a switch and an action may use all 31. What P has beyond 55 goes to the scales.

**Names on a scale:** one whole-cell gap for all, at least 2 blanks, the remainder left at the end; on the dial the gap is as large as the width allows and the remainder is split between both ends, so that the stations span the whole scale. All ten are in sight at every size, and none moves when another opens: with their digits from 104 columns, from 74 their plain names, there with `BEHAV` and `PROG`, below that short as stamped on a front panel, `PICT BEH TEXT SND CALL WIN PROG BTN KEYS SERV`. A base line at 0.97 H below them, without ticks; the factory value is a dot on that line with at least 2 px of dark above it. The dial keeps its ticks, they point down.

**Free space, in this order:** larger text; blank lines between groups (the last group first), then between all rows; longer scales up to P = 74; the rest is field. In the field nothing is enlarged to fill it: squares are 2 columns wide, a larger field has more of them, the figure stands in the middle.

**Too little height:** the page scrolls round the focused row and shows a scroll scale at the right end of the controls, its group notches clickable.

Checked sizes: the smallest window, 802x631, at 1x (58 x 12) and 2x (78 x 17), 802x1000, 1283x861 (106 x 21), 1800x1100 (124 x 23), 2560x1440 (115 x 20), 1800x520 (218 x 15).

## 3. Pages

`*` changed, `#` focused, `[ ]` chosen, `o` factory, `|` needle, `-` dim base line.

```
 0 [1 PICTURE] 2 BEHAVIOUR 3 TEXT 4 SOUND 5 CALLS 6 WINDOW 7 PROGRAMS 8 BUTTONS 9 KEYS 0 SERVICE
 1 '''''''|''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''''
    PHOSPHOR               COLOR  ICE  GREEN [AMBER] P7        AFTERGLOW   58 MS TO 10 %
  *#BRIGHTNESS##########   ===============o==|______    72 --o +-------------------------+
    GLOW                   ============|____________    50     |                         |
    INTERFERENCE           ======|__________________    25     |   the figure of the     |
                                                               |   focused row on        |
    EFFECTS                OFF  SUBTLE [FULL]                  |   graph paper           |
  * TEXT SIZE, PERCENT     50  75  100 [125] 150  175  200     |                         |
                                                               |                         |
    BURN-IN                ========|________________    35     |                         |
  * GLASS                  ===|______o______________    15     |                         |
    DEGAUSS                [> NOW ]                            +-------------------------+
    -----------------------------------------------------------------------------------
    Strength of the beam. Also the knob marked BRT.               3 CHANNELS KEEP RUNNING
    < > turn   RETURN type   R back to 65   U undo   / find   ESC close
```

| Page | Rows: setting, control |
|---|---|
| 1 PICTURE | PHOSPHOR choice · BRIGHTNESS, GLOW, INTERFERENCE sliders · EFFECTS choice · TEXT SIZE, PERCENT choice (`FONT_SIZES` as 50 to 200) · LIGATURES switch · BURN-IN, GLASS sliders · DEGAUSS `NOW` |
| 2 BEHAVIOUR | BOOT SEQUENCE, REACT TO LOAD, DRAW PICTURES SLOWLY switches · RADAR AFTER, MINUTES choice (NEVER 1 3 5 10 30) · RADAR `SHOW NOW` · CHANNELS COME BACK switch |
| 3 TEXT & KEYS (`TEXT` on the dial) | Y COPIES SELECTION, COPY ON SELECT, ASK BEFORE PASTING, GUARD PASSWORDS switches · OPTION AS ALT choice (OFF LEFT RIGHT BOTH) · HISTORY, THOUSANDS choice (1 5 10 25 50 100) |
| 4 SOUND | SOUND switch · VOLUME, MAINS HUM sliders · KEY CLICKS switch |
| 5 CALLS | CALL AFTER choice (NEVER 5S 10S 30S 1M 5M) · PROGRAMS MAY CALL, SHOW IN THE DOCK switches |
| 6 WINDOW | DROP-DOWN KEY shortcut · STATE OF THE KEY information (READY, TAKEN, OFF) · HIDE ON APP SWITCH switch · CHASSIS, PERCENT choice (60 to 150) · COMPACT MONITOR switch |
| 7 PROGRAMS | SHELL list · ASK BEFORE CLOSING, PROGRAMS MAY COPY, PICTURES FROM FILES, PROGRAM INTERFACE switches · REMOTE PROGRAMS choice (ASK TRUSTED OFF) · TRUSTED SERVERS list, section 5 · APPLESCRIPT switch |
| 8 BUTTONS | KEY 1 to KEY 5 lists: the five keys of the chassis, each with its legend, section 5 |
| 9 KEYS | all commands with their shortcuts, section 4 |
| 0 SERVICE | VERSION, ELECTRON, CHROME, GPU, SHELL, UPTIME, CHANNELS information · FACTORY SETTINGS `RESTORE` |

**The dial** carries a small lamp in front of a page that holds changed values, and a filled one when something is wrong there (6 WINDOW while its key is taken, 7 PROGRAMS while the chosen shell is gone). With the focus on the dial the help line says it in words: `Amber, 72. 2 changed.`

**The field** follows the focus, and the pointer while it rests on another row; so does the help line. Title left, reading right.

| Row | Figure and reading |
|---|---|
| Dial, BRIGHTNESS, GLOW, INTERFERENCE | test card: circle, seven converging lines, gratings, 8 grey steps, corner circles; the part to look at is lit. `ALL 8 STEPS SHOULD SHOW`, `LINES SHOULD STAY APART`, `CIRCLE SHOULD STAND STILL` |
| PHOSPHOR | afterglow curves of the chosen tube, one per colour channel; time to 10 % with the effects as they are; `NONE WHILE EFFECTS OFF` |
| EFFECTS | a raster grid on the glass, bent and lined as the level says |
| TEXT SIZE | a ladder of cells in the sizes, the chosen one lit; `TERMINAL 83 x 16` |
| LIGATURES | an arrow and a sign for "not equal" on the pixel grid, two cells each, joined or apart; `ONE SIGN`, `TWO SIGNS` |
| BURN-IN | a figure and its faint ghost beside it, as strong as set; `FULL AFTER 20 MINUTES` |
| GLASS | dust, streaks and a fingerprint, as many as set |
| DEGAUSS | coil and its dying field; `COIL READY` |
| BOOT SEQUENCE | four moments of the start as small screens |
| REACT TO LOAD | the last minute of real load as a trace, below it the picture getting narrower; `LOAD 23 %` |
| DRAW PICTURES SLOWLY | a picture half drawn, with the line that is being written |
| RADAR (both) | idle clock: 30 minutes on a face, the idle time as a heavy arc, a sweep where it ends; `RADAR AFTER 10 MIN` |
| CHANNELS COME BACK | three channels, the switch, and below it the same three or one that is new; `THE SAME CHANNELS`, `ONE NEW CHANNEL` |
| Y COPIES SELECTION | selected text and the key Y, whose way goes to the clipboard or behind the prompt; `COPIES IT`, `IS TYPED` |
| COPY ON SELECT | the pointer at the end of the selected text, and the way to the clipboard with its gate; `COPIED`, `ONLY SELECTED` |
| ASK BEFORE PASTING | three lines of the clipboard wait below a question, or stand behind prompts with their answers; `ASKS FIRST`, `RUN AT ONCE` |
| GUARD PASSWORDS | keyboard and monitor, and the branch to another program, or a padlock in its place; `NOBODY LISTENS`, `OTHERS MAY LISTEN` |
| OPTION AS ALT | the lowest row of the keyboard, above each Option key what it makes of an A; `BOTH TYPE ACCENTS`, `LEFT IS ALT` |
| HISTORY, THOUSANDS | the lines above the screen up to the mark of the chosen length; `18 MB WHEN FULL` |
| PICTURES FROM FILES | the picture in a file, the way to the screen with its gate; `OPEN`, `SHUT` |
| VOLUME | needle meter |
| SOUND, MAINS HUM, KEY CLICKS | loudspeaker trace: hum and clicks at the present level, a flat line when off; `SILENT` |
| CALLS (all) | LS, GIT PUSH, TESTS, BUILD on a logarithmic time axis; those past the limit call; `CALLS AFTER 10 S` |
| DROP-DOWN KEY, STATE OF THE KEY, HIDE ON APP SWITCH | the monitor coming down over other windows; `ABOVE EVERY APP` |
| CHASSIS, COMPACT MONITOR | front view of the monitor in the chosen size, with or without its housing; `100 PERCENT`, `WITH ITS HOUSING` |
| SHELL | the tube of a new channel with the prompt of the shell, dim and without a cursor when it is gone; the path, of the marked entry while the list is open, or `NOT FOUND` |
| ASK BEFORE CLOSING | a channel with a job in it, and the question that lies over it, or not; `ASKS FIRST`, `CLOSES AT ONCE` |
| PROGRAMS MAY COPY | a program, the way to the clipboard with its gate open or shut, and none back; `OPEN`, `SHUT` |
| PROGRAM INTERFACE | plug and socket, together or apart; `PLUGGED IN`, `UNPLUGGED` |
| REMOTE PROGRAMS | a cabinet with a lit drawer, the dashed line to the tube, and there a question with its answers, a light that is on already, with a list beside its way, or a cross before the tube; `ASKS FIRST`, `FROM THE LIST ONLY`, `REFUSED`, the last also while PROGRAM INTERFACE is off |
| TRUSTED SERVERS | the same: `COMES IN`, `REFUSED` while REMOTE PROGRAMS or PROGRAM INTERFACE is off, `NOBODY IS TRUSTED` |
| APPLESCRIPT | a script, the way to the tube with its gate; `OBEYED`, `REFUSED` |
| BUTTONS (all, the dial too) | the five keys as they stand on the chassis with their legends, the one of the row lit and named below; the marked entry and the text that is being written show there before they count; `A COMMAND`, `TYPED AND RUN`, `ONLY TYPED`, `DOES NOTHING` |
| SERVICE | the tube in section with its beam; `PHOSPHOR AMBER`. On FACTORY SETTINGS: the list of section 8 |

The live ones (load, uptime) redraw once a second at most and stand still otherwise.

## 4. KEYS

**Overview**, from 104 x 20 cells while nothing is being recorded: all commands in three columns over the full width, rows 2 .. R-4, no field. Left EDIT, WINDOW; middle CHANNELS, VIEW; right MONITOR. They are more than a screen of 21 rows holds, so the three scroll as one, with a scale at the right end. Label, dim leader dots, shortcut as `CMD+SHIFT+E` (`NONE` dim). Each column is as wide as its longest label and shortcut need and the rest is shared, so that no default label is cut at 104 columns. Two blanks between label and shortcut at least; a long shortcut shortens the label with `…`, never itself. Left and Right change the column, staying in the row where possible.

**List**, in smaller screens and while recording: `COMMAND_GROUPS` and `COMMAND_IDS` in order, one under the other; the first line always names the group of the next. Shortcuts as key caps. Left and Right jump to the previous and next group. When recording starts from the overview the list stands with that command in view; afterwards the overview returns with the focus on it.

**Buttons** in drawers are framed like an action, without its arrow; the brackets in this text only stand for the frame. **Key caps:** letters keep a quarter of a column from the frame on both sides. Frame 1.25 px from 0.12 to 0.84 H with a heavier lower edge, 2 columns apart. Names: CTRL OPT CMD SHIFT, then the key, in the order of the canonical spelling.

### Recorder

Return, Space, a click on the shortcut or a double click on the row opens a drawer below the row: a heavy frame round the row and the next lines, on the upper edge of the first and inside the last, so that it touches no key cap and no button; the rows below move down. The field shows the keyboard. In narrow screens the list shrinks to the drawer and the keyboard stands below it, beginning where the words of the drawer do. Where it has no lines to spare there, F13 to F20 (in two rows) and the legend stand on its right.

The keyboard shows, for the modifiers held: free keys in a thin frame, taken ones hatched, those of macOS and of the shell crossed out, held ones filled, with dark letters or a dark arrow; above it a row F13 to F20; below it a legend, and the name of the command whose key the pointer is on. Keys and modifiers can be clicked: a modifier latches, a key completes the shortcut, so the mouse alone can record. With Ctrl alone, Alt alone, Shift alone all keys are crossed out and the title says `CTRL ALONE BELONGS TO THE SHELL`.

| State | In the drawer | Leaves by |
|---|---|---|
| waiting | `PRESS THE NEW SHORTCUT` / `Hold CMD, or CTRL and OPT, or use F13 to F20.` | keys: checked |
| holding | caps of what is held and an empty one | released: waiting |
| refused, `needs-command` | the caps, crossed out / `That key belongs to the shell. Hold CMD, or CTRL and OPT, or use F13 to F20.` | another shortcut: checked |
| refused, `reserved` | the caps, crossed out / `That one belongs to macOS. Try another.` | another shortcut: checked |
| free, or the same as before | - | saved, drawer closes |
| taken | two lines: `DEGAUSS  CMD SHIFT D > CMD SHIFT E` / `NEXT EFFECT LEVEL  CMD SHIFT E > NONE`, and two buttons `[MOVE IT] [LEAVE IT]`, the first focused | Return or the same shortcut again: saved; Left, Right choose; Esc: both stay; another shortcut: checked |

While both rows of a conflict are in view the losing one is crossed out and a hot line with an arrowhead runs to it through the gutter. In every state but `taken`, bare Delete means no shortcut, bare Esc leaves things as they were; both stand in the drawer and nowhere else. The help line says `No shortcut does anything while this one is asked for.`, the key line `ANY SHORTCUT record it`, after a refused one `ANY SHORTCUT try another`. While a taken one waits for an answer the help line asks `PASTE has this shortcut. Move it?` and the key line says `< > choose   RETURN do it   ANY SHORTCUT try another   ESC leave it`.

After saving the help line says for 4 s `DEGAUSS is now CMD SHIFT E. NEXT EFFECT LEVEL has no shortcut.` When macOS refuses the global one, 6 WINDOW shows STATE OF THE KEY `TAKEN` and the help line `Another app holds this key. Record a different one.`

While the recorder or the find line is open, no shortcut of the menu acts and the global one is released (`captureShortcut(true)`); it always ends when the drawer or line closes, the screen closes or the window loses focus.

The same drawer serves DROP-DOWN KEY on 6 WINDOW.

## 5. Rows and their states

### Lists: a key, the shell, the trusted servers

The row shows what is chosen and an arrowhead that points down, a key also its legend in a plate as on the chassis: `KEY 3  [RADAR]  PROCESS RADAR v`. A shell stands by its name, that of the system as `SYSTEM (zsh)`, one that is not on this Mac any more as `fish` with `GONE`.

Return, Space, a click on what is chosen or a double click on the row opens the list in a drawer like that of the recorder. It takes the lines below its row, in a small window all there are, and shows a scroll scale at its right end when it is longer. It opens on the entry in use, which has a frame; the marked one is filled. Second column: the legend a key would get, the path of a shell, whose beginning goes first when it is too long. Right, dim: the group, where one begins.

| List | Entries |
|---|---|
| KEY 1 to 5 | `NOTHING` · `A TEXT` · every command but those that press keys, in the groups and words of KEYS |
| SHELL | `SYSTEM (zsh)` · each shell by name and path · the chosen one with `GONE`, if it is none of them |

| Key | Does in an open list |
|---|---|
| Up, Down, Page Up, Page Down, Home, End | mark another entry; the wheel turns the list, the pointer marks what it rests on |
| Left, Right | previous, next group |
| letters | the next entry that begins with them, or else has a word that does; the same letter again goes on to the next |
| Return, Space, a click | takes the entry: it counts at once and the list closes |
| Esc, a click beside it | closes it, nothing changes |
| Tab | closes it and goes on to the next row |

The second half of a double click takes nothing: the list may have come to lie under the pointer. The shells are asked for at every opening of the screen. Until they are known only `SYSTEM` and the chosen one are listed, and none counts as gone.

**A text.** `A TEXT` changes the drawer: the text, `THEN RETURN` with OFF and ON (ON for a new text), `RETURN set it` and `ESC back`. The text is a real input of the page, so dead keys, Option and input methods write in it as everywhere, and their Return and Esc are theirs. Its letters and its cursor are drawn; a long text moves so that the cursor stays in sight, cut ends are `…`. Tab, Up and Down go between text and switch; Cmd+A, C, X, V mean the text. It is one line of at most 512 letters, control characters are left out; an empty one is `NOTHING`. While it is written no shortcut that needs the terminal acts, and a click beside the drawer does nothing, so that no text is lost by accident.

**The trusted servers** are no setting: main keeps them, only an answer to a question adds one (`docs/PRD-remote.md`, 4.3), and here they can only be taken off. The row says `2 SERVERS` and counts as changed, or `NONE`, and then it is information. The list has each server with the day of the ALWAYS on the right, and `ALL OF THEM` at the end. A long name loses its beginning, letters beyond ASCII stand by their number (`\u{17c}`), so that no two look alike.

Return, Space, Delete or a click on an entry asks in the drawer, for there is no undo: `ada@harbour.example has to ask again.` `[REMOVE IT] [KEEP IT]`, for all of them `[KEEP THEM] [REMOVE ALL]`. The first has the focus: whoever has chosen one server means it, and all at once take one key more, as a restore does. As in section 8, key repeat and whatever comes within 300 ms is ignored, and so is the second half of a double click. Afterwards the list stays open while there is another one, and the mark never moves onto `ALL OF THEM` by itself. R on the row asks about all. What was taken off counts at once, also for a light that is on.

**Legends** have at most 6 letters, A to Z, digits and the hyphen (`legendOf` in `src/shared/button-legend.ts`, for the chassis too). Every command has its word: `NEW FIND RADAR COIL FULL ANSWER SETUP AGAIN BACK CH 1 ...`, no two the same. A text gives its first word that leaves something, `git status` is `GIT`, accents are taken off; `TEXT` when none does. Nothing gives none.

### All rows

Strokes in CSS px at a row pitch of 26.5, growing with it; light in brackets. H is the row pitch.

| Kind | Normal | Focused |
|---|---|---|
| Label | text, full light | the 22 columns 1 .. 22 filled, text dark |
| Slider | base line at 0.80 H and 21 ticks (0.4), bar 0.15 H thick (0.8), needle 3 (1.2) from 0.12 to 0.90 H | base line 0.75, bar 1.2, needle 2.0, reading hot |
| Choice, switch | names dim, the chosen one in full light in a frame (1.5, 1.0) half a column wider each side | the chosen one filled, no frame |
| Action | frame 2.5 (0.9) with an arrow | filled, the same arrow dark |
| Information | label dim, value plain | value hot |
| List | value plain with an arrowhead; the legend of a key in a frame with a heavier lower edge | value hot, legend and frame too |

| State | Looks like |
|---|---|
| Focused, wide | a wire from the last thing drawn in the row to a lamp on the edge of the field; the twin on the chassis (knob, phosphor switch, key) is highlighted |
| Hovered | four corner marks round the label, pointer cursor. Hover never moves the focus |
| Dragged | needle 5 wide |
| Changed | lamp in column 0, factory dot on the scale, `R back to 65` in the key line |
| Without effect now | base line dashed and `IDLE` in place of the reading, but for the focused row, whose number counts; still adjustable; the help line says why |

**When the picture is hard to read** (brightness < 25; with effects on, glow > 80 or interference > 70) dim text is drawn in full light. What would be filled gets a heavy frame (2.5, 2.0) and hot letters instead: light that spreads closes dark letters.

## 6. Keyboard

| Key | Does |
|---|---|
| Up, Down | previous, next row, information included; Up from the first row reaches the dial. No wrapping |
| Tab, Shift+Tab | dial, rows, dial |
| Left, Right | slider: to the next multiple of 5, with Shift by 1; choice: one stop, no wrapping; switch: OFF, ON; dial: page; KEYS: column or group |
| Home, End | on a slider and a choice its first, last value; elsewhere the first, last row |
| Page Up, Page Down | a view in a list that scrolls |
| Return | slider: type a value in the reading (digits, Return sets, Esc cancels); switch flips; choice: next stop, wrapping; action runs; shortcut: recorder; list: opens; information: copies all lines |
| Space | as Return, but nothing on a slider |
| R | factory value of the row, also of a shortcut (asks like the recorder when it is taken) |
| Delete | on a shortcut: none. On a key: nothing. Nowhere else |
| U, Cmd+Z; Shift+U, Cmd+Shift+Z | undo; redo |
| 1 to 9, 0 | page |
| / | find |
| Esc | drag: the value before it; typed value, drawer, question, find: closes that; the text of a key: back to its list; else closes the screen |
| the shortcut of SETTINGS | closes, from everywhere but the recorder |

Shortcuts of MONITOR, VIEW, Minimize and Close Window work, and their row follows; Process Radar closes the screen first; Answer Call closes it and answers; the others do nothing. The menu item, the name plate and Esc work also when SETTINGS has no shortcut.

**Undo** has 100 steps since the screen was opened, changes on the chassis and by shortcut included. Changes of the same setting less than 2 s apart are one step, so is a drag, a moved shortcut and a restore. The focus goes to the row that changed, and the help line says `BRIGHTNESS is back at 65.`; `Nothing to undo.`

**Find** (`/`, or a click on `/ find`) replaces the dial's names by a line `/ GL_`. Below it the matching rows of all pages, live: Up, Down, Left, Right, Return, R work on them at once. Every typed character goes to the line, so U, R and digits do not act there; Backspace deletes. The text may stand anywhere in label, page name, the plain words of section 9 or what a list is set to. A list opens there too, and as long as it is open the menu hears its shortcuts again. Empty, it lists everything that differs from the factory. A pressed shortcut is looked up instead of carried out: its owner, or `CMD SHIFT Y is free.`, with its keys filled on the keyboard in the field. Tab goes to the row's page, Esc back to where one was. Nothing found: `Nothing here is called XYZ.`

## 7. Mouse

- A position goes through `pointToPicture(client, geometry())` before anything is looked up. A row is hit over its whole height and width.
- **Slider:** press moves the needle there and takes it; within 8 px of the needle it is taken without a jump. The pointer is captured, only x counts, and the value changes only once the pointer has moved 1 px, so a sagging picture does not creep. The needle catches the factory dot within 1. A click on the reading types a value.
- **Choice, dial:** click a name, or drag the frame. **Switch:** a click anywhere on it flips it. A click on a label only focuses the row, and never moves the view, so that a second click finds the same row. **List:** a click on what is chosen opens it, one on an entry takes it. In a text a click puts the cursor there.
- **Every hint in the key line is a button** and does what its key does.
- The wheel scrolls lists and never changes a value. Knobs and keys of the chassis keep working, and so do all shortcuts but those for the text behind the settings; a channel's closes them, and so does Cmd+W. What the monitor has to say, `COIL IS HOT` or `PHOSPHOR GREEN`, stands in the help line instead of an OSD.

## 8. Restore

`RESTORE` opens the drawer: `Puts 4 settings and 1 shortcut back.` and two buttons `[KEEP MINE] [RESTORE]` with the focus on the first. Left, Right choose, Return does, Esc keeps. Key repeat, and any Return or click within 300 ms of the opening, is ignored, so neither a held key nor a double click restores. The field lists each change from present to factory, `GLOW  72 > 50`, `ANSWER CALL  CMD SHIFT D > CMD J`, and `AND 3 MORE` when it is full, to which Up, Down and the wheel lead while the question is open. The small field puts each value below its name, or names only where that has no room; without a wide field the list takes the place of the information rows while the drawer is open. Afterwards: `Restored. U brings your settings back.` With nothing changed the row is information: `NOTHING CHANGED`, and Return is not offered.

The trusted servers go as well, for as it left the factory the monitor trusts nobody. The question says so (`Puts 4 settings, 1 shortcut back. 2 servers go.`), and so does the message, since undo cannot bring them back: `Restored. U brings your settings back, not the servers.`

## 9. Words

Help lines have at most 53 characters. In brackets the plain words that find also matches.

| Row | Help |
|---|---|
| PHOSPHOR (colour, theme) | `Coating of the tube. Also the switch marked PHOSPHOR.` |
| BRIGHTNESS (contrast) / GLOW (bloom, blur) | `Strength of the beam. Also the knob marked BRT.` / `Light that spreads in the glass. Also the knob GLOW.` |
| INTERFERENCE (noise, snow, glitch) | `Snow and shaking lines. Also the knob marked INT.` |
| EFFECTS (crt, curve, scanlines) / TEXT SIZE (font, zoom) | `OFF gives flat, steady, crisp text.` / `Size of the text in the terminal, not on this screen.` |
| LIGATURES (font, arrows) | `Draws arrows like -> and signs like != as one sign.` |
| BURN-IN (ghost) / GLASS (dust, reflection) | `How strongly a still picture stays in the phosphor.` / `Dust, fingerprints and the reflection on the glass.` |
| DEGAUSS (coil) | `Shakes the stains out of the picture. Takes a moment.` |
| BOOT SEQUENCE (start) / REACT TO LOAD (cpu) | `The monitor tests itself when it is switched on.` / `Hum and picture follow how hard the Mac is working.` |
| DRAW PICTURES SLOWLY (images, scan) | `Pictures appear line by line instead of at once.` |
| RADAR AFTER (idle, processes, screensaver) / RADAR | `Shows the running processes when nothing happens.` / `Closes this screen and shows the process radar.` |
| CHANNELS COME BACK (restart, session, tabs) | `After a restart: their numbers, shells and folders.` |
| Y COPIES SELECTION (yank, vi, clipboard) / COPY ON SELECT (clipboard, mouse) | `Y copies what the mouse has selected, once.` / `Letting go of the mouse copies what it selected.` |
| ASK BEFORE PASTING (clipboard, newline) / GUARD PASSWORDS (password, sudo, secure keyboard entry) | `Asks first when pasted lines would run at once.` / `No other app can listen while a password is typed.` |
| OPTION AS ALT (meta, escape, accents) / HISTORY, THOUSANDS (scrollback, buffer, memory) | `This Option key sends ESC and types no accents.` / `A channel may take 18 MB for each 10 thousand.` |
| SOUND / VOLUME / MAINS HUM / KEY CLICKS | `Every sound the monitor makes.` / `Loudness of everything.` / `Share of the mains hum in it.` / `A relay answers every key.` |
| CALL AFTER (notify, done) / PROGRAMS MAY CALL (bell, claude) / SHOW IN THE DOCK (badge) | `Calls when a command ends that ran longer than this.` / `Programs may call too: bell, notice or a question.` / `A call also shows on the icon in the Dock.` |
| DROP-DOWN KEY (global, hotkey) / HIDE ON APP SWITCH | `Drops the monitor from the top edge, in any app.` / `The dropped monitor leaves when you use another app.` |
| CHASSIS (housing, bezel, scale, buttons) / COMPACT MONITOR (housing, bezel, frameless) | `Size of housing, knobs, keys and lamps.` / `Only the screen and its frame, without the housing.` |
| STATE OF THE KEY: READY / TAKEN / OFF | `macOS gives this key to Retro-Term.` / `Another app holds this key. Record a different one.` / `No key is set, so nothing drops down.` |
| SHELL (zsh, bash, login) / one without marks / one that is gone | `Channels opened from now on start it.` / `It runs, but the monitor does not see its commands.` / `This shell is gone, so channels start the system's.` |
| ASK BEFORE CLOSING (quit, job) | `Asks first when a command is still running.` |
| PROGRAMS MAY COPY (clipboard, osc 52) / PROGRAM INTERFACE (socket, game, sonar, sdk) | `Programs may fill the clipboard, but never read it.` / `Programs may work the monitor and draw on it.` |
| REMOTE PROGRAMS (ssh, server, telnet, game) | `Servers ask you first. TRUSTED lets in only the list.` |
| TRUSTED SERVERS (ssh, always, host, game, and the names in it) / while there is none | `All programs on these servers may work the monitor.` / `ALWAYS, the answer to a question, puts one here.` |
| in its list: a server / ALL OF THEM / the question | `No program on this server asks. RETURN takes it off.` / `Takes all of them off this list.` / `A light that comes from there goes out at once.` |
| PICTURES FROM FILES (kitty, images) | `Programs may show a picture by naming its file.` |
| APPLESCRIPT (automation, osascript, script) / in a copy without the addon | `Scripts of apps may open, show and close channels.` / `This copy of the app was built without AppleScript.` |
| KEY 1 to KEY 5 (button, legend, macro) | `What this key of the chassis does when it is pressed.` |
| in the list of a key: NOTHING / A TEXT / a command | `The key does nothing, and nothing stands above it.` / `Types a text of your own into the terminal.` / `The same as the command in the menu.` |
| the text of a key | `It is typed where the cursor of the terminal stands.` |
| SERVICE rows / FACTORY SETTINGS (reset, default) | `For a bug report. RETURN copies all the lines.` / `Puts every setting and shortcut back. Asks first.` |
| a command | `RETURN records a new shortcut for it.` |
| without effect | `Shows nothing while EFFECTS is OFF.` / `Not heard while SOUND is OFF.` / `Nobody can ask while PROGRAM INTERFACE is OFF.` |

Key line: `< > turn`, `RETURN type` / `next` / `switch` / `do it` / `record` / `choose` / `copy`, `DELETE no shortcut` / `nothing`, `R back to <value>` (only on a changed row), `U undo` (only when there is something), `/ find`, `ESC close`. It drops hints from the left of `/ find` when they do not fit, never `ESC close`. In a list: `< > group   RETURN take it   A-Z go to   ESC leave it`.

On wide screens the right of the help line says `3 CHANNELS KEEP RUNNING` (those whose shell has not ended), or filled `CHANNEL 2 CALLS`: a click on that, or the shortcut of Answer Call, closes the screen and answers.

## 10. Motion

| Open | 0 ms | | done at 240 ms |
|---|---|---|---|
| | the dial grows from its middle, 0-80 | rows written from the top, 40-180 | the beam draws the field, 80-240 |

A page: the needle slides in 100 ms, rows are written in 100 ms, the field in 160 ms. Closing takes 0 ms: the terminal is there in the next frame and the settings fade as afterglow. Find, drawer, question, values and messages come at once. Input counts from the first frame and ends the motion. Values never ease. Nothing blinks. With `off` or reduced motion every change is one frame. With key clicks on, keys click here as in the terminal; the screen has no other sounds.

The layout is a function of window, pixel ratio, page and state. The state holds page, focused row, drawer, find text and undo, never a pixel, so a resize cannot lose the focus. A resize ends a drag and keeps its value. The screen reopens on the last page and row.

## 11. Semantic DOM

`role=dialog` "Settings" (`data-testid="settings"`, `data-page`), modal; the terminal mirror is `inert` meanwhile. Real focus sits on the elements, it is the drawn focus, and their key events drive the screen, so nothing can reach the shell.

| Drawn | Element |
|---|---|
| dial | `tablist` "Pages", 10 `tab`s named without number ("Picture"), one `tabpanel` |
| slider | `slider`, 0 to 100, name in sentence case without the unit ("Burn-in"), value text `72, factory 65` |
| typed value | `spinbutton` of the same name |
| choice | `radiogroup` with `radio`s ("Text size": "125 %") |
| switch | `switch` |
| action | `button` "Degauss now", "Show the radar now", "Restore factory settings" |
| shortcut | `button` "Degauss", `aria-keyshortcuts` and a description "Command Shift D, changed" |
| list | `combobox` "Key 1" to "Key 5", "Shell", "Trusted servers" ("2 servers"), its text what is chosen: "Process Radar", "Runs git status", "Types ssh", "Nothing", "System (zsh)", "fish, gone, /opt/gone/fish" |
| open list | `listbox` named like its row, all entries as `option`s ("A text", "dash, /bin/dash") with group and legend as description; the one in use is `aria-selected`, the marked one has the focus |
| text of a key | `dialog` "Text of key 3" with a `textbox` of that name, a `switch` "Return at the end" and the buttons "Set it", "Back" |
| information | `term` and `definition` |
| recorder | `alertdialog` "New shortcut for Degauss", its lines a live region; buttons "Move it", "Leave it" |
| restore | `alertdialog` "Restore factory settings?", buttons "Keep mine", "Restore" |
| a server that is to go | `alertdialog` "Remove ada@harbour.example?" or "Remove all servers?", buttons "Remove it", "Keep it" or "Keep them", "Remove all" |
| find | `searchbox` "Find"; the results are the same widgets |
| help line and messages | one `status` |
| hints | `button`s without tab stop, named by their words ("Close", "Find", "Undo", "Back to 65") |

Each element lies over its drawing, mapped through the curvature, with `pointer-events: none`: the mouse goes through section 7, tests may click with coordinates or act by keys. On the chassis the twins of the rows are the `slider` "Phosphor" and the five keys. A changed row has `data-changed="true"`, one without effect `aria-description` with the reason.
