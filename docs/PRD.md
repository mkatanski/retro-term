# retro-term: product requirements

Status, 2026-12-26: everything up to the fifth version (V5) is built. What is still to be tried by hand stands in section 8. Look target: [`reference/target-look.png`](reference/target-look.png). Settings screen: [`design/settings-screen.md`](design/settings-screen.md). Interface for programs: [`api.md`](api.md). What V5 left out, and why: [`PRD-V5.md`](PRD-V5.md). The example game for the interface, built: [`PRD-slack-water.md`](PRD-slack-water.md). The interface for programs on other machines, over ssh and in tmux, planned: [`PRD-remote.md`](PRD-remote.md).
Priorities: **P0** = in the prototype, **V2** = in the second version (sections 4.14 to 4.24), **V3** = in the third (sections 4.25 to 4.30 and rows elsewhere), **V4** = in the fourth (forms of the chassis), **V5** = in the fifth (sections 4.31 to 4.34 and rows elsewhere), **P1** = later. IDs are stable: never renumber or reuse one.

## 1. Problem and vision

**What drives it.** Retro-Term is a platform for terminal and retro games. It gives a game what no ordinary terminal has: a machine to be played on, with a tube, lamps, knobs and keys that the game can work. It is tied to no game, and a game that uses it still runs in every other terminal. Because it is a platform, it has to be a complete terminal first: what follows is about that, and about the object.

Terminal emulators are flat rectangles of text. CRT-styled ones usually put a filter over the text and stop there. The owner wants a terminal that feels like a physical object from a 1979 vision of the future, and is still the terminal they work in all day.

retro-term is a real macOS terminal emulator (Electron). The whole window **is** the monitor: a worn, cream-grey metal chassis around a recessed amber CRT, with knobs, lamps and buttons that work. Behind the glass runs the user's own login shell in a real PTY. The mood is that of Alien and Alien: Isolation, with no copied logos, names, sounds or assets.

**Target users.** Whoever plays or makes games for the terminal, on a Mac: the player wants the machine around the game, the maker wants to use it without writing the game twice. And a developer on a Mac (the owner first) who lives in zsh or bash, vim, tmux, ssh and Claude Code, types Polish, uses a Retina display, and wants the look without losing a working terminal.

## 2. Goals, non-goals, anti-goals

**Goals**

1. It is a real terminal: vim, htop, tmux, ssh, less and Claude Code work with no special setup.
2. A screenshot of the default window next to the reference reads as the same kind of object.
3. The monitor reacts: controls, lamps, screen and sound respond to what the user and the shell do.
4. Effects never cost input latency, PTY throughput or legibility, and can be turned off.
5. The monitor is alive (V2): the tube ages and can be degaussed, feels the machine it is connected to, has channels, receives pictures, calls when something is ready, and watches over the processes when nobody is there.
6. Everything the user can change, every shortcut included, is changed on the monitor's own screen, by keyboard or mouse (V2).
7. The monitor can be programmed (V3), which is what makes it a platform for games: programs in it draw on the tube and use its lamps, keys and effects through an open interface, the same one that the app's own graphics go through.
8. Everything can be done from the keyboard, and the usual comforts of a Mac terminal are there (V5): search, copy mode, a command palette, emoji, films, progress, passwords that nobody else hears.
9. Regressions are caught by unit tests, Playwright e2e tests and lab screenshots.

**Platform:** macOS on arm64 and x64 only. Stack: Electron 45, TypeScript 6 strict, node-pty 1.1, `@xterm/headless` 6, WebGPU + WGSL.

**Non-goals (P1 or never):** splits, multiple windows, Windows and Linux builds, themes beyond the presets, plugins, signing and auto-update. Animated pictures were one until V5 (IMG-07).

**Anti-goals**

- A film prop that only plays an animation. After the boot log the screen shows the real shell; what else may appear there is real too: the settings (4.14) are the app's own, and the radar (4.21) shows processes that are really running, only when nobody is using the terminal.
- A pixel copy of the reference or of any film or game property. Its name plate and its on-screen text must not appear in the product.
- An effect that hides text, delays a keystroke, or changes what gets copied. A screen that is not the terminal (settings, radar) never lets a key through to the shell.
- A CSS filter over an ordinary terminal widget.

## 3. The look

Measured from the reference (1283 x 861 px, sRGB). Colours are medians of sampled areas, so treat them as targets for the finished frame, not as shader inputs.

### 3.1 Geometry

Fractions are of the chassis box (1230 x 807 px in the image, corner radius about 23 px). One image pixel is `scale` points in the app (APP-02).

| Part | Position and size |
|---|---|
| CRT glass | x 0.058-0.941, y 0.135-0.862; 1087 x 587 px, corner radius about 27 px |
| Recess (bezel) | x 0.037-0.962, y 0.103-0.886; raised lip about 8 px, then a dark slope 17-25 px wide down to the glass |
| Name plate | top left, x 0.048-0.163, y 0.041-0.079; 142 x 31 px |
| Vents | top right, x 0.589-0.949, y 0.043-0.079; 40 vertical slots, 6 px wide, 11.2 px pitch |
| Screws | 4 slotted heads, 13 px across, about 20 px in from each corner |
| Knobs | bottom left; 3 at 73 px pitch, 55 px black ring, 43 px dark face, short light pointer line |
| LEDs | right of the knobs; 3 (V2: 4) at 26 px pitch, 10 px lens in a dark socket |
| Programmable keys | 5 squares of 32 x 29 px, 39 px pitch, left of the switches (V3; in the reference 4 at bottom centre, which chose the phosphor) |
| Phosphor switch (V3, not in the reference) | a rotary switch the size of a knob, with 5 small lamps in the colours of the phosphors on a 270 degree arc around it |
| Channel switch (V2, not in the reference) | between phosphor switch and grille: the same switch with 8 lamps |
| Speaker grille | bottom right, x 0.715-0.943, y 0.923-0.965; 4 horizontal slots, 6 px high, 9 px pitch |

### 3.2 Materials and light

| Area | Hex | Notes |
|---|---|---|
| Chassis, top left / top middle | `#AA987D` / `#A79E89` | warm cream |
| Chassis, top right / right side | `#B9C7C2` / `#65746D` | cold teal light from the upper right |
| Chassis, left side / bottom | `#705C40` / `#5A4B36` | brown, falling into shade |
| Name plate, its text | `#847157`, text up to `#CDBFA6` | condensed sans capitals, wide tracking, thin dark lower edge |
| Vent and grille slots | `#2D2D26`, `#14120E` | |
| Bezel slope | `#2A2219` top, `#2D2C23` left, `#292822` right, `#342F26` bottom | faintly lit by the screen |
| Shadow under the recess | `#1A160F` | falls down and to the right |
| Knob face / ring | `#353228` / `#100E09` | |
| Button unlit / lit | `#695F4B` / `#753A06` | the lit one is orange, seen in shade |
| LEDs | `#D6C6B3` warm white, `#BECDC3` pale cyan, `#612512` dark red | the first two lit, red idle |

Painted metal, matt, old. Vertical rust and dirt streaks of varying width run down the top strip, strongest in the middle. Soft brown blotches, thin diagonal pale scratches (20-60 px), small pale chips. The outer edge has a thin chamfer. Light comes from above: sRGB values at the top are about twice those at the bottom. Knobs and buttons cast hard shadows down and slightly right. The outer dark area in the image is its page, not our product: our window is transparent there.

### 3.3 Screen and text

- **Raster.** The unlit screen glows: `#5F2F0A` in the centre, `#2C1503` at the edges, `#210F02` in the corners (24 % and 15 % of the centre in linear luminance).
- **Scanlines.** 8 px period, half bright and half dark, crisp. Dark lines have about 60 % of the bright lines' linear luminance (`#502506` against `#643311`), on text too (`#CA9553` against `#F5C266`).
- **Text.** VT323-like bitmap letters, strokes `#F5C266`, peaks `#FEC270`, with a tight warm halo. Column pitch 16.6 px, row pitch 44 px, which is 1.06 em. The text block is inset about 50 px.
- **Curvature.** Barely visible in the reference. Ours is a little stronger but stays mild (CRT-01).

## 4. Functional requirements

`V` = how it is verified: **U** unit (Vitest), **E** e2e (Playwright), **L** visual lab, **M** manual. See section 6.

### 4.1 APP: window and lifecycle

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| APP-01 | P0 | One frameless, transparent window filled by the monitor | In a window screenshot alpha is 0 in all four corner pixels and 255 at the chassis and CRT centres | E |
| APP-02 | P0 | Default 1280 x 960 pt clamped to the display's work area, resizable. The minimum follows from the size and the form of the chassis, `smallestWindow(form)`: 802 x 631 pt with the housing at 100 %. The body fills the window (V3: no rim, APP-13). The chassis keeps its size (CHASSIS-08); the CRT takes the rest. Text is inset 36 pt x `scale` from the glass | At the unclamped default and DPR 2 the grid is at least 80 x 24 (about 103 x 23 at DPR 1). After a resize `stty size` equals the app's grid | U E |
| APP-03 | P0 | The chassis drags the window; the CRT and the controls do not | E: computed `app-region` is `drag` on bare metal, `no-drag` on glass and controls. M: real drags; synthetic events cannot move a window | E M |
| APP-04 | P0 | A native menu holds every command, with the shortcuts listed below the table | Each item exists with its shortcut and triggers the same action as the control | E |
| APP-05 | P0 | One window; more sessions are channels in it (CHAN-01). A second launch focuses the first | A second start with the same user-data directory exits and the first gets `second-instance` (real focus: M); runs with different `RETRO_TERM_USER_DATA` do not block each other | E M |
| APP-06 | P0 | Closing the window ends the session (SIGHUP, and SIGKILL after 1 s for a shell that ignores it or is stopped) and quits the app | 2 s after close the shell and its foreground job are gone. A `nohup` job and a tmux server survive | E |
| APP-07 | P0 | GPU trouble is survivable | After `retroTermTest.loseGpuDevice()`, and after the GPU process is killed (pid from `app.getAppMetrics()`), the same content is drawn again within 3 s and the shell never notices. With no adapter (`RETRO_TERM_NO_GPU=1`), or after 3 failed rebuilds, a readable, opaque DOM message offers Retry and Quit; the session stays alive | E |
| APP-08 | P0 | `pnpm dist` builds an `.app` without a certificate (signed ad hoc) in `release/` that works from Finder | Started from Finder, a Homebrew binary on the user's login PATH runs | M |
| APP-09 | V3 | Native full screen (Ctrl+Cmd+F) and Zoom, both in the menu; a double click on the top strip does what the user chose for title bars in System Settings (zoom, unless they changed it) | The monitor fills the display and restores, and the grid follows | U M |
| APP-10 | P1 | Splits (tabs are channels, 4.16) | To be specified | - |
| APP-11 | V3 | Ask before closing while a foreground job runs, unless turned off | With `sleep 100` running, Cmd+W asks on the tube and closes only when it is pressed again within 4 s; closing the window or quitting asks with a system dialog that names the jobs. At a prompt nothing asks | U E |
| APP-13 | V3 | The window ends where the monitor ends: no transparent rim. Its edges and corners, as seen, resize it; the shadow is drawn by macOS from the shape of the body | Layout: `body` equals the window. All drag regions keep 4 pt away from the edges. M: the pointer changes on the visible edge | U E M |
| APP-12 | V2 | An error in the main process that nobody has caught stops nothing | It is written to `errors.log` in the user-data directory (the first 20 of a run); no dialog opens, and shells, window and shortcut go on | U |
| APP-14 | V4 | Compact monitor (Cmd+Shift+M, setting, menu item with a tick): the window is only the tube with its surround | Tube, text and grid stay in their place on the display, and the shell hears of no other size; the same again gives the window back its old bounds. The surround drags and resizes the window. The app starts in the form it was left in | U E |
| APP-15 | V4 | In native full screen (a space of macOS of its own) there is no housing either; the surround reaches the edges of the display. A window that merely fills the desktop is an ordinary window with its housing | A window with the bounds of the work area keeps its housing; only what macOS reports as full screen changes the form. Leaving it brings back the form from before, or the one chosen meanwhile | U E M |
| APP-16 | V5 | Look Up: a word under the pointer in the dictionary of macOS, a file that exists in Quick Look; by the context menu; the word also by force click or a tap with three fingers. Quick Look by force click is postponed: see section 10 | The menu names it only where there is a word or a file. Only on the user's own hand; only local files, relative ones from the folder of OSC 7; never a file on another host | U M |
| APP-17 | V5 | Channels come back after a restart (setting `restoreChannels`, on): their numbers, their shells, their folders, and which one was shown | Three channels in three folders, quit, start: the same three. A folder that is gone gives the home folder, a shell that is gone the next choice (SHELL-10). Also after a crash | U E |
| APP-18 | V5 | Only that is stored: no text, no title, no command, no environment. The file belongs to the user alone (0600), is written atomically, and a damaged one gives one ordinary channel | As stated. No program is started again: what comes back is a fresh shell | U E |
| APP-19 | P1 | Releases are built by GitHub Actions: a tag `v*` that fits `package.json` gives a draft with the app as a zip for Apple silicon, its checksum and the text of `docs/releases/`. A person publishes it | `pnpm check:app` unpacks the zip, finds a signature that fits, the version, the addon and the dictionary, and the app starts hidden, draws and has a shell that answers. It runs on every push |

The default shortcuts are listed in `src/shared/commands.ts` and can be changed (4.15). Clear keeps the prompt, all its lines, and the command being typed. V2 moved closing the window from Cmd+W to Cmd+Shift+W, because Cmd+W closes a channel; closing the last channel closes the window.

Builder note, measured on Electron 45.8.2: after a second GPU process crash `requestAdapter()` returns null unless main calls `app.disableDomainBlockingFor3DAPIs()`; after a third it also needs the switch `disable-gpu-process-crash-limit`.

### 4.2 TERM: terminal emulation

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TERM-01 | P0 | `@xterm/headless` parses and holds state; our code only reads snapshots | vim opens, edits and saves a file; less pages a file; tmux splits; htop, ssh and Claude Code draw correctly and take input. Tests skip a tool that is not installed | E M |
| TERM-02 | P0 | Attributes: bold, dim, italic, underline, strikethrough, inverse, hidden, and their combinations. Blink runs at 1 Hz, steady under reduced motion (builder's call) | Lab scene `attributes` shows each one distinctly in all four presets | U L |
| TERM-03 | P0 | Unicode 11 widths, combining marks, wide cells. V5: characters that belong together are one (TEXT-08) | `ł`, `é` as e + U+0301, `漢` and an emoji take 1, 1, 2 and 2 columns, and the cursor lands after them | U E |
| TERM-04 | P0 | 10,000 lines of scrollback, since V5 the default of a setting (TERM-16). Output does not move a scrolled-up view; typing returns to the bottom | After `seq 1 12000` line 2,500 is reachable and line 100 is gone; a scrolled view stays put while output arrives | U E |
| TERM-05 | P0 | Alternate screen | Leaving vim or less restores the previous screen and scrollback exactly | E |
| TERM-06 | P0 | Cursor: block, bar, underline, hidden, blinking as the app asks; hollow when the window is not focused | DECSCUSR 1-6 and DECTCEM each change the drawn cursor; blur turns it hollow | U L |
| TERM-07 | P0 | Synchronized output (mode 2026) | No frame shows a half-applied update between begin and end; an unfinished one is released after 1 s | U |
| TERM-08 | P0 | Replies to queries go back to the PTY | `printf '\e[6n'` and a primary DA request each receive a valid answer. OSC 10 and 11 colour queries (unanswered by `@xterm/headless`) report the preset's text and raster colours | U E |
| TERM-09 | P0 | OSC 0/2 set the window title as plain text | Control characters are stripped and length is capped at 256 | U E |
| TERM-11 | P0 | Resizing, also while output streams. Long lines rewrap, the alternate screen does not. PTY resizes are sent at most every 50 ms and the final size always (builder's call) | Resizing 20 times during `seq 1 200000`, down to the minimum size, leaves the last 1,000 lines complete and in order, with `stty size` equal to the grid | U E |
| TERM-10 | V3 | Find in scrollback, OSC 8 links, OSC 52 clipboard write, kitty keyboard protocol (inline images: 4.20) | See 4.25 (LINK), 4.26 (FIND) and 4.27 (KBD, CLIP) | - |
| TERM-12 | V5 | Programs find out about this without configuration: DECRQSS for SGR gives the attributes that are really set, and XTGETTCAP answers for `Smulx`, `Setulc`, `RGB`, `TN` and `Co` | `CSI 4:3 m` followed by DECRQSS says `4:3`. Neovim with its default settings draws curly lines under spelling mistakes and coloured ones under diagnostics (skip if it is not installed) | U E |
| TERM-13 | V5 | OSC 9;4 shows progress as a thin line of light at the top edge of the raster, drawn by the tube: states 0 none, 1 value, 2 error, 3 unknown, 4 paused | Values are clamped to 0 to 100; damaged sequences are ignored; it covers no text; error and pause differ from the rest without blinking; `off` and reduced motion show state 3 without movement | U E L |
| TERM-14 | V5 | It ends with state 0, with the command (133;D), a reset or the shell; without shell integration also 60 s after the last word of the program | A program that is killed leaves no line behind | U E |
| TERM-15 | V5 | Other channels: the lamp of a channel with progress glows steadily between open and shown; the Dock icon shows the progress of the channel shown while another app is in front (follows `callDock`) | Progress still raises no call (CALL-02). Dock: a double | U E M |
| TERM-16 | V5 | The length of the history can be set (setting `historyLines`: 1,000, 5,000, 10,000, 25,000, 50,000, 100,000; default 10,000), for all channels at once | More keeps what is there; less drops the oldest rows. The settings say what it may cost. FIND-04 and NFR-01 hold with 100,000 rows | U E |

Builder note: in `@xterm/headless` 6.0.0 the public `modes` object has no field for mouse encoding (1006) or cursor visibility (25). Track these with parser handlers.

### 4.3 TEXT: fonts and glyphs

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TEXT-01 | P0 | VT323, bundled, in the `FONT_SIZES` of the settings schema: 12.5 to 50 pt in steps of 6.25, default 25. The font has 12.5 pixels per em, so the drawn em is 12.5 x k device px with a whole k, ties up: k is 4 for 25 pt at DPR 2. A DPR change (other display) redraws at the same pt size. Cell width is 0.4 em and row pitch 1.06 em, both rounded to whole device px. See risk R1 | For every zoom step and DPR 1 and 2, cell sizes are integers and glyph quads start on whole device pixels | U L |
| TEXT-02 | P0 | Both font files are loaded: `latin` and `latin-ext`. The first holds only ó and Ó of the Polish letters | All 18 Polish letters are drawn from VT323, none from the fallback, also when decomposed (`o` + U+0301, common in macOS file names): compose to NFC before glyph lookup. Accents on capitals and ogonek tails are not clipped | U L |
| TEXT-03 | P0 | Box drawing (U+2500-257F), blocks (U+2580-259F) and Powerline (U+E0B0-E0B3) are drawn procedurally | A box and a full-block field show no gap or seam between cells at any zoom step | U L |
| TEXT-04 | P0 | A glyph VT323 lacks falls back to the system monospace font, scaled to the cell | `漢`, `✻`, `⠋` and an emoji render as themselves, not as empty boxes, inside their cells. Private-use icons come from an installed Nerd Font; without one the cell stays empty (builder's call). Colour emoji keep their colours only in COLOR; elsewhere their luminance drives the phosphor | L |
| TEXT-05 | P0 | Cmd+= / Cmd+- / Cmd+0 zoom through the sizes in TEXT-01. At DPR 1 a step that would look the same is skipped | Each step changes the grid and `stty size`; Cmd+0 returns to the default; the size survives a restart | U E |
| TEXT-06 | P0 | The glyph atlas grows or evicts safely | After 5,000 distinct glyphs have scrolled by, a full screen of mixed glyphs has none missing or wrong | U L |
| TEXT-07 | V3 | Ligatures, off by default: `->` `=>` `<-` `<=` `>=` `==` `===` `!=` `!==` `|>` `<|` `::` `&&` `||` `//` and the longer arrows are drawn as one sign on the pixel grid of VT323 | The grid, the buffer, a copy and the width of the text do not change; the cell under the cursor and selected cells show their own letters; strokes join without a gap at every zoom step | U L |
| TEXT-08 | V5 | Characters that belong together are one sign in one place (grapheme clusters, UAX #29): emoji joined by ZWJ, flags, skin tones, and U+FE0F, which makes an emoji two columns wide | Columns: family `👨‍👩‍👧` 2, flag `🇵🇱` 2 as one picture, `👍🏽` 2, `❤️` 2. `ł`, `é` as two code points, `漢` as before (TERM-03) | U E L |
| TEXT-09 | V5 | Mode 2027 is answered as always on, so that programs count as we do | `CSI ? 2027 $ p` gives `CSI ? 2027 ; 3 $ y` | U |
| TEXT-10 | V5 | Selecting, copying, finding, the mirror, the cursor and rewrapping treat a cluster as one character | It is copied whole, is never cut at the edge of the screen, and is found by the emoji itself | U E |
| TEXT-11 | V5 | Underlines: straight, double, curly, dotted, dashed (`SGR 4:0` to `4:5`, 21, 24), and overline (53, 55) | Lab scene `attributes` tells them apart at every zoom step, through the CRT at default knobs; at 12.5 px they may fall back to straight | U L |
| TEXT-12 | V5 | Underlines have a colour of their own (`SGR 58`, `59`), in all notations of 38 | COLOR shows it as given; a monochrome tube turns it into light of its phosphor (COLOR-02) that differs from the text; without one it follows the text | U L |

### 4.4 COLOR: phosphor presets

Starting values: amber is sampled from the finished picture, the rest are to be tuned in the lab. The tuned shader inputs live in `src/renderer/gpu/phosphor.ts`.

| Preset | Button | Text | Raster centre | Character |
|---|---|---|---|---|
| COLOR | 1 | `#E8DFCC` | `#1C1A16` | full ANSI colour on a neutral tube |
| ICE | 2 | `#CDE8FA` | `#12303F` | cold blue-white |
| GREEN | 3 | `#8DF7A0` | `#0B3A17` | classic green |
| AMBER | 4, default | `#F5C266` | `#5F2F0A` | the reference |
| P7 (V2) | 5 | `#C6F0D8` | `#1C2A12` | radar tube: a blue-white flash that leaves a long yellow-green trail |

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| COLOR-01 | P0 | Four presets (V2: five, COLOR-06); a change redraws the whole screen, old content included | Within 100 ms the new preset is everywhere on the CRT, afterglow included: no trail keeps the old hue | U E L |
| COLOR-02 | P0 | In AMBER, GREEN and ICE everything on the CRT is one phosphor: ANSI, 256-colour and truecolor map to intensity with a slight hue shift | Hue of every mapped colour stays within 20 degrees of the preset text hue (OKLCH) unless its chroma is below 0.02. This also covers cursor, selection, OSD and emoji | U |
| COLOR-03 | P0 | Mapped colours stay distinguishable | Any two of ANSI 1-7 differ by at least 0.03 in OKLab; each bright variant is at least as luminous as its normal one | U |
| COLOR-04 | P0 | Text is always readable | Before CRT effects at default knobs: ANSI 1-7, 9-15 and default text reach 4.5:1 on the raster centre; ANSI 0, 8 and dim text 3:1; any ANSI pair with text colour different from background 3:1 (adjust the text per background) | U |
| COLOR-05 | P0 | COLOR shows the ANSI palette, 256 colours and truecolor as given; only the 16 ANSI colours are subject to COLOR-04 | A truecolor cell equals its requested sRGB value before CRT effects | U L |
| COLOR-06 | V2 | P7 behaves like the two-layer tube of old radar screens and counts as a monochrome preset for COLOR-02 to COLOR-04 | A new glyph peaks bluer than steady text. After text is erased the blue share of the trail falls first: 150 ms later the trail is yellow-green (OKLCH hue 100-150). It is below 5 % of text light after 1.5 s, and scrolling text stays readable | U L |
| COLOR-07 | V5 | OSC 4 answers and sets the 256 colours, OSC 104 sets them back; per channel, until reset or closed, never stored | A query gives what the tube shows, ended the way the question was. A monochrome tube shows a set colour as light (COLOR-02); 0 to 15 keep their contrast (COLOR-04) | U E |
| COLOR-08 | V5 | A change of colours that lights or darkens much of the screen counts as a flash (NFR-08) | A program that turns the palette over 50 times a second changes the picture at most 3 times; the last state is always shown | U |

### 4.5 CRT: the screen

Pass order: text, phosphor persistence, bloom, composite. The knobs that drive an effect are named in brackets.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CRT-01 | P0 | Mild barrel curvature from one function with matching TypeScript and WGSL versions | Displacement at the corners is 1-3 % of the screen width; the two versions agree within 0.0001 on a 33 x 33 grid (compute read-back); a corner cell is drawn where the mouse mapping expects it | U E L |
| CRT-02 | P0 | Scanlines: 4 pt period (reference: 8 px, text 1.7 times as large), half dark, dark lines at about 60 % luminance, on text and raster | Measured dark/bright ratio is 0.5-0.7 in `full`; no moire: at every lab size any 32 pt band of empty raster averages within 3 % of the smooth vignette | E L |
| CRT-03 | P0 | Glowing raster with vignette | Averaged over whole scanline periods, edge-to-centre luminance is 0.15-0.35 (8 pt inside the glass, mid-side) and corner-to-centre 0.10-0.25 (16 pt in from both sides) | L |
| CRT-04 | P0 | Bloom around text [GLOW] | 6 pt from a lone stroke, added light is under 2 % of the stroke at 0 and over 10 % at 100, where the gap in `ll` stays below 70 % of it (builder's call) | L |
| CRT-05 | P0 | Phosphor persistence: a new character flashes brighter and settles; an erased one leaves a decaying trail. Nothing flashes when over a quarter of the cells change in one frame, or scrolling would strobe; more than 3 % flash at most once a second and a single cell every 0.35 s (NFR-08, builder's call) | New glyph above steady level for 80-200 ms; trail below 5 % within 600 ms; behaves the same at 60 and 120 Hz | U E L |
| CRT-06 | P0 | Signal noise, jitter and distortion [INTERFERENCE] | At 0, with reduced motion on (which stops CRT-07), two frames of static content are identical. Glyphs shift by at most 1 pt at 25 and a quarter cell at 100; noise stays under 10 % and 35 % of text luminance (builder's call) | U L |
| CRT-07 | P0 | Slight flicker and a slow rolling band | Flicker changes full-screen luminance by at most 3 %; the band adds at most 5 % and takes at least 6 s per pass | U L |
| CRT-08 | P0 | Glass: soft reflection, inner edge shadow, rounded corners; light spill onto the bezel | Bezel pixels next to the glass get brighter when the screen fills with text | L |
| CRT-09 | P0 | Overall brightness [BRIGHTNESS] | Luminance rises monotonically from 0 to 100; at 0 text is dim but readable (3:1) | U L |
| CRT-10 | P0 | HDR where the display has it: `rgba16float`, premultiplied alpha, extended tone mapping | On an XDR display highlights exceed SDR white; on SDR they clamp with no hue change | L M |

### 4.6 CHASSIS: the monitor body

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CHASSIS-01 | P0 | `computeLayout(size, form)` is pure and the only source of geometry for shaders, DOM controls and mouse mapping | For all sizes from the smallest window to 3840 x 2160, all sizes of the chassis and all three forms no two parts overlap (glass in recess excepted) and all stay inside the chassis | U |
| CHASSIS-02 | P0 | Procedural metal as in 3.2: warm to cold gradient, streaks, blotches, scratches, chips, chamfer | Area medians of scene `chassis` are within 24 per RGB channel of 3.2; the same seed gives the same image | L |
| CHASSIS-03 | P0 | Recess with raised lip, dark slope and cast shadow | Visible in scene `chassis`, dark levels as in 3.2 | L |
| CHASSIS-04 | P0 | Name plate reads RETRO-TERM | Legible at the default size; no other name appears anywhere | L |
| CHASSIS-05 | P0 | Vents, four screws with differing slot angles, speaker grille | Present, positioned as in 3.1 | L |
| CHASSIS-06 | P0 | The body is rendered once to a texture | It is redrawn only on a change of size, form or DPR; moving parts and lamps are drawn over it | U |

### 4.7 CTRL: knobs, buttons, lamps, grille

Controls are invisible DOM elements placed over the drawn ones. Knob values are shown and exposed as integers 0-100 and stored as 0-1. Defaults: BRIGHTNESS 65, GLOW 50, INTERFERENCE 25.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CTRL-01 | P0 | Knobs: vertical drag (200 pt = full range, up increases), wheel, arrow keys (5, with Shift 1), Home/End; double-click resets | Each way changes the value, the drawn pointer (270 degree sweep), the effect and the stored setting; values clamp at both ends | U E |
| CTRL-02 | P0 | Buttons select COLOR, ICE, GREEN, AMBER, left to right; the active one is lit. V3: replaced by the phosphor switch, CTRL-08 | See CTRL-08 | E L |
| CTRL-03 | P0 | Power LED: warm white while the session lives | Lit after power-on, off after the shell exits | E |
| CTRL-04 | P0 | Activity LED: cyan, follows PTY traffic | Lights within 100 ms of output, dark 500 ms after it stops, at most 3 full on-off changes a second | U E |
| CTRL-05 | P0 | Fault LED: red when the last command exited non-zero | `false` lights it, `true` clears it; an empty Enter or Ctrl+C at an empty prompt changes nothing | U E |
| CTRL-06 | P0 | Clicking the speaker grille toggles sound | Setting and pressed state flip; OSD shows SOUND ON or SOUND OFF | E |
| CTRL-07 | P0 | Using a control with the mouse does not take the keyboard from the shell | Text typed right after a knob drag or button click reaches the shell | E |
| CTRL-08 | V3 | The phosphor switch works like the channel switch (CHAN-08): a rotary knob with five positions, COLOR, ICE, GREEN, AMBER, P7, and a lamp in the colour of each phosphor. Drag, wheel and arrow keys step, a click on the knob goes to the next, a click on a lamp to that phosphor | The slider Phosphor has value and text; every way works; the lamp of the chosen phosphor is bright, the others glimmer; NFR-08 holds however fast it is turned | U E L |
| CTRL-09 | V3 | Five programmable keys. Each does nothing, a command, or types a text with or without Return. They are set in the settings (PANEL-15), and can be pressed with Ctrl+Option+1 to 5 | Every kind works from mouse and keyboard; text goes to the shell of the channel shown, also when the settings are open they close first; a key lights while pressed and while its command is a switch that is on | U E |
| CTRL-10 | V3 | The legend above a key says in at most six letters what it does | It changes with the setting at once; an empty key has none; nothing is cut in the middle of a letter | U L |
| CTRL-11 | V4 | Where there is no housing the controls lie in a drawer below the lower edge. In full screen it comes out when the pointer goes to the lower surround, and leaves 0.5 s after the pointer has left. Focus Controls (Cmd+Shift+K) brings it out too, in the compact monitor as well, where the mouse does not | Knob, switch, loudspeaker, key and name plate work in it. It stays while a control is held or has the keyboard. Typing puts it away at once, and it comes back only after the pointer has left. A selection dragged down does not open it. Without effects or motion it does not slide | U E L |
| CHASSIS-07 | V3 | Phosphor switch, channel switch and keys are justified to the right, next to the grille, at every window size | For all sizes of CHASSIS-01 their distance to the grille, in units of the scale, is the same; knobs and lamps keep theirs to the left edge | U E L |
| CHASSIS-08 | V4 | What lies around the tube does not change its size with the window: margins, surround, knobs, keys, lamps, lettering. A part for which there is no room is left out whole, in this order: loudspeaker, lamps, keys; the vents on their own. Knobs and switches always stay | At two window sizes every control has the same width and height, and the glass the same distance to each edge of the window; the glass takes all of the difference | U E L |
| CHASSIS-09 | V4 | The size of the chassis is a setting: 60, 75, 85, 100 (default), 115, 130 or 150 % | Parts at 150 % are twice as large as at 75 %; `stty size` follows the grid; a window that is too small for the new size grows | U E L |

### 4.8 INPUT: keyboard, mouse, clipboard

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| INPUT-01 | P0 | xterm-compatible keys: arrows (normal and application mode), Home/End, PageUp/Down, Delete, F1-F12, Shift+Tab, Esc, Ctrl+letter, Ctrl+Space and Ctrl+[ \\ ] ^ _, modified arrows; Backspace sends 0x7F. Cmd+Left / Right / Backspace move to the line's start, its end, and delete to its start, as in every macOS text field: they send ^A / ^E / ^U. No other Cmd combination reaches the shell | A table-driven test covers every key and modifier listed | U |
| INPUT-02 | P0 | Option is not Meta: Option+letter types what the layout gives, unless the user chooses otherwise (V5, INPUT-21) | With the Polish layout ą ć ę ł ń ó ś ź ż and their capitals reach the shell as UTF-8, with no ESC before them. E: CDP `Input.dispatchKeyEvent` with Alt, key and text `ą`; M: a real layout | U E M |
| INPUT-03 | P0 | Dead keys and IME go through a hidden textarea; text in composition is shown at the cursor | Option+e, then e, sends one `é`; a Japanese IME commits once, with no doubled characters; Enter, Backspace and arrows during composition do not reach the shell. E: CDP `Input.imeSetComposition`; M: real input | E M |
| INPUT-04 | P0 | Option+Left/Right send ESC b / ESC f, Option+Backspace sends ESC 0x7F, Option+Enter sends ESC CR | Word movement works in stock zsh; Option+Enter adds a line in Claude Code | U M |
| INPUT-05 | P0 | Selection: drag, double-click word (ends at blanks and `()[]{}'",;`), triple-click line; dragging past the edge scrolls. It stays on its text while output scrolls and is cleared when that text changes, the grid is resized (builder's call) or the user types (V5, SEL-07) | Selected text equals the text in the buffer; wrapped lines join; trailing blanks are dropped | U E |
| INPUT-06 | P0 | Cmd+C copies the selection; with none it does nothing | Clipboard is exact; Ctrl+C still sends 0x03 | E |
| INPUT-07 | P0 | Cmd+V pastes, bracketed when the app asked for it; line ends become CR; control characters except Tab and line ends are dropped. Without bracketed paste (`cat`, bash 3.2) lines run as they arrive (builder's call), since V5 after a question (INPUT-14) | A paste of two lines at a zsh prompt runs nothing until Enter; an embedded `ESC [201~` cannot end the paste; 200 KB pasted into `cat > file` arrives whole | U E |
| INPUT-08 | P0 | Wheel: scrollback, or mouse reports in mouse mode, or arrow keys in the alternate screen. Trackpad deltas add up to one line per cell height | Checked at the prompt, in `vim` with `mouse=a`, and in `less` | U E |
| INPUT-09 | P0 | Mouse reporting: X10, normal, button and any-motion tracking, with SGR encoding, or the legacy one up to column 223 when 1006 is off. Shift+drag selects instead | A click in vim with `mouse=a` moves the cursor to the clicked cell | U E |
| INPUT-10 | P0 | Mouse positions pass through the same curvature function as the shader; outside the grid they clamp to the nearest cell | At full curvature a click on the drawn centre of all four corner cells and the middle cell hits that cell | U E |
| INPUT-11 | P0 | Focus reports (mode 1004) when asked | Blur and focus send `CSI O` and `CSI I` only while enabled | U |
| INPUT-13 | P0 | A held key repeats: the macOS accent popup is off for this app (`ApplePressAndHoldEnabled` = false) | Holding `l` in vim keeps moving the cursor | M |
| INPUT-12 | V3 | Files dropped on the glass insert their quoted paths, with a blank behind each. Context menu: Copy, Paste, Select All, Find, Clear, and for a link Open Link and Copy Link. A program that asked for the mouse gets the right button itself, unless Shift is held | A path with blanks, quotes and `$` arrives so that the shell reads it as one word; nothing runs; a name with control characters is refused | U E |
| INPUT-14 | V5 | A paste that would run at once asks first, on the tube, unless turned off (setting `confirmPaste`, on): the program shown has not asked for bracketed paste, is not on the alternate screen, and the text holds a line end. The same paste again within 4 s goes in, as with Cmd+W (APP-11) | In `cat`, two lines, Cmd+V: nothing arrives and the OSD says `2 LINES RUN AT ONCE. PASTE AGAIN?`; the second Cmd+V pastes. At a zsh prompt, in vim and with a single line nothing asks | U E |
| INPUT-15 | V5 | The question belongs to its text and its channel | Another clipboard, another channel or 4 s later it is asked anew; the menu and the context menu ask as well; the text that goes in is the one that was asked about | U E |
| INPUT-16 | V5 | A click into the command being typed moves the shell's cursor there. Only at a prompt with shell integration, on the main screen, without a drag, a modifier or a mouse mode | Click into the third word of a command, also in a wrapped row and before `ł` and an emoji: a letter typed lands there. A click on output does what it does today | U E |
| INPUT-17 | V5 | It never changes the command: a click behind its end goes to its end, and suggestions of the shell (zsh-autosuggestions, fish) are not accepted by it | With a suggestion shown, a click into it leaves the command line as it was | E |
| INPUT-18 | V5 | A shell that wants the clicks gets them (`click_events=1` and `2` in OSC 133;A), in SGR notation | With `=2` rows count from the first row of the prompt | U E |
| INPUT-19 | V5 | Cmd+triple click selects the whole output of the command under the pointer; on a link Cmd+click stays what it is (LINK-02). Command `select-output` (Cmd+Shift+O) does it for the last command, or in copy mode for the one under its cursor | From the row after the command to the row before the next prompt; also with output that is still running; without marks nothing happens | U E |
| INPUT-20 | V5 | Copy on select (setting `copyOnSelect`, off): letting go of a selection made with the mouse copies it, and says so | A click alone copies nothing; matches and copy mode do not copy by themselves | U E |
| INPUT-21 | V5 | Option as Alt (setting `optionAsAlt`: off, left, right, both; off). An Option key that is Alt sends ESC and the letter; the other one goes on typing what the layout gives | With `left`: left Option+B sends `ESC b`, right Option+A types `ą`; dead keys of the Alt side do not begin a composition; with the kitty protocol the modifier is reported. With `off` every byte is as today (INPUT-02, KBD-02) | U E M |
| INPUT-22 | V5 | OSC 22 sets the shape of the pointer: set, push, pop and query, a stack of 16 for each screen buffer, the names of the specification | Our own shapes win: the hand over a link, everything beside the glass, a drag. Reset, and with shell integration the end of the command, bring the usual one back | U E |

### 4.9 FX: behaviour and effect levels

| Effect level | Curvature, scanlines, glow, persistence | Noise and interference | Flicker, rolling, glitch | Warm-up, collapse |
|---|---|---|---|---|
| `full` (default) | full | knob | yes | yes |
| `subtle` | half strength | 30 % of knob | no | yes |
| `off` | none: crisp text on a flat raster | none | no | no |

Chassis, lamps and OSD are the same at every level. In `off`, GLOW and INTERFERENCE are stored but draw nothing.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| FX-01 | P0 | Power-on: warm-up, then a short fictional boot log, about 2 s in all; any key skips; can be turned off | The prompt is visible within 2.5 s; a key ends the sequence within 100 ms and still reaches the shell; no real film, game or company name in the text | U E |
| FX-02 | P0 | The shell starts in parallel with the boot sequence | Output produced during it is complete and in order afterwards; the boot log never enters scrollback or the mirror | E |
| FX-03 | P0 | A failed command causes a signal glitch of at most 400 ms. Exit codes 130 and 146 (Ctrl+C, Ctrl+Z; macOS SIGTSTP is 18) light the LED without a glitch | `false` triggers one glitch, `true`, Ctrl+C and Ctrl+Z none | U E |
| FX-04 | P0 | The bell flashes the screen at every effect level and under reduced motion, because sound is off by default | `printf '\a'` gives one flash of at most 200 ms; 50 bells in a second stay within NFR-08 | U E |
| FX-05 | P0 | When the shell exits, the picture collapses to a line and a dot (at most 700 ms), then the window closes. Output still in flight is shown first | `echo bye; exit` shows `bye` and closes the window within 1.5 s | E |
| FX-06 | P0 | OSD: a control change is shown by the CRT in block characters with name, bar and value, in the upper right corner, or in the lower one while the cursor is under it | Appears within 50 ms, stays about 1.5 s after the last change, then fades; covers at most 3 rows; never enters the buffer or a copy | U E L |
| FX-07 | P0 | Effect level off / subtle / full, by Cmd+Shift+E and menu | The key cycles all three, the OSD names the level, and the table above holds. In `off` two frames of static content are identical | U E L |
| FX-08 | P0 | `prefers-reduced-motion` forces no flicker, no glitch, no rolling; warm-up and collapse become a 150 ms fade; the cursor does not blink | With emulated reduced motion these amplitudes are 0 whatever the settings say; a live change applies without restart | U E |
| FX-09 | P0 | Effects never delay input or PTY data | Bytes typed during boot, glitch, OSD and bell reach the PTY as fast as without them (NFR-01) | U E |

### 4.10 SOUND

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SOUND-01 | P0 | Off by default. While it is off no AudioContext exists | On first start none has been created (`retroTermTest.stats().audioContexts` is 0) | U E |
| SOUND-02 | P0 | All sound is synthesised with WebAudio: hum, key clicks, bell, relay on button and power. No audio files | Each event starts its voice once; key clicks never overlap by more than 8 voices | U M |
| SOUND-03 | P0 | Turning sound off is immediate | Silent within 100 ms with no audible pop | U M |

### 4.11 SHELL: PTY and shell integration

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SHELL-01 | P0 | The user's own shell (V3: the one chosen in the settings, SHELL-10; else `$SHELL`, else the account's shell, else `/bin/zsh`) in a real PTY, with a login environment, in the home directory | `tty` prints a device; PATH equals that of a login shell; `RETRO_TERM_SHELL` overrides; a missing path falls through to the next choice. Shells without integration start plain, with no fault LED | U E |
| SHELL-02 | P0 | Environment: `TERM=xterm-256color`, `COLORTERM=truecolor`, `TERM_PROGRAM=retro-term`, a UTF-8 `LANG` if none is set. V3: `RETRO_TERM_SOCKET` and `RETRO_TERM_TOKEN` of the channel (API-02) | Values as listed; no other `RETRO_TERM_*`, Electron or `npm_*` variable reaches the shell, nor `TMUX` / `TMUX_PANE` (tmux would refuse to nest) | U E |
| SHELL-03 | P0 | zsh integration through a ZDOTDIR shim, after which the user's own `.zshenv`, `.zprofile`, `.zshrc` and `.zlogin` have all run in that order and ZDOTDIR is restored | With a fixture home, aliases, prompt, history file and `$ZDOTDIR` equal those of plain zsh; the same for a home whose `.zshenv` moves ZDOTDIR | E |
| SHELL-04 | P0 | bash integration through `--init-file`, which reproduces the login file order. `logout` and `.bash_logout` work as in a login shell | Same check for bash, including the system bash 3.2; `$_`, `PIPESTATUS`, `set -e` and an exported `PROMPT_COMMAND` behave as in plain bash | U E |
| SHELL-05 | P0 | OSC 133 marks carry each command's exit code to the app | `false`, `true` and `(exit 3)` report 1, 0 and 3; only a command that ran (mark C seen) reports one; existing `precmd`, `PROMPT_COMMAND` and DEBUG traps still run | U E |
| SHELL-06 | P0 | Integration can never cost the user a shell | If the shim is unreadable or fails, a plain login shell starts. If no shell starts, or it exits non-zero within 2 s of its start, the CRT shows its output and the reason and waits for a key instead of closing (builder's call) | U E: `RETRO_TERM_SHELL` pointing at a script that prints and exits 1 |
| SHELL-07 | P0 | Output is batched, with backpressure | A 50 MB `cat` completes within 15 s with no gap between frames over 100 ms, unprocessed data stays under 2 MB, and Ctrl+C stops `yes` within 300 ms. Parsing does not depend on drawing: a build in a minimised window runs on | U E |
| SHELL-08 | P0 | UTF-8 split across chunks is reassembled | A multi-byte character cut at every possible point arrives intact; invalid bytes (`cat` of a binary) become U+FFFD | U |
| SHELL-09 | V3 | Working directory from OSC 7, sent by our integration where the shell does not do it. A new channel starts in that of the channel shown. Cmd+Up and Cmd+Down jump between prompts | `cd /tmp`, Cmd+T, `pwd` prints it; a directory that is gone or on another host gives the home directory. A jump puts the prompt on the top row; behind the last one the view is at the bottom | U E |
| SHELL-10 | V3 | The shell can be chosen in the settings: that of the system, or any that is installed (`/etc/shells` and the usual places of Homebrew, MacPorts, Nix and Cargo). It counts for channels opened from then on | The list shows each shell once, by name and path; a chosen shell that is gone later falls back to the next choice and the settings say so | U E |
| SHELL-11 | V3 | bash is as good as zsh: everything of SHELL-03 to SHELL-05, OSC 7, `imgcat` and `retro`, for the bash of macOS (3.2) and a current one | The same tests run for zsh and both versions of bash | U E |
| SHELL-12 | V3 | fish and nushell have marks, exit codes and the working directory; every other shell (sh, dash, ksh, tcsh, ...) starts plain and works | fish through a file of ours that leaves the user's configuration alone, nushell by what it sends itself. Tests skip a shell that is not installed; sh, dash, ksh and tcsh run a command and exit | U E |
| SHELL-13 | V5 | elvish has marks, exit codes and the working directory, through a file of ours that leaves the user's configuration alone | Like SHELL-12; the test skips when elvish is not installed | U E |

Builder notes. macOS `/etc/zshrc` sets `HISTFILE=${ZDOTDIR:-$HOME}/.zsh_history`, so a naive shim moves the user's history into the shim folder: SHELL-03 checks this. A shim with only `.zshenv` avoids this (tested): it restores ZDOTDIR, sources the user's `.zshenv` and adds the hooks; zsh reads all other files itself. bash ignores `--init-file` in a login shell, so the init file must itself source `/etc/profile` and the first of `.bash_profile`, `.bash_login`, `.profile`. bash before 4.4 has no PS0, and a DEBUG trap would spoil `$_` and `PIPESTATUS` for the user, so there mark C is sent together with D: the fault LED goes out when the next command ends, not when it starts.

zsh wraps a typed line with a sequence (return, erase line) by which xterm forgets that the two rows belong together. The app replaces it, so that such commands are copied and rewrapped whole.

### 4.12 SET: settings

Stored: everything in `Settings` (`src/shared/settings.ts`), and the window bounds (kept by main, outside the shared schema).

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SET-01 | P0 | Settings persist as JSON in Electron `userData` (`RETRO_TERM_USER_DATA` overrides) | Change every setting, restart: all are restored | E |
| SET-02 | P0 | One schema in `src/shared` with defaults and ranges validates every read and every IPC change | Out-of-range numbers clamp, unknown keys are ignored, wrong types take the default | U |
| SET-03 | P0 | A damaged file never blocks start | Invalid JSON gives defaults and the old file is kept as a backup; writes are atomic, debounced during a knob drag and flushed on quit | U E |
| SET-04 | P0 | A window saved on a missing display opens on a visible one | Bounds outside all displays are moved into the primary work area | U |

### 4.13 A11Y: accessibility

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| A11Y-01 | P0 | A text mirror of the screen, `role=log`, `data-testid=terminal-mirror` | Its text equals the visible rows within 100 ms of a change; heavy output does not slow rendering | U E |
| A11Y-02 | P0 | Controls are real widgets with names: sliders Brightness, Glow, Interference, Phosphor (V3; Color, Ice, Green, Amber, P7) and Channel; five buttons named after what the keys do (V3); switch Sound | Found by role and name; value, text and pressed state are correct | E |
| A11Y-03 | P0 | Controls work without a mouse. Cmd+Shift+K moves focus to them, Tab cycles, Esc returns to the terminal; Tab in the terminal belongs to the shell | A keyboard-only test changes every control; at every stop the focus shows as a ring with a contrast of 3:1 (builder's call) | E |
| A11Y-04 | P0 | LED state is available as text | Each LED is a `role=img` named `Power lamp: on`, `Activity lamp: off`, `Fault lamp: on` and so on (builder's call), not colour alone | E |
| A11Y-05 | V3 | A screen reader hears new output well: finished lines, in order, at most one message each 250 ms, and a summary when there is more than it could read; not the line being typed twice, nor a full-screen program | A live region (`data-testid=announcer`, `aria-live=polite`) says it; the mirror itself is not live. M: with VoiceOver | U E M |

### 4.14 PANEL: the settings screen

The monitor's own service mode, on the tube. Its look, its pages, every state and every word are specified in [`design/settings-screen.md`](design/settings-screen.md).

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| PANEL-01 | V2 | Cmd+, , the menu item Settings… and a click on the name plate open the settings on the CRT, through every CRT effect; the same again, or Esc on the top level, closes them | All three ways work in both directions; the picture before and after is the terminal, unchanged | U E L |
| PANEL-02 | V2 | It holds every setting there is and every command's shortcut | A test walks over the keys of `Settings` and `COMMAND_IDS` and finds a row for each | U |
| PANEL-03 | V2 | A change applies and is stored at once. There is no OK or Cancel | Each row changes its setting, the picture and the stored file; no OSD shows for a change made here | U E |
| PANEL-04 | V2 | Fully usable by keyboard | A keyboard-only test reaches and changes a row on every page, records a shortcut and closes | U E |
| PANEL-05 | V2 | Fully usable by mouse: hover, click, drag, wheel | Positions go through the curvature, so a click on the drawn end of a slider sets that value, at the edge of the glass too | U E |
| PANEL-06 | V2 | The shells run on behind it. No key, paste or mouse report reaches them while it is open | Output that arrives meanwhile is complete afterwards; typed text is not in the shell. When the shown shell ends, the panel closes first | U E |
| PANEL-07 | V2 | It has its own text size, which does not depend on the zoom and is never smaller than 18.75 px. At least 58 x 12 cells fit (78 x 17 on a Retina display) | In the smallest window and at zoom 200 % every row of every page can be reached, and it, its help line and its keys can be read in full; the terminal's grid and `stty size` do not change | U E L |
| PANEL-08 | V2 | A row says when its value differs from the default, and can be set back alone; all can be set back together after a confirmation that is hard to give by accident | `R` resets a row. The full reset names what it changes and asks; a held key or a double click does not confirm it; it resets shortcuts too | U E |
| PANEL-09 | V2 | The knobs, buttons, switch and shortcuts of the monitor keep working, and rows follow them | Turning BRT moves the row; Cmd+1 to Cmd+5 change the preset shown | U E |
| PANEL-10 | V2 | Opening draws the screen in about 0.25 s, closing shows the terminal in the next frame, and neither delays input | A key pressed 10 ms after Cmd+, already acts on the panel. With `off` or reduced motion the change is immediate | U E |
| PANEL-11 | V2 | VoiceOver and tests see real widgets: a dialog Settings with tabs, sliders, switches, radio groups and buttons, focused as on the screen | Roles, names, values and focus agree with the picture on every page | U E |
| PANEL-12 | V2 | SERVICE shows facts, not fiction: versions, GPU, shell, uptime, open channels | Values equal what the system reports | U E |
| PANEL-13 | V2 | Undo and redo for every change since the screen was opened, 100 steps, a restore included | U after a restore brings every value and shortcut back | U E |
| PANEL-14 | V2 | Find: a line that lists matching settings and commands from all pages as live rows, everything changed when empty, and the owner of a pressed shortcut | Typing `gl` shows GLOW, and Right changes it there | U E |

### 4.15 KEYS: shortcuts

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| KEYS-01 | V2 | All commands and their defaults stand in one table, `src/shared/commands.ts`, from which menu and settings are made | Defaults are valid and all different; the menu shows each command once with its shortcut | U E |
| KEYS-02 | V2 | One spelling: `Cmd+Ctrl+Alt+Shift+Key` | Any order in the settings file is read, anything else dropped | U |
| KEYS-03 | V2 | A recorded shortcut is the physical key | Cmd+Option+E is recorded although Option+e types ę | U E |
| KEYS-04 | V2 | A shortcut can never take a key from the shell or from macOS: it holds Cmd, or Ctrl and Option, or is Ctrl+Tab or F13 to F20. V5: the only key ever taken is one `y`, with a selection made by the mouse (SEL-06); copy mode and the palette have the keyboard as the find line has it | `Ctrl+C`, `Alt+A`, `F5`, `Cmd+Q` and `Cmd+Left` are refused, with the reason on screen | U E |
| KEYS-05 | V2 | Only differences from the defaults are stored | A default that changes in a later version reaches everyone who did not touch it | U |
| KEYS-06 | V2 | Two commands never share a shortcut. Recording one that is in use says whose it is, and takes it over only when confirmed | The former owner shows none afterwards; menu and behaviour agree | U E |
| KEYS-07 | V2 | A damaged list never breaks the app | Unknown commands and invalid entries are ignored one by one | U |
| KEYS-08 | V2 | A change works at once, without restart | The new shortcut triggers the command and the old one does nothing, in the menu too | U E |
| KEYS-09 | V2 | While one is being recorded no shortcut acts, the global one included | Pressing Cmd+W while recording closes nothing | U E |
| KEYS-10 | V5 | New commands: `copy-mode` Cmd+Shift+C, `select-output` Cmd+Shift+O, `palette` Cmd+Shift+P, `channel-undo-close` Cmd+Shift+T, `secure-input` none | A user who has given one of these to another command keeps it (KEYS-05, KEYS-06) | U |

### 4.16 CHAN: channels

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CHAN-01 | V2 | Up to 8 channels, each with its own shell, scrollback, title, selection and pictures | Two channels run different programs; neither sees the other's keys | U E |
| CHAN-02 | V2 | New Channel (Cmd+T) takes the lowest free number and shows it. Choosing a free number opens a shell there. With 8 open the OSD says ALL CHANNELS IN USE | As stated; numbers never change while a channel is open | U E |
| CHAN-03 | V2 | Switching: Cmd+Option+1 to 8, Cmd+Shift+] and [ through the open ones, the switch on the chassis, Cmd+J to one that calls | The mirror, the title, the cursor, the fault lamp and the mouse modes are those of the channel shown | U E |
| CHAN-04 | V2 | Switching looks like a receiver losing sync: 0.2 s of roll and noise, a relay click, OSD CHANNEL 2 | Keys typed right after the shortcut reach the new channel. Nothing moves with `off` or reduced motion; NFR-08 holds when switching ten times a second | U E |
| CHAN-05 | V2 | Close Channel (Cmd+W), and a shell that ends, leave the others alone and show the nearest open neighbour. The last one goes as before: collapse, then the window closes | The closed channel's processes are gone within 2 s, since V5 after the 10 s in which it can come back (CHAN-09); others run on. Output still in flight of a shell that ends is not lost in a channel that is shown | U E |
| CHAN-06 | V2 | A channel in the background goes on parsing, answering queries and counting | 50 MB of output in the background neither slow down typing in the shown one (NFR-01) nor get lost | U E |
| CHAN-07 | V2 | A shell that cannot start, or fails at once, tells its reason in its own channel; a key closes that channel | Other channels are untouched | U E |
| CHAN-08 | V2 | The channel switch: a rotary knob pointing at the shown channel, 8 lamps around it: dark = free, dim = open, bright = shown, blinking slowly at under 1 Hz = calling (steady bright with reduced motion). Drag, wheel and arrow keys step through the open ones, a click on the knob goes to the next, a click on a lamp to that number | The slider Channel has value and text; every way works | U E L |
| CHAN-09 | V5 | Undo Close Channel (Cmd+Shift+T): a channel closed with Cmd+W lives on unseen for 10 s and can be brought back, the latest first, with its shell, its program, its scrollback and its number, or the lowest free one | `sleep 100` goes on; output that arrived meanwhile is there. The OSD tells of it when the channel closes. After 10 s its processes end as in CHAN-05 | U E |
| CHAN-10 | V5 | What waits to be ended is no burden: it raises no calls, is no channel for the API, does not count as open, and ends at once when the window closes or the app quits, without a question | With all 8 numbers taken again the OSD says ALL CHANNELS IN USE. A shell that ended by itself does not come back. Closing the last channel closes the window as before | U E |

### 4.17 CALL: something is ready

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CALL-01 | V2 | A channel calls when a command that ran longer than the chosen time ends (default 10 s) | `sleep` above and below the limit; a full-screen program (alternate screen) that the user closes does not call | U E |
| CALL-02 | V2 | Programs may call, unless turned off: OSC 9, OSC 777;notify and OSC 99; the bell, where the user cannot see it; and a title that goes from busy to idle, as Claude Code's does when it waits for an answer | Each one calls once. Progress reports (OSC 9;4) do not | U E |
| CALL-03 | V2 | A call lights the call lamp and the channel's lamp and, with sound on, sounds a chime of two notes | One chime however many calls arrive within 2 s | U E |
| CALL-04 | V2 | Seen is answered: the call ends when its channel is shown in the focused window and the user presses a key, moves the mouse, or 5 s pass | As stated | U E |
| CALL-05 | V2 | While another app is in front, the Dock icon bounces once and shows the number of calling channels, unless turned off. The number goes with the calls | Dock calls are recorded in a test double; M for the real Dock | U M |
| CALL-06 | V2 | Text from programs is never shown outside the terminal | A notification's text appears nowhere; it only calls (NFR-09) | U |
| CALL-07 | V4 | Where no lamp can be seen, the on-screen display names the channel that calls | Without housing, with the drawer in: `CHANNEL 2 CALLS`, or `CHANNELS 2 3 CALL`; never a word of the program | U E |

### 4.18 TUBE: the phosphor ages

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TUBE-01 | V2 | Burn-in: what stays in the same place for minutes leaves a faint ghost | After 5 minutes of a still picture a trace shows where it was, after 20 it is full: at most 6 % of text light at 100, never lighter than makes COLOR-04 fail. It fades within about 10 minutes of other content. 0 turns it off, as does `off` | U L |
| TUBE-02 | V2 | It costs nothing noticeable | One small pass about once a second; time without frames counts for the picture that stood there; no frames are drawn only for it more often than every 2 s | U L |
| TUBE-03 | V2 | Degauss (Cmd+Shift+D, menu, settings): coil thump, the lamps dip, the picture swirls and splits into colours for about 1.4 s, and the ghost is gone | `retroTermTest.stats().degausses` counts; the ghost is unmeasurable afterwards. Keys work throughout. Pressing it again within 3 s does nothing: the coil is hot, and the OSD says so | U E L |
| TUBE-04 | V2 | With `off` or reduced motion degaussing is a 150 ms dip without movement; NFR-08 holds always | Signal amplitudes as stated | U E |
| GLASS-01 | V2 | Dust, a few fingerprints and a fine smear on the glass, seen only in the reflected light, and never over the middle of the text so that it hurts reading | At 100 text contrast falls by less than 5 %; at 0 the picture equals that of the prototype | L |
| GLASS-02 | V2 | The reflection of the room shifts against the window as it is moved | Moving the window across the display moves the highlight by at most 6 % of the glass width; steady with reduced motion | U L |

### 4.19 LOAD: the monitor feels the machine

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| LOAD-01 | V2 | Main reports the load of all cores about every 2 s, in steps of 5 % | No message while the load stays in its step; none while the window is hidden | U E |
| LOAD-02 | V2 | Under load the supply sags: the picture gets up to 0.8 % narrower and 0.4 % lower, dims by at most 3 %, and follows with a lag of about 2 s | Mouse positions stay exact (INPUT-10) because both geometry functions take the sag. Nothing in `off`; half in `subtle`; no breathing with reduced motion | U E L |
| LOAD-03 | V2 | The hum gets up to 6 dB louder and rougher with it | The synthesiser's parameters follow | U M |
| LOAD-04 | V2 | It can be turned off | Load has no effect at all then | U E |

### 4.20 IMG: pictures

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| IMG-01 | V2 | Pictures sent with the iTerm2 protocol (OSC 1337 File, single and multipart), as sixel, or with the kitty protocol (direct data: PNG, RGB, RGBA; place, delete, query) appear in the text at their size | The published examples of each protocol show; programs that ask (DA1, `CSI 14 t`, `CSI 16 t`, `CSI 18 t`, kitty query) get true answers | U E L |
| IMG-02 | V2 | A picture belongs to its lines: it scrolls with them, comes back from the scrollback, goes when they are erased or overwritten, and never shows on the other screen buffer | As stated, also after a resize | U E |
| IMG-03 | V2 | On a monochrome tube a picture is its luminance on the phosphor, with contrast fitted to the raster; in COLOR it keeps its colours | COLOR-02 holds for pictures | U L |
| IMG-04 | V2 | It arrives like a transmission: line by line from the top in 1.2 to 2.5 s depending on its height, the line being written glows. Optional; at once with `off` or reduced motion | Text and input around it are not delayed; scrolling away and back does not start it again | U E L |
| IMG-05 | V2 | Hostile data does no harm | At most 4096 x 4096 px and 32 MB encoded each; 256 MB decoded per app, the oldest go first; a broken or endless sequence is dropped without eating the text behind it or showing the rest of its data; pictures get at most 20,000 rows a second; no file is ever written, and none was read until V5 (IMG-11) | U |
| IMG-06 | V2 | `imgcat file…` works in zsh and bash without installing anything, unless the user has a command of that name | A PNG, a JPEG and a GIF show; the user's own `imgcat` wins; a file the terminal would not show is refused with the reason | U E |
| IMG-07 | V5 | Kitty animations: frames (`a=f`), control (`a=a`: stop, wait, loop, loops, current frame, gaps), composition (`a=c`) with all keys of the specification | The answers and errors of the specification (ENOENT, EINVAL); gapless frames are never shown; default gap 40 ms | U E L |
| IMG-08 | V5 | They play within our limits: only in the channel shown, at most 30 pictures a second, and never more than 3 flashes a second together with everything else (NFR-08): a frame that would be one too many waits. Reduced motion shows the first frame. Slow scan (IMG-04) applies to the first frame only | A black and white animation at 25 Hz stays under the limit by the meter of the tests; an unseen one costs no frames (NFR-03) | U E |
| IMG-09 | V5 | Relative placements (`P`, `Q`, `H`, `V`) | They move and go with their parent; chains up to 8, then ETOODEEP; ECYCLE, ENOPARENT; the cursor does not move | U E |
| IMG-10 | V5 | Unicode placeholders (`U=1`, U+10EEEE with diacritics; image in the text colour, placement in the underline colour) | A picture shows inside tmux and scrolls with its text; rows and columns that are left out follow from the left neighbour | U E L |
| IMG-11 | V5 | Transfer by file (`t=f`) and temporary file (`t=t`), read by main | Regular files only, checked on the opened file, so that no device or pipe can hold us up; at most 32 MB; every failure gives the same answer. `t=t` is deleted afterwards, only in a temporary folder and only with `tty-graphics-protocol` in its path. Can be turned off (setting `pictureFiles`, on) | U E |
| IMG-12 | V5 | Transfer by shared memory (`t=s`), read by main once and then unlinked. Needs the native addon, which `pnpm dist` builds; without it a query is refused, and programs fall back to another way | A picture of `shm_open` shows, and its object is gone. As with IMG-11 every failure gives the same answer after the same time, and an object that is no picture for certain stays where it is | U E |
| IMG-13 | V5 | All delete commands of the specification, small and capital; all frames count towards the 256 MB of IMG-05 | A table of cases. The oldest pictures go first, whole, never single frames | U |

### 4.21 RADAR: nobody is here

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| RADAR-01 | V2 | After the chosen time without input and without output on the shown channel (default 5 minutes, or never) the tube turns into a radar whose echoes are the user's running processes. Also by Cmd+Shift+R and from the settings | It does not start while the settings are open, while a picture arrives, or in the alternate screen with output; a call is still signalled | U E |
| RADAR-02 | V2 | An echo stands for one process: bearing from its pid, so that it stays where it is; distance from its CPU use, busy ones near the centre; size from its memory. The eight busiest have a label with name, pid and CPU | A process started or ended appears or fades within two sweeps | U E L |
| RADAR-03 | V2 | Any key, a click, or moving the mouse by more than a few points brings the terminal back at once. The key that wakes it goes nowhere else | The first key does not reach the shell, the second does | U E |
| RADAR-04 | V2 | Watching costs little | Processes are listed only while the radar is shown, at most every 2 s; at most 30 fps; nothing while hidden | U E |
| RADAR-05 | V2 | With reduced motion the beam does not turn: echoes are redrawn every 2 s. In `off` it is flat and crisp | Two frames within the 2 s are equal | U L |
| RADAR-06 | V2 | It is also a table for a screen reader | An element with role `status` names the number of processes and the busiest one | E |

### 4.22 DROP: the monitor from anywhere

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| DROP-01 | V2 | The global shortcut (Ctrl+Option+T) lowers the monitor from the top of the display with the pointer, over any app and any space, and gives it the keyboard; pressed again it goes up and the app that was in front has the keyboard again. A monitor that is in front already, as an ordinary window, goes up out of sight with the first press and comes down with the next | Unit tests drive the state machine with a fake window; real behaviour M | U M |
| DROP-02 | V2 | It keeps its size where it fits; where it was before, as an ordinary window, is remembered | After it has gone up, a click in the Dock shows it in its old place | U M |
| DROP-03 | V2 | About 0.45 s down and 0.3 s up, so that the travel can be seen; at once with reduced motion or effects off | Positions over time as computed | U |
| DROP-04 | V2 | It leaves when another app is used, unless turned off | As stated; not while a system dialog of the app itself is open | U M |
| DROP-05 | V2 | A shortcut that another app holds is reported in the settings, not swallowed | State `taken` shows in the row; after a change it is tried again | U E |

### 4.23 ICON

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| ICON-01 | V2 | Own icon: the monitor, rendered by our own passes, on the macOS icon grid, legible at 16 px | `release/Retro-Term.app` and `pnpm dev` show it in the Dock | L M |

### 4.24 VEC: lines

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| VEC-01 | V2 | Lines, arcs and dots are drawn as light together with the text, so that glow, afterglow, curvature and scanlines apply to them | Scene `monitor?vectors=1`; crossing lines are not brighter where they cross | U L |

### 4.25 LINK: links

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| LINK-01 | V3 | OSC 8 links and plain addresses in the text (`http`, `https`, `ftp`, `file`, `mailto`), also across wrapped rows | Trailing punctuation and unpaired brackets do not belong to an address; an OSC 8 link keeps its target when it scrolls, rewraps or is rewritten | U E |
| LINK-02 | V3 | With Cmd held the link under the pointer is underlined over its whole length and the pointer is a hand; Cmd+click opens it, in every mouse mode. Without Cmd a click is what it was | The click reaches no program; a drag that starts on a link selects | U E |
| LINK-03 | V3 | While Cmd is held over an OSC 8 link, the OSD shows where it leads | The target, not the text; control characters are out | U E |
| LINK-04 | V3 | Main opens links, and only the schemes of LINK-01. A file that would run (an app, a script, anything with the execute bit) or lies on another host is not opened; the Finder shows it, or nothing happens | `javascript:`, `data:`, app schemes and unknown ones are refused; a table of cases | U E |
| LINK-05 | V3 | Hostile links do no harm | At most 4,096 targets of at most 2,048 characters per channel, the oldest go first; looking for addresses is done only for the row under the pointer | U |

### 4.26 FIND: find in the scrollback

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| FIND-01 | V3 | Cmd+F opens a line at the bottom of the tube; every match in the text and the scrollback is lit, the current one inverse, with its number and the count | Typing narrows it at once; matches across wrapped rows are found; the text under the line can be scrolled to | U E L |
| FIND-02 | V3 | From match to match by keys, also after the line is closed. Since V5 FIND-05, FIND-06 and FIND-08 say which: Return no longer moves on | The match is in view; the OSD is not needed | U E |
| FIND-03 | V3 | Esc closes it and the view is where it was (V5: after Return FIND-07 holds). No key reaches the shell while it is open | As stated; output goes on being parsed | U E |
| FIND-04 | V3 | Case counts only when the search has a capital. It costs no input latency with 10,000 lines | Searching runs in pieces of at most 8 ms | U |
| FIND-05 | V5 | In the find line Up and Cmd+G go to the next older match, Down and Cmd+Shift+G to the next newer one, around the ends | With 4 matches: Up gives 3 of 4, Down 4 of 4 again. The caret in the field stays where it was. Cmd+C copies the current match when nothing is selected in the field | U E |
| FIND-06 | V5 | Return accepts the match that is current, without moving on: the field gives the keyboard to copy mode, and the match is selected | After `cat ` and Return the count is still `4 of 4`; Cmd+C and `y` both put `cat ` on the clipboard | U E |
| FIND-07 | V5 | Esc ends the search at once, from the field and from copy mode: no match is lit and nothing is selected. Without Return the view goes back to where it was; after it, it stays at the match | After one Esc the picture is the terminal's own, Cmd+C copies nothing, and the next key reaches the shell | U E |
| FIND-08 | V5 | Cmd+G and Cmd+Shift+G without the line open copy mode at the next match of the last search | They never leave a selection behind that Esc does not clear | U E |
| FIND-09 | V5 | The line says what its keys do, as far as there is room. Where it is short, the hints are left out first, then the count, never the field | At 78 columns: `UP/DOWN MORE  RETURN SELECT  ESC CLOSE`. At 40 columns there are field and count without hints | U L |

### 4.27 KBD and CLIP: what programs may ask of the keyboard and the clipboard

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| KBD-01 | V3 | Kitty keyboard protocol: flags 1, 2, 4, 8 and 16; set, push, pop and query, with a stack of 16 for each screen buffer | The table of the specification for every key and modifier we have; full reset clears the flags, and so does the end of the command that asked for them, however it died; without flags every byte is as in INPUT-01 | U E |
| KBD-02 | V3 | With any flags Option goes on typing what the layout gives (INPUT-02), and shortcuts of the app stay with the app | ą arrives as text, or as its code with flag 8 | U E |
| CLIP-01 | V3 | OSC 52 writes the clipboard: from the channel shown, while the window has the focus, at most 1 MB, unless turned off. The OSD says COPIED | A query gets no answer, ever; a channel in the background changes nothing | U E |

### 4.28 API: the interface for programs

Every call, field and limit is documented in [`api.md`](api.md); the schema is `src/shared/api/`.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| API-01 | V3 | JSON-RPC 2.0, a message per line, over a Unix socket that only the user can reach | The folder has mode 0700 and is gone after quitting; a second instance has its own | U E |
| API-02 | V3 | Each shell has the address and a token of its own in its environment. A client belongs to the channel of its token | No token, no call; the token of a channel that is closed no longer works | U E |
| API-03 | V3 | Main checks every message against the schema and says what is wrong and where | Unknown methods, fields and values, broken JSON and lines that are too long get the errors of the specification and change nothing | U E |
| API-04 | V3 | A client can hold values of the monitor (phosphor, knobs, effects, text size, load and more), lamps, and keys, whose presses it gets as events; it can play effects and sounds and write on the OSD | Each works; nothing is stored; the user's settings are back when the client goes, however it goes | U E |
| API-05 | V3 | What a client holds counts while its channel is shown. The user's hand wins: a knob, key or row that the user changes takes the value back | As stated for switching channels, opening the settings, turning a knob | U E |
| API-06 | V3 | A program gets no power over the user: it cannot type into a shell, read the clipboard, the screen or other channels, change a stored setting, turn sound on, or raise effects above what the user allows | No call for it exists; the schema refuses the names | U |
| API-07 | V3 | It can be turned off; then nothing listens | With `api` off there is no socket, clients are let go, and what they held is gone | U E |
| API-08 | V3 | A client cannot stop the terminal: limits on clients, message size, calls a second, scenes and their parts; one that does not read is let go | NFR-01 holds while a client sends as much as it can | U E |
| API-09 | V3 | A client library for Node without dependencies, with types (`sdk/`), a shell function `retro` in zsh, bash and fish, and examples: another sonar, an animated chart, keys | The examples run against the app in e2e | U E |

### 4.29 SCENE: programs draw

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SCENE-01 | V3 | A scene is a list of elements: text, line, polygon, rectangle, circle, arc, dot, and widgets that move by themselves: sonar, chart, gauge | Each is drawn as light with the text (VEC-01), in lab scene `scene` and as asked in units of the scene | U L |
| SCENE-02 | V3 | It stands over a chosen part of the terminal, clear or opaque, or takes the place of the process radar when nobody is there | Keys and mouse reach the program as if it were not there; the buffer, a copy and the mirror do not know of it | U E L |
| SCENE-03 | V3 | It belongs to its channel and to its client | It is not to be seen in other channels, and goes with its client | U E |
| SCENE-04 | V3 | The process radar is made of the same sonar element | RADAR-01 to RADAR-06 hold unchanged | U E L |
| SCENE-05 | V3 | Moving parts cost what they must: at most 30 frames a second for widgets, none for a scene that stands still | NFR-03 holds with a still scene | U E |
| SCENE-06 | V3 | With reduced motion or effects off nothing turns, glides or blinks; values change at once | Two frames without a new call are equal | U |

### 4.30 PANEL: pages for V3

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| PANEL-15 | V3 | A page for the keys: each of the five can be given a command from a list, a text, or nothing, by keyboard and mouse | PANEL-02 to PANEL-09, PANEL-11 and PANEL-13 hold for them | U E L |
| PANEL-16 | V3 | A page for shell and programs: the shell from the list of those installed, asking before closing, the clipboard, the interface | The same | U E L |
| PANEL-17 | V4 | Page WINDOW has rows for the size of the chassis and the compact monitor; the figure is a front view of the monitor as set | The same | U E L |
| PANEL-18 | V5 | Every new setting has a row and every new command a place in the menu, on the keys page and in the palette. New settings: `selectionKeys`, `confirmPaste`, `secureInput`, `copyOnSelect`, `optionAsAlt`, `restoreChannels`, `historyLines`, `pictureFiles`, `scripting` | PANEL-02 holds. BEHAVIOUR would become too long: a page TEXT & KEYS takes what is about selecting, pasting and typing | U E |

### 4.31 SEL: select and copy

**Copy mode**: while it is on, the keyboard belongs to the text on the tube and not to the shell. The search ends in it, a shortcut starts it, and the mouse works in it.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SEL-01 | V5 | Copy mode (command `copy-mode`, Cmd+Shift+C): a cursor of its own on the text, at first at the cursor of the terminal, or on the match after a search. A line at the bottom says `COPY`, the count of a search, and the keys | No key reaches the shell while it is on; output goes on being parsed, and the view and the cursor of the mode stay on their text while it arrives | U E L |
| SEL-02 | V5 | It moves by the keys of vi and of the Mac: see the table below. The view follows | Each row of the table; across wrapped rows, wide characters and whole emoji (TEXT-08); at both ends of the scrollback | U E |
| SEL-03 | V5 | `v` selects by character, `V` by line, from the cursor on; the same key again drops the selection; Shift with an arrow selects as in any Mac text | Selected text equals the buffer; wrapped lines join; trailing blanks are dropped (INPUT-05) | U E |
| SEL-04 | V5 | `y` copies the selection, else the word under the cursor, ends the mode and says COPIED; `Y` does so with the whole line, Cmd+C copies and stays | The clipboard is exact, the light is gone after `y`, and the shell got nothing | U E |
| SEL-05 | V5 | The mouse works in the mode: a click puts the cursor there, a drag, a double and a triple click select; then the keys go on from there | Drag over text, `y`: it is on the clipboard | U E |
| SEL-06 | V5 | Outside of the mode, too, `y` copies what the **mouse** has selected, once, unless turned off (setting `selectionKeys`, on). It is the only key that is ever taken: not after Cmd+C, not when the selection is out of view, not with a modifier, not while something is being composed | Select with the mouse, `y`: copied, COPIED, selection gone, nothing in the shell. `y` again: it is in the shell. With the setting off, or after Cmd+C, the first `y` is in the shell | U E |
| SEL-07 | V5 | A selection made with the mouse ends as soon as the user types: the key goes to the shell and the light goes out. Esc does the same | Select, type `ls`: nothing is lit, and `ls` stands at the prompt | U E |
| SEL-08 | V5 | The mode ends by itself when its channel is left, when the settings, the radar or the find line open, and when its text is erased. Held keys that scroll the view step at most 3 times a second (NFR-08) | Nothing stays lit in the channel that was left; no key meant for the mode reaches a shell | U E |
| SEL-09 | V5 | A screen reader hears that the mode began and ended, and what was selected | Status region `data-testid=copy-line`; the text of the selection is announced, at most 1000 characters | U E M |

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

### 4.32 SEC: passwords

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SEC-01 | V5 | While the program in the channel shown reads without an echo, and our window has the keyboard, secure keyboard entry of macOS is on: no other program can listen | On within 300 ms after `read -s`, `sudo` or the password question of `ssh` waits; off within 300 ms after it, and at once when the window loses the keyboard, the channel changes or the app quits | U E M |
| SEC-02 | V5 | The user sees it: a steady sign on the tube while it is on, in every form of the monitor | It comes and goes without a flash, and it hides no text | E L |
| SEC-03 | V5 | It can be turned off (setting `secureInput`, on) and switched on by hand (command `secure-input`, no shortcut), for what the app cannot see: a password asked for on another host or inside tmux | By hand it stays on until it is switched off, but still only while our window has the keyboard | U E |
| SEC-04 | V5 | Automated runs never touch the real switch: it counts for the whole Mac | A double in main, `globalThis.retroTermMain.secureInput`; no test calls the Electron API | U E |
| SEC-05 | V5 | Looking for it costs nothing that can be felt | Nothing is asked while nothing happens; at most 5 questions a second, only for the channel shown, only after output or a key; NFR-01 and NFR-03 hold | U E |

### 4.33 PAL: the command palette

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| PAL-01 | V5 | Command palette (command `palette`, Cmd+Shift+P): a list on the tube, over the terminal, of every command with its shortcut, every open channel with its number, title and folder, and every row of the settings | It is made from `COMMANDS` and the catalogue of the settings: a new command or setting is in it without further work. Channels, the search and output go on | U E L |
| PAL-02 | V5 | Typing narrows it: parts of words and initials (`nc` finds New Channel), without regard to case and accents; the ones used last come first while nothing is typed | A table of cases; the order is always the same for the same input | U |
| PAL-03 | V5 | Up, Down, Return and the mouse choose; Esc closes. A command acts as if its shortcut had been pressed; a setting opens the settings on its row | Commands that mean nothing now are dim and do nothing. No key reaches the shell | U E |
| PAL-04 | V5 | Screen readers get a `combobox` with a `listbox` | Roles, names and the chosen option agree with the picture | U E |

### 4.34 SCRIPT: AppleScript

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| SCRIPT-01 | V5 | The packaged app has a scripting dictionary: the application with its channels; a channel with number, title, folder, and whether it is shown and busy | Script Editor opens the dictionary; `tell application "Retro-Term" to get number of channels` answers | M, and U behind the interface |
| SCRIPT-02 | V5 | Commands: new channel (in a folder), show, close (always asks when a program runs in it, and the script gets an error meanwhile), press a command of the menu by its name. Nothing types into a shell | Each has a unit test at the place where an event becomes a command; bad input gives an error, never a crash | U E M |
| SCRIPT-03 | V5 | Off until the user turns it on (setting `scripting`, off). macOS asks for its permission besides. A program in one of our own channels is refused, also after the user has allowed the app | Off: every order is refused. An event whose sender belongs to us, or whose sender cannot be made out, is refused | U M |
| SCRIPT-04 | V5 | No event can read the text of a channel or the clipboard | There is no such word in the dictionary, and `press` refuses Copy, Paste and Clear | U |

## 5. Non-functional requirements

Numbers are targets to measure against on an Apple silicon Mac. The spike has measured only the frame rate (about 120 fps). e2e tests read input latency, echo-to-frame latency (arrival of output to the frame that shows it) and the counts of frames, glitches, flashes and AudioContexts from `window.retroTermTest` (e2e mode only). Start-up is measured with the fixture home.

| ID | P | Requirement | Target | V |
|---|---|---|---|---|
| NFR-01 | P0 | Input latency | Key event to PTY write p95 under 5 ms; echo received to frame submitted p95 under 17 ms, all effects on | E |
| NFR-02 | P0 | Frame rate | Display rate up to 120 Hz while content changes, `full`, default window; p95 GPU frame time under 6 ms | L M |
| NFR-03 | P0 | Idle GPU use | `off` and nothing changing: no frames after 1 s (a blinking cursor may draw 2 a second). `full` idle for 2 s: at most 30 fps. Hidden or minimised: none, except in e2e runs (that part: U) | U E |
| NFR-04 | P0 | Start-up | Window visible within 1 s, first prompt within 1.5 s with boot sequence off | E |
| NFR-05 | P0 | Memory | No growth trend over 10 repeats of a 50 MB `cat` | M |
| NFR-06 | P0 | Process isolation | contextIsolation and sandbox on, no nodeIntegration; the preload exposes only typed functions; main validates sender and payload of every message | U E |
| NFR-07 | P0 | No remote content | Strict CSP with local sources only; navigation, new windows and permission requests are denied; no network request in an e2e run | E |
| NFR-08 | P0 | Photosensitivity | Never more than 3 flashes in any second, all our sources combined (bell, glitch, fresh text, flicker, activity LED); no saturated red full-screen flash. A flash is a pair of opposing changes in relative luminance of 10 % or more of the maximum. It counts from an area of a quarter of a 10 degree field of view on, which leaves out the lamps and the cursor (WCAG 2.3.1) | U E |
| NFR-09 | P0 | Untrusted output | No escape sequence can run a command, read the clipboard or change a setting (writing the clipboard: CLIP-01), or keep the app busy or fill its memory: repeat counts end where the screen does, links are kept in bounds (LINK-05), a flood of pictures, of titles or of questions to the terminal leaves it usable. A program that asks for the monitor through its terminal gets it only by the user's yes ([`PRD-remote.md`](PRD-remote.md), REMOTE-02 to 05) | U E |
| NFR-10 | P0 | Code rules | `pnpm check` passes: no `any`, no logic in `index.ts`, no inline eslint-disable | - |
| NFR-11 | V5 | Memory of the history stays what the settings say | Measured in xterm alone at 120 columns: 10,000 rows take 18 MB, 100,000 take 156 MB. The app stays within 1.5 times that for each channel | U M |

## 6. Verification

| Way | Tool | Used for |
|---|---|---|
| Unit | `pnpm test` | Pure logic: layout, curvature, colour mapping, encoders, settings, effect timing, shell arguments. Time is injected, never slept on |
| e2e | `pnpm build && pnpm test:e2e` | The real app with a real shell. Reads the screen through the text mirror and controls through roles; pixels only where the picture is the point |
| Visual lab | `pnpm shot <scene> <out.png> [w] [h]` | Fixed scenes with seeded noise. Sampled luminance and colour are asserted; overall likeness is judged against the reference |
| Manual | Checklist before a milestone closes | Finder start, HDR, Polish layout, IME, sound, ssh, Claude Code |

- Test-first: each requirement gets a failing test before code. Its ID is in the test title, so `pnpm test:e2e -g INPUT-10` works.
- `RETRO_TERM_E2E=1` keeps the window hidden, turns the boot sequence off, freezes time-based noise and keeps the clipboard in memory. `RETRO_TERM_BOOT=1` turns the boot sequence back on, `RETRO_TERM_NO_GPU=1` hides the GPU, `RETRO_TERM_LOAD` is the load of the machine, 0..1, and `RETRO_TERM_TAKEN` names a global shortcut that another app holds. `retroTermTest.passTime(seconds)` ages the burn-in, the radar's idle clock, the calls and the 10 seconds of a closed channel. In the main process `globalThis.retroTermMain` stands in for macOS: Dock, global shortcut, drop-down, full screen, dialogs, links, menu, dictionary and Quick Look (`lookUp`), and secure keyboard entry (`secureInput`), which would count for the whole Mac. Noise, flicker and "identical frames" are tested in the lab with running time.
- e2e runs never show a window or steal focus, and use a temporary home and user-data directory, never the developer's own files.
- A P0 requirement is done when its criterion passes by every way in its `V` column.

## 7. Approaches considered

| Question | Options | Pick and reason |
|---|---|---|
| Rendering | (a) xterm.js WebGL plus CSS filters; (b) xterm.js canvas used as a texture; (c) headless parser plus own WebGPU renderer | **(c)**. (a) cannot do persistence, true curvature or matching mouse mapping. (b) draws everything twice, a frame late, and gives no per-cell data for flash and trail. (c) costs a glyph atlas and own selection |
| GPU layer | three.js, WebGL2, raw WebGPU + WGSL | **Raw WebGPU**: a few full-screen passes need no scene graph, and it brings float canvas, HDR and compute |
| VT parser | own, `@xterm/headless` | **`@xterm/headless`**: years of compatibility work we should not repeat |
| Chassis | bitmap, CSS, procedural shader | **Procedural, cached to a texture**: sharp at any size, no third-party asset, no per-frame cost |
| Controls | hit-testing in canvas, DOM overlay | **DOM overlay**: focus, roles and Playwright selectors for free |
| Exit codes | parse the prompt, shell hooks with OSC 133 | **OSC 133**: exact, and an existing convention |

## 8. Milestones

| M | Content | Exit |
|---|---|---|
| M0 | Scaffold, CLAUDE.md, this PRD, CI-style `pnpm check`, empty lab | `check`, `build` and one e2e smoke test pass |
| M1 | Real terminal: PTY, shell integration, parser, plain WebGPU text, keyboard, mouse, clipboard | TERM, TEXT, INPUT, SHELL P0 pass; vim and tmux usable |
| M2 | CRT: presets, curvature, scanlines, persistence, bloom, glass | COLOR, CRT P0 pass; screen comparable to the reference |
| M3 | Monitor: layout, chassis, controls, lamps, OSD, settings | CHASSIS, CTRL, SET, A11Y P0 pass; full-window likeness review |
| M4 | Behaviour: boot, glitch, bell, collapse, effect levels, reduced motion, sound | FX, SOUND P0 pass |
| M5 | Hardening: performance, device loss, security, `.app` | APP, NFR P0 pass; manual checklist done |
| M6 | V2: settings screen, channels, calls, ageing tube, load, pictures, radar, drop-down, icon | All V2 criteria pass; `pnpm check`, `pnpm test:e2e` and the look review are green |
| M7 | V3: window without a rim, switches at the right, programmable keys, links and the rest of the backlog, shells, interface for programs | All V3 criteria pass; `pnpm check`, `pnpm test:e2e` and the look review are green |
| M8 | V4: chassis of a fixed, chosen size, compact monitor, full screen without a housing | All V4 criteria pass; `pnpm check`, `pnpm test:e2e` and the look review are green |
| M9 | V5: search and copy mode, emoji and underlines, safe pasting and passwords, channels that come back, palette, progress, films, colours and pointer shapes, AppleScript, shared memory | All V5 criteria pass or are postponed with a reason; `pnpm check`, `pnpm test:e2e` and the look review are green |

State on 2026-12-26: everything a test can check is done up to M9, except fish, nushell and elvish, which are not installed on the Mac that runs the tests. The checks by hand (method M) of M5 to M9 are open. For M8 that is the native transition to full screen and back, which tests replace by a double; for M9 each of them is postponed with its reason in [`PRD-V5.md`](PRD-V5.md), section 4.

M2 and M3 can run in parallel once `computeLayout`, the settings schema and the frame uniforms are fixed.

## 9. Risks

| # | Risk | Response |
|---|---|---|
| R1 | **VT323 has no 16 px grid.** Measured in `@fontsource/vt323` 5.3.1: 1000 units per em, advance 400, pixels of 80 units, so 12.5 font pixels per em. At multiples of 16 px letter edges would be soft or uneven | Settled: TEXT-01 and TEXT-05 use steps of 12.5 device px (25, 37.5, 50 px give cells of 10, 15, 20 px and whole pixel rows). At DPR 1 only every second size is distinct |
| R2 | Transparent frameless windows may resize or cast shadows badly on macOS | Test APP-01 to APP-03 by hand in M0; draw the shadow ourselves if needed. V3: macOS draws it, and there is no margin any more (APP-13) |
| R3 | The shell shim breaks someone's config | Fixture homes for zsh and bash, the fallback in SHELL-06, no writes to user files |
| R4 | Effects make text tiring to read | Contrast floors (COLOR-04), low default INTERFERENCE, `subtle` and `off` |
| R5 | Continuous animation drains the battery | NFR-03 idle cap; no frames while hidden |
| R6 | Screenshot tests are flaky across GPUs and macOS versions | Assert sampled ranges, not exact images; freeze noise and time |
| R7 | node-pty or Electron binaries missing after install (helper without its execute bit, blocked build scripts) | `scripts/postinstall.mjs` repairs both; the M0 smoke test spawns a real shell |
| R8 | Too close to a film or game property | No borrowed names, logos, fonts or sounds; review boot log and name plate text |

## 10. Decisions made in this document

Not in the owner's brief; decided here so that builders need not ask. Change them by editing this file.

- APP-02: default window 1280 x 960 pt. The minimum was 720 x 520 pt up to V3; since V4 it is the least tube (588 x 340 pt of text) plus what surrounds it.
- "(builder's call)": settled in the engineering review.
- CTRL-01: knob defaults 65 / 50 / 25. The third knob in the reference points almost to its maximum; as INTERFERENCE that would be unreadable.
- FX-01, FX-03, FX-04: the key that skips the boot log still reaches the shell; Ctrl+C and Ctrl+Z light the fault LED without a glitch; the bell flash stays at every effect level.
- 4.9, FX-08: what `subtle` contains, the reduced-motion fades and the steady cursor.
- INPUT-01: Cmd with Left, Right and Backspace edits the line, because that is what these keys do everywhere else on a Mac.
- INPUT-04, A11Y-03: Option with arrows, Backspace and Enter sends the usual macOS terminal sequences; Cmd+Shift+K moves keyboard focus to the controls.
- A user data folder that cannot be written stops the start with a message that names it.
- TEXT-01: font steps of 12.5 device px, not the brief's 16 (R1).
- 4.4, TERM-10: start colours for COLOR, ICE and GREEN; OSC 52 clipboard access is left out for safety.

Second version (V2), decided for the owner, who asked for all of it and for no questions:

- Tabs are channels of the monitor, not a strip of tabs; at most 8, because the switch has 8 positions. Cmd+W closes a channel, Cmd+Shift+W the window.
- Every shortcut can be changed except Cmd+Q and what macOS owns. A shortcut must hold Cmd, or Ctrl and Option, so that no key is ever taken from the shell (KEYS-04).
- The settings apply at once and show on the CRT; there is no second, ordinary settings window.
- The radar is the one screen after the boot log that is neither shell nor settings. It shows real processes, only when nobody is there, and one touch removes it. The key that wakes it is swallowed: whoever pressed it could not see where it would go.
- Burn-in is faint and heals by itself. Degaussing does not cure burn-in on a real tube; here it does, because the owner wanted the two together.
- Calls never show a program's text and are not sent to the Notification Centre: the lamp, the chime and the Dock are enough, and it needs no permission.
- Kitty pictures from files or shared memory are refused, animations show their first frame (IMG-05). V5 changed that: IMG-07 to IMG-13.
- NFR-08 is judged by area, as in WCAG 2.3.1: what covers less than a quarter of a 10 degree field of view is no flash. Channels are the one thing that can turn the whole tube light and dark by a key, so a key held down, in the menu too, and a flick of the trackpad over the switch step through them at most 3 times a second. Presses of their own are not slowed down.
- A change of the machine's load costs one frame and does not count as activity (NFR-03). A picture on which nothing moves is drawn again every 5 s while burn-in is on, so that ghosts come and go (TUBE-02).
- Exactly one thing has the tube, the keys and the mouse: boot log, terminal, settings or radar. Settings or radar asked for during the boot log skip it. There are neither while the picture is missing or the monitor goes off, nor a radar over a shell that could not start.
- With the settings open every shortcut works except those for the text behind them (Copy, Paste, Select All, Clear). Those of the channels close the settings and show the channel, as the switch on the chassis does. Cmd+W closes the settings, which are in front, not the shell behind them. What the OSD would say stands in their help line.
- At the radar the shortcuts of the monitor and the view act and leave it on; a call lights its lamps only. Shortcuts that touch the text or close a channel merely wake the monitor: nobody could see what they would do.
- When a shell ends, the key that ended it is ignored until it is up, so a held Ctrl+D closes one channel. Of the other shortcuts only Paste, zoom and the steps through the channels repeat. A letter or an arrow held down while the keyboard goes from one screen or channel to another means nothing to the new one.
- Cmd+Q and Cmd+H belong to macOS at the radar as well: they quit and hide, and do not wake the monitor first. Calling the monitor down with the global shortcut ends the radar, because the user is there.
- The global shortcut changes what the user sees with every press. Pressed with the ordinary window in front it used to lower that window from the top, and to put it back in front afterwards: it blinked and was there again, as if nothing had happened. Now it goes away and hands the keyboard back. Pressed again on its way, an ordinary window returns to its own place. The travel was 0.22 s, half of it within 5 frames, and nobody saw it (DROP-01, DROP-03).
- Electron shows an error nobody has caught in a dialog and stands still until it is closed. A lowered monitor lies above that dialog, so the app looked frozen: rounding had given -0 at the edge of the display, a position Electron refuses, in about one travel out of twelve. Positions are whole and never -0 now, and once the window is there errors go to a file instead of a dialog (APP-12).
- The beam of the radar fades exactly as the chosen tube does (same decay, CRT-05), so that no step shows behind it. A label keeps away from a place that another label left less than 2 s ago: its trail would still be there.
- NFR-09: repeat counts end where the screen does. OSC 8 links were ignored until V3 (LINK-05), because the parser would keep each of them. Pictures may take 20,000 rows at once, and as many each second. Answers that a program asks for and never reads are dropped after 1,000 waiting writes, before keys of the user are. A title changes at most 10 times a second.
- What a picture sequence carries is never shown as text, even when it is damaged. `imgcat` refuses files over 4096 px a side with a message (IMG-06); a picture that a program sends itself is dropped in silence.
- PANEL-07: letters below 18.75 px are hard to read through the glass, so the settings keep to that size and scroll instead. The smallest window has 78 x 16 cells at 2x and 58 x 12 at 1x (74 x 15 and 55 x 11 while the window had a margin; the first draft asked for 60 x 16 everywhere). The foot of the screen always has a line for the help and one for the keys; messages that are longer take both.
- Where plates of light would make letters hard to read (brightness under 25, glow over 80, interference over 70), the settings mark the chosen row with a heavy frame and bright letters instead. The list of what a full reset changes scrolls and says how much is left (PANEL-08).
- Main lists only the user's own processes, by name, never with their arguments: those can hold secrets.

Third version (V3), decided for the owner, who asked for no questions:

- The backlog means every row that was P1, except splits (APP-10), which the owner took out. Non-goals of section 2 (Windows and Linux, signing, several windows, themes, animated pictures) stay non-goals.
- The rim held a shadow drawn by us. Without it macOS draws the shadow (`hasShadow`), and the page tells main when the shape has changed. In R2 this was the open question; measured on macOS 27.2: AppKit resizes 2 pt to either side of the window's border, so the visible edge must be the border.
- The phosphor switch is a slider for screen readers, not a radio group, because it is the same thing as the channel switch. The radio group is on the settings screen.
- The five keys do useful things from the start: New Channel, Find, Process Radar, Degauss, Full Screen. Their shortcuts are Ctrl+Option+1 to 5; F1 to F5 belong to the shell.
- Links open with Cmd+click only. A plain click opening something would be a trap in a terminal.
- Cmd+W asks on the tube, by asking for the same key again, because a dialog for each channel would be heavy. The window and quitting ask with a system dialog: the monitor may be hidden or rolled up just then.
- Ligatures are off by default: what is on the screen should be what was typed.
- OSC 52 may write (on by default, TERM-10 asked for it) and never read.
- The interface for programs is a socket, not escape sequences: whatever is printed with `cat` could send those (NFR-09), and they have no answers. It is on by default, because the token is only known to programs that the user started in that channel; those can already do more than the interface allows. Since 0.2.0 programs on other machines, which cannot reach the socket, do use escape sequences: the user is asked, and a secret keeps out whatever is only printed ([`PRD-remote.md`](PRD-remote.md)).
- What programs set is held and given back, never stored, so a crashed game cannot leave the monitor green.
- The double click on the top strip belongs to Chromium: it asks macOS what a double click on a title bar does and does that. The app adds nothing, so there is no second reaction.
- The lamps around the phosphor switch glimmer in the colour of their phosphor, so that the choice can be seen before it is made; a lit key and the channel lamps take the colour of the chosen one.
- A key acts when it is let go on itself; let go beside itself it does nothing. A key that a program has taken hears both, down and up. At the radar a key does what it says and does not merely wake the monitor.
- The key for degauss says COIL: five letters are all that is readable on a key of the smallest window.
- A sign made of several characters falls apart into its letters as soon as the cursor stands on one of them, in a selection, and where the letters differ in style. Slanted text and runs such as `====` or `////` are never joined.

Shells and closing:

- SHELL-10: the shell is the first of these that can be run: `RETRO_TERM_SHELL`, the setting, `$SHELL`, the one of the user's account, `/bin/zsh`. It is looked up for every new channel, so a change needs no restart. `imgcat` is a function of zsh, bash and fish, so nushell and the plain shells do not have it; `retro` is on the `PATH` of every shell.
- Another shell that waits at its own prompt is no job and closes without a question; a script, a subshell with work and whatever reads a pipe are jobs. A program that waits behind such a shell asks, for it would be lost: vim after `:sh`, but not sudo, su or login, which only opened the shell. sudo and ssh in front always ask, tmux, screen and zellij never: what runs in them goes on.
- The question names the job without its arguments, which can hold secrets, in at most 20 characters, and stands for 4 s. A press of Cmd+W from before it was asked does not answer it. When the job cannot be found out, the channel closes.
- The dialog for the window has Close as the default and names at most five programs. A window that is hidden is shown first; a lowered monitor stays down. Once macOS has announced a logout or shutdown, nothing is asked for 60 s.
- The folder that OSC 7 reports counts only with this Mac, or nothing, as its host. A new channel starts there.

Links, files and the clipboard:

- An OSC 8 link looks as the program drew it until Cmd is held. Schemes that LINK-01 does not name are no links at all.
- Addresses with letters outside ASCII are shown in their encoded form, so that a look-alike cannot pass for another host. The panel with the address takes at most half of the screen. Repeated clicks open a link once.
- LINK-03: a plain address ends before text that cannot be seen (hidden, or in the colour of what is behind it). When it changes its colour on the way or a picture lies on part of it, the OSD shows all of it, for the rest may be too faint to read or go on under the picture.
- LINK-04: scripts, installers, disk images, shortcuts, files with macros and old Office files that may have them, files that cannot be read and folders that are really bundles are only shown in the Finder. `:line:column` behind a file name is dropped.
- INPUT-12: a dropped file whose name holds control characters is refused in every shell. Quoting them safely differs from shell to shell, and such names do not come about by accident.
- CLIP-01: at most 10 writes a second, of which the last counts; none behind the settings, the radar or the boot log. An empty or broken one leaves the clipboard alone.
- A dropped file wakes the radar. The click that wakes it opens no menu.

Find, keyboard and screen readers:

- FIND-01: matches are numbered from the top, and the search begins with the one nearest to the bottom of the view. Typing narrows from where the search began, not from the last match. The last search is common to all channels and is offered again.
- A held Return or Cmd+G steps at most 3 times a second (NFR-08). Presses of their own are never dropped.
- While the line is open, Paste and Select All work on it. Copy takes what is selected in it, else what is selected in the terminal. The key FIND closes it again; Cmd+F only selects its text.
- KBD-01: Enter, Tab and Backspace keep their old bytes with any modifier until a program sets flag 8. kitty sends the modified ones differently with flag 1; programs that ask for no more than that are few, and shells read the old bytes.
- KBD-01: with the shell integration the end of a command takes its keyboard flags along, because a program that is killed cannot. Without it only a reset does.
- A11Y-05: the text of the terminal is not live itself. Finished lines are announced from a region of their own, in messages of at most 20 lines or 1000 characters; more than that becomes a summary. Questions that end without a line feed are not announced.

The interface for programs:

- `retro` is a script on the `PATH`, after everything of the user's, for the zsh that every Mac has. The token never stands in its arguments, where other users could read it. Its folder has no blank in its path (`~/Library/Caches/Retro-Term/bin`, not Application Support), or `setenv PATH x:$PATH` in tcsh and `PATH=$(PATH):x` in a Makefile of the user's would break.
- Programs of the same user can read each other's environment, so the token tells channels apart and is no wall against malware that already runs as the user.
- What a client may do in a second belongs to its channel, not to the connection, so that opening more of them gives no more. A client that only connects and hangs up can still cost main much of one core; the terminal goes on meanwhile. Accepted, because the user can close that channel.
- The protocol number grows with every addition, and unknown fields are refused: a mistake in a game is seen at once instead of being ignored.
- API-05: a value that the user's hand has taken back can be held again 2 s after the last touch. Nothing that is held counts on the settings screen and in the boot log, except the text size, because changing the grid would reach the shell.
- SCENE-02: an opaque scene hides text, cursor, selection and pictures below it, and nothing else. While the search is open the scenes make room.
- SCENE-01: a scene that is changed is changed as a whole or not at all. New values glide for 0.15 to 1.2 s. The sonar shows at most 48 labels.
- NFR-08 in scenes is judged by place: what lights up or comes back from under a scene is added up over a second for each part of the screen. Free are small things that together take less than about 140 by 140 px in one part, and what moves if it lights up less than that within 0.1 s, so that games can have windows and sprites. Everything larger takes one of the three flashes; until there is one, a surface stays almost dark and text stays hidden. What spreads within 0.3 s is one flash. What has waited for a second goes before the next bell, which otherwise could keep it away for ever.
- NFR-08 in scenes: text, strokes, surfaces and the terminal are weighed as the tube shows them. Where they lie upon each other the brightest one counts, not their sum; a stroke of light 0.5 has a third of the light of text; terminal colours count by the light that this tube gives them. Before 2026-12-28 each kind had a scale of its own, and a program that changed between a plate of text and a surface flashed as often as it liked. What has got brighter a little, freely, waits like the rest before it gets bright. Known limit: in a tile that is covered only in part, things of the same program upon each other are still counted side by side, so at the edge of a stack of surfaces a change of a tenth or two may pass unseen, and a program that sets out to deceive with many thin lines upon each other can hide more.
- NFR-08 in scenes: a change of the screen, the window's size or the text size is not counted as a flash of the scene. The brightness of a picture under a scene is not known there, so its whole area counts.
- NFR-01 in scenes: a picture has room for 16,384 strokes, and three times as many steps are looked at. Every program of a channel has an even share and gets what the others leave; beyond it the last elements are missing. The calls are answered as usual, because a picture that is too rich is no error in the call.

The settings:

- PANEL-15, PANEL-16: the pages are PICTURE, BEHAVIOUR, SOUND, CALLS, WINDOW, PROGRAMS, BUTTONS, KEYS and SERVICE, on 1 to 9. V5 put TEXT & KEYS on 3 and moved the later ones by one, SERVICE to 0 (PANEL-18).
- The shell is chosen from the list of those installed. The row says so when the chosen one is gone.
- A list takes with Return, Space or a click and is left with Esc; letters jump in it. Delete gives a key nothing to do, and so does an empty text. A new text ends with Return until that is turned off.
- The letters above a key are made of A to Z, digits and the hyphen; accents are dropped. A text without any of them is called TEXT.

The forms of the chassis (V4, design in `docs/superpowers/specs/2026-12-25-chassis-forms-design.md`):

- CHASSIS-08: a part has its full size or is not there. Shrinking parts to make them fit would bring back what the owner did not want. All they do is in the menu and in the settings as well. Only on a display too small for the smallest window is the chassis drawn smaller than set.
- CHASSIS-09: steps instead of a slider, because the chassis is drawn anew for every value.
- APP-14: the window shrinks by the housing instead of the tube growing, so that no shell hears of another size. A maximised window keeps its size, and the tube grows.
- APP-15: only `isFullScreen` of macOS counts, never a comparison of sizes.
- CTRL-11: the compact monitor does not open the drawer for the mouse, because its lower surround is there to drag and resize the window. The Dock of macOS may come over the drawer in full screen when the pointer is pushed on against the edge; that is the system's.
- CTRL-11: in the smallest compact window there is no room for the five keys in the drawer. Ctrl+Option+1 to 5 press them all the same.

Fifth version (V5), decided when it was planned and while it was built (what was postponed: [`PRD-V5.md`](PRD-V5.md)):

Find and copy:

- SEL-06: `y` copies what the mouse has selected without copy mode, because the owner asked for it. It costs the shell one `y` in exactly one case: something is selected with the mouse, in view, and not copied yet. COPIED shows what became of it, the next `y` goes through, and it can be turned off.
- FIND-06, FIND-07: Return does not move on, because it used to leave the match one was looking at. One Esc ends everything, not first the selection and then the mode.
- Copy mode has the keys of vi, because the owner named `y`, and those of the Mac beside them. `v`, `V` and the mouse select whole characters at both ends, Shift with an arrow works like a caret between them, as in Mac text. A motion drops a match and a Select All.
- Copy mode ends with another channel, another screen, the find line, a paste (which goes to the shell), a reset, a resize, and when its text is erased. However it ends, a key that is still held down types nothing into the shell. The cell under its cursor stays dark in a selection, so that it can be seen.
- `n` without a search and `y` on a blank do nothing. Cmd+C stays in the mode without a word, `y` and `Y` say COPIED.
- FIND-08: a step that comes before the matches are known counts from where the one before it will end.
- The command is called Reopen Channel, not Undo Close Channel: that is what is seen.

Emoji and underlines:

- Spike 1: our own provider on `Intl.Segmenter`, no new dependency. The addon `unicode-graphemes` 0.4.0 has wrong widths (`a` + U+FE0F, Thai, U+200B). A sign is at most two columns wide, U+FE0F widens only emoji, U+FE0E narrows nothing, and a cell keeps at most 64 code units (NFR-09).
- zsh counts a typed family as more columns than we do. Its line editor is off by 2 columns for a skin tone, 1 for an emoji with U+FE0F, 2 for a flag after a long jump (Ctrl+A, Ctrl+E), and right again after Return; the command itself is never wrong. Accepted.
- Rewrapping in a full scrollback damaged wide signs. That was a fault of xterm (`copyCellsFrom`), repaired in `row-repairs.ts`.
- A match never begins or ends inside a sign. U+FE0E and U+FE0F do not count, but a skin tone does: a plain thumb does not find a brown one.
- TEXT-12: on one phosphor a coloured line takes the nearest light that differs from the text (1.5:1) and from the background (3:1) where there is one. Red and yellow look nearly alike on AMBER. Overline and strikethrough have the light of the text.
- TERM-12: a name that XTGETTCAP does not know is answered as unknown; at most 32 names in one question.

Pasting and passwords:

- INPUT-14: the question says how many lines there are and not what they say. It is answered only while it can be read; a held key neither asks nor answers. The texts of the five keys are the user's own and are not asked about.
- SEC-01: `stty` tells whether the program shown reads without an echo. Measured under load: on after 37 ms (p50), 77 ms (p95), off after 185 ms (p95); the 300 ms do not hold on a machine that has no time for anything (one round of 3.8 s in 120).
- SEC-01: macOS tells the window nothing when a panel such as Spotlight takes the keyboard; the page hears of it, so both are listened to.
- SEC-01 cannot see a program that has the terminal raw and draws its own dots (npm, `sudo` with `pwfeedback`), nor one behind ssh or in tmux. For those there is the command (SEC-03). It is not stored: nobody should wonder weeks later why another app does not work.
- SEC-02: the sign is a small padlock in the right margin, beside the first row. The top edge belongs to progress (TERM-13).

At the prompt and with the mouse:

- INPUT-16: only a shell that says on its marks what it takes gets anything: `click_events`, `cl=m`, `cl=line`, or a widget of ours in zsh (`retro_term_move=1`), because the arrow keys would accept a suggestion (INPUT-17). Nothing said, nothing sent: fish before 4.1, elvish, bash with ble.sh. Continuation lines (PS2) cannot be clicked into.
- INPUT-16: a click that would take more arrow keys than there are characters on the screen sends none (NFR-09).
- INPUT-19: the output is whole rows, from the one after the command to the one before the next prompt. After `clear` it begins where it went on. From the keyboard such a selection does not make `y` special, with the mouse it does.
- INPUT-21: the side that is Alt sends ESC and the key, with Shift the sign of a US keyboard, because the browser tells no other. Option with an arrow goes on moving by words.
- APP-16, spike 2: a force click is told to no page and to no program of Electron. Chromium answers it by itself with the page's text under the pointer, so an unseen word lies there. That works for the dictionary and not for Quick Look, which stands in the context menu only. **Postponed** until Electron reports the gesture.
- APP-16: no file is offered when the prompt is on another host or ssh, mosh, docker or kubectl runs in front.

Channels, progress and history:

- CHAN-09: at most 4 closed channels wait, a fifth ends the oldest. Only one whose shell runs waits. 10 s are long enough to notice the mistake and short enough that nobody wonders why a program still runs. The question for running jobs stays (APP-11).
- CHAN-10: programs of the interface are cut off at once and what they held is gone; their token counts again when the channel is back.
- APP-17: whether a folder or a shell from before the restart is still there is asked in a process of its own, for at most a second from when that has begun: a server that is gone must not hold up the start. On a very busy Mac a program may need longer than that just to begin, and that is no reason to lose the folder, so it has ten seconds for it. Folders on other machines that output has named are not stored.
- APP-17: on by default. Text is not stored, because it may hold secrets. After Cmd+W on the last channel, or `exit`, the next start has one ordinary channel. A channel that was in ssh comes back in its last folder on this Mac.
- TERM-13: progress is a line of light on the tube and no bar of macOS, so that it is there in the compact monitor and in full screen. Its value changes at most every 0.4 s, for the line, the lamp and the Dock alike: a program that jumps between 0 and 100 made 40 flashes a second. Error is dashed and ends in a cross, pause is dim and ends in two bars.
- TERM-14: a new prompt ends it, too. The 60 s count only where the shell has never sent a mark.
- TERM-16: a longer history counts at once, a shorter one when the settings are closed, or stepping through the row would delete lines for good.
- NFR-11, measured: 15.4 MB for a channel with 10,000 rows of 106 columns, 148 MB with 100,000. A `cat` of 50 MB takes 3.0 s with either; input latency stays at 0.4 ms (p95).
- SHELL-13: elvish runs the user's `rc.elv` as a module of our file. Plain variables of it are copies at the prompt. When it fails, a plain elvish starts and shows the error.

Pictures:

- IMG-08: a film counts by its area, as NFR-08 says. A large one never passes 3 flashes a second; one that covers less than a quarter of the 10 degree field keeps its own pace. A frame that is held back is asked for again, so the last one always comes. At most about 30 changes a second. Only reduced motion holds a film on its first frame, effect level `off` does not. On a tube that shows colours the light and the red of a film count each for itself, as WCAG 2.3.1 has it: red and teal of the same light would flash as well. What a program does by printing, such as placing a picture and deleting it again, is not held back, as with text.
- IMG-07 to IMG-13, limits: 256 MB for all pictures with every frame, the oldest go first and whole; 4096 frames a film, 1024 named pictures, 256 placements and 256 virtual ones.
- IMG-11: files are allowed, against IMG-05, because programs in tmux and file managers send pictures this way. What is read is drawn and never sent back.
- IMG-11: bare pixels are read only from a file with `tty-graphics-protocol` in its name or in that of its folder. Every file passes for some pixels, so OK would tell that it exists and how large it is; the clients of kitty use that name. Everything else must begin like a PNG before more is read or leaves main. Every failure is `EBADF:Failed to read image file`, after at least 0.1 s. What remains: the answer tells that a readable PNG lies at a path. The setting turns it off.
- IMG-11: a path is followed one link at a time, and no name is asked for that leads to another machine or a device (`/net`, `/home`, `/dev`, `/.nofollow`, …). The same holds for files under the pointer and in links (LINK-04, APP-16).
- Not carried over from kitty's specification: compressed PNG and what lets a program read pictures back. Programs get an error and fall back.
- A picture made of placeholders is copied as blanks, and copy mode steps over it.
- Measured with a load of 14: a film of 900 x 583 costs nothing that can be told from idling; one of 2120 x 1272 at 30 pictures a second takes the GPU process from 7 to 12 % of a core. An unseen one costs nothing.

Colours and pointer:

- COLOR-07: the answer to OSC 4 is the light of plain text in that colour on the bare raster, from the last colours that were set. Whoever sends an answer back gets the same colour again, which is how programs save and restore it. RIS and OSC 104 reset, DECSTR does not: `tput init` in a start file would undo a theme. The colours stay when the program ends, because programs that set a palette do so and quit.
- COLOR-07: an ANSI colour that was changed keeps 4.5:1 on the raster (0 and 8: 3:1) and 3:1 on any field, so that even a nearly black palette can be read. Not set nor answered: OSC 5, 12, 105 and 110 to 119, and numbers from 256 on. OSC 10 and 11 only answer. At most 512 pairs in one OSC 4.
- COLOR-08: a change is free while its cells cover less than a quarter of the 10 degree field. All changes within a second count together, and so does each of red, green and blue. Larger ones wait until the budget of flashes allows them, and the last state always comes. A fade by palette over the whole screen therefore goes in steps, about 2 a second.
- LINK-03: what cannot be seen is decided by what is drawn, with the contrast that is kept and with colours that were set.
- INPUT-22: `none` is no known name, so no program can hide the pointer; names of X11 are not known either. A reset, the end of a command and the next prompt empty both stacks. Copy mode, the palette and our own drags show our shape, a drag that the program gets keeps the program's. At most 64 names in one OSC 22.

Palette:

- PAL-02: the last 8 entries that were used are remembered until the app quits and never written. Once something is typed the order does not depend on them.
- PAL-03: dim means that it would change nothing now. Whether the last command has printed anything is only looked up as far as the screen has rows: blank rows without end count as output (NFR-09). A held key turns pages at most 3 times a second (NFR-08).

Scripts and shared memory:

- SCRIPT-02, spike 3: **scripts cannot type** (`input text` of the plan is postponed). macOS asks once for each app and then allows everything, and a program in a channel can make an app that is already allowed do its typing. That would undo API-06.
- SCRIPT-02: `press` refuses what comes to the same or belongs to the user alone: Copy, Paste, Clear, Close Channel, Close Window, Secure Keyboard Entry, and a key of the chassis that types a text. `close` asks about a running program even when the user has turned that question off (`confirmClose`).
- SCRIPT-03: the permission of macOS is the first line, the sender is the second. Let in is only a sender whose responsible app, whose parents up to launchd and whose coalition are not ours. What cannot be made out is refused. Signatures are not checked. So scripts from tmux, cron and launch agents are refused, and so are those from a terminal that has started our app by its binary.
- SCRIPT-03 asks macOS with calls that are not documented (`responsibility_get_pid_responsible_for_pid`, two kinds of `proc_pidinfo`). If one of them goes away, every script is refused, and nothing else breaks.
- SCRIPT-03, what stays open: through another app that the user has allowed (Terminal, or Python, which is an app of its own), a program in a channel can still read titles, folders and which channels are busy, open and show channels, close idle ones, and press the commands that are left. The setting is off for that reason.
- SCRIPT-01: the dictionary is packed only together with the addon. Without our answers those of Cocoa step in, and they end Electron.
- NFR-08, NFR-09: a script changes something at most 3 times a second, like a held key, because two channels shown in turn would flash. At most 33 orders are taken on at a time, and the addon holds no more than 64. One that has waited 20 s is not carried out any more, nor is one that waits when the user turns AppleScript off.
- SCRIPT-02: when nobody can say whether a program runs in a channel (`ps` fails, or takes longer than a second), it counts as busy, and `close` asks. Between two programs of a loop, or in a loop without any, `ps` finds none. So the marks of the shell count as well, and the modes of its terminal: at its prompt a shell reads single keys, at work it leaves whole lines to the terminal. That holds for zsh, the bash 3.2 of macOS, tcsh and ksh with a line editor. A shell without one (dash, ksh as it comes) always looks busy to a script, and the user is asked. So is one about tmux or a second shell. When the user closes a channel the opposite holds: rather lose a job than be unable to close.
- IMG-12: names come from anywhere, also over ssh, and what is unlinked is lost to whoever has made it. So an object is taken only when it begins like a PNG, or, with bare pixels, when it is called like those of kitty (`icat-…`, `kdiff-img-…`) or mpv (`/mpv-kitty-…`) and has just the room for them. An offset goes with PNG only.

The public repository (reasons and what else was weighed: [`superpowers/specs/2026-12-26-public-docs-design.md`](superpowers/specs/2026-12-26-public-docs-design.md)):

- Licence: PolyForm Shield 1.0.0 for the app, because a terminal has to be allowed at work, and what is to be kept back is a competing product. MIT for `sdk/`, because its files are made to be copied into other people's programs. Contributions come in under Apache 2.0.
- Every picture in the documents is the app itself, taken by `pnpm pictures`; what stands on the tube there was drawn through the interface for programs. No mock-ups.
- The README is for whoever opens the page; everything a user looks up is in [`manual.md`](manual.md).
- The text and the name plate of the look reference came from another project. The text was replaced by that of the lab (`REFERENCE_TEXT`), and the plate is blank; metal, tube and light are as they were, so the measurements in section 3 still hold.

The purpose, as the owner put it on 2026-12-26 and 2026-12-27: a platform for terminal and retro games. What follows from it:

- It is tied to no game. Code and documents of the app know none; the example game lives in `sdk/` and could be taken out without a change of the app.
- A wish of a game becomes a part of the interface only if a quite different program would have use for it as well.
- The monitor is an extra for a game, never a condition: the documents show no way that leaves out other terminals.
- The terminal gives up nothing for it. Whoever plays in it also works in it, and goals 1 and 4 stand as they are.
- README, manual, `api.md`, `sdk/README.md` and `CONTRIBUTING.md` say so in their first lines; the README shows a game before it shows the panel.

Releases, 2026-12-27:

- APP-19: GitHub Actions builds them, not the owner's Mac: the repository is public, so its machines cost nothing, and everybody can see from what a release was made. The workflow only makes a draft, the owner publishes.
- Signed ad hoc, without a certificate of Apple. Without any signature of the whole app macOS would call a downloaded copy damaged. A certificate and notarization wait until people ask for them; until then the README says how to open the app.
- No hardened runtime: an ad hoc app with it cannot load Electron without an exception, and programs in the terminal would need an entitlement of ours for each thing that macOS asks about. It comes with a certificate, if there ever is one.
- The e2e tests stay on the owner's Mac. Tried on `macos-26` on 2026-12-27: WebGPU works there and the app draws, but of 625 tests 104 failed and 6 were skipped, in 27 minutes. The reasons that show most often are time (three cores; a limit of 5 ms was missed with 17) and a display on which the window has 14 rows instead of 18. A check that is red without a fault of the app would only teach everybody to look away. They run when code of the app changes, and before a release if it has.
- Only for Apple silicon, as nobody here can try the app on Intel.
- No update by itself: it needs a certificate.
- The client is on npm as `retro-term-sdk`, with a version and a tag (`sdk-v*`) of its own, by the wish of the owner. It changes rarely, and whoever writes a game should not get a new one with every release of the app. What the two have to agree on is the version of the protocol, which `hello` tells.
- The package holds the client, its types, README and licence. The examples stay in the repository, where they can be run as they are.
- The workflow only hands a version to npm; the owner approves it there. There is no token in the repository. The first version is published by hand, because npm sets up the trust in the settings of a package that exists.
