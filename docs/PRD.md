# retro-term: product requirements

Status: working baseline for the prototype, 2026-12-24. Look target: [`reference/target-look.png`](reference/target-look.png).
Priorities: **P0** = in the prototype, **P1** = later. IDs are stable: never renumber or reuse one.

## 1. Problem and vision

Terminal emulators are flat rectangles of text. CRT-styled ones usually put a filter over the text and stop there. The owner wants a terminal that feels like a physical object from a 1979 vision of the future, and is still the terminal they work in all day.

retro-term is a real macOS terminal emulator (Electron). The whole window **is** the monitor: a worn, cream-grey metal chassis around a recessed amber CRT, with knobs, lamps and buttons that work. Behind the glass runs the user's own login shell in a real PTY. The mood is that of Alien and Alien: Isolation, with no copied logos, names, sounds or assets.

**Target user.** A developer on a Mac (the owner first) who lives in zsh or bash, vim, tmux, ssh and Claude Code, types Polish, uses a Retina display, and wants the look without losing a working terminal.

## 2. Goals, non-goals, anti-goals

**Goals**

1. It is a real terminal: vim, htop, tmux, ssh, less and Claude Code work with no special setup.
2. A screenshot of the default window next to the reference reads as the same kind of object.
3. The monitor reacts: controls, lamps, screen and sound respond to what the user and the shell do.
4. Effects never cost input latency, PTY throughput or legibility, and can be turned off.
5. Regressions are caught by unit tests, Playwright e2e tests and lab screenshots.

**Platform:** macOS on arm64 and x64 only. Stack: Electron 45, TypeScript 6 strict, node-pty 1.1, `@xterm/headless` 6, WebGPU + WGSL.

**Non-goals for the prototype (P1 or never):** tabs, splits, multiple windows, ligatures, link clicking, Windows and Linux builds, themes beyond the four presets, plugins, signing and auto-update.

**Anti-goals**

- A film prop that only plays an animation: everything shown after the boot log comes from the real shell.
- A pixel copy of the reference or of any film or game property. Its name plate and its on-screen text must not appear in the product.
- An effect that hides text, delays a keystroke, or changes what gets copied.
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
| LEDs | right of the knobs; 3 at 26 px pitch, 10 px lens in a dark socket |
| Buttons | bottom centre; 4 squares of 32 x 29 px, 39 px pitch |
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
| APP-02 | P0 | Default 1280 x 960 pt clamped to the display's work area, minimum 720 x 520 pt, resizable. A 14 pt transparent rim holds the soft shadow. Chassis parts scale with it, 0.62 to 1.15 of the reference; the CRT takes the rest. Text is inset 36 pt x `scale` from the glass | At the unclamped default and DPR 2 the grid is at least 80 x 24 (about 103 x 23 at DPR 1). After a resize `stty size` equals the app's grid | U E |
| APP-03 | P0 | The chassis drags the window; the CRT and the controls do not | E: computed `app-region` is `drag` on bare metal, `no-drag` on glass and controls. M: real drags; synthetic events cannot move a window | E M |
| APP-04 | P0 | A native menu holds every command, with the shortcuts listed below the table | Each item exists with its shortcut and triggers the same action as the control | E |
| APP-05 | P0 | One window, one session. A second launch focuses the first | A second start with the same user-data directory exits and the first gets `second-instance` (real focus: M); runs with different `RETRO_TERM_USER_DATA` do not block each other | E M |
| APP-06 | P0 | Closing the window ends the session (SIGHUP, and SIGKILL after 1 s for a shell that ignores it or is stopped) and quits the app | 2 s after close the shell and its foreground job are gone. A `nohup` job and a tmux server survive | E |
| APP-07 | P0 | GPU trouble is survivable | After `retroTermTest.loseGpuDevice()`, and after the GPU process is killed (pid from `app.getAppMetrics()`), the same content is drawn again within 3 s and the shell never notices. With no adapter (`RETRO_TERM_NO_GPU=1`), or after 3 failed rebuilds, a readable, opaque DOM message offers Retry and Quit; the session stays alive | E |
| APP-08 | P0 | `pnpm dist` builds an unsigned `.app` in `release/` that works from Finder | Started from Finder, a Homebrew binary on the user's login PATH runs | M |
| APP-09 | P1 | Native full screen; zoom by double-clicking the top strip | The monitor fills the display and restores | M |
| APP-10 | P1 | Tabs and splits | To be specified | - |
| APP-11 | P1 | Ask before closing while a foreground job runs | With `sleep 100` running, Cmd+W asks first | E |

Shortcuts (builder's call): copy Cmd+C, paste Cmd+V, select all Cmd+A, clear Cmd+K (keeps the prompt, all its lines, and the command being typed), zoom Cmd+= / Cmd+- / Cmd+0, presets Cmd+1 to Cmd+4 in button order, effect level Cmd+Shift+E, sound Cmd+Shift+S, focus controls Cmd+Shift+K, minimise Cmd+M, close Cmd+W, quit Cmd+Q. Boot sequence has none.

Builder note, measured on Electron 45.8.2: after a second GPU process crash `requestAdapter()` returns null unless main calls `app.disableDomainBlockingFor3DAPIs()`; after a third it also needs the switch `disable-gpu-process-crash-limit`.

### 4.2 TERM: terminal emulation

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| TERM-01 | P0 | `@xterm/headless` parses and holds state; our code only reads snapshots | vim opens, edits and saves a file; less pages a file; tmux splits; htop, ssh and Claude Code draw correctly and take input. Tests skip a tool that is not installed | E M |
| TERM-02 | P0 | Attributes: bold, dim, italic, underline, strikethrough, inverse, hidden, and their combinations. Blink runs at 1 Hz, steady under reduced motion (builder's call) | Lab scene `attributes` shows each one distinctly in all four presets | U L |
| TERM-03 | P0 | Unicode 11 widths, combining marks, wide cells | `ł`, `é` as e + U+0301, `漢` and an emoji take 1, 1, 2 and 2 columns, and the cursor lands after them | U E |
| TERM-04 | P0 | 10,000 lines of scrollback. Output does not move a scrolled-up view; typing returns to the bottom | After `seq 1 12000` line 2,500 is reachable and line 100 is gone; a scrolled view stays put while output arrives | U E |
| TERM-05 | P0 | Alternate screen | Leaving vim or less restores the previous screen and scrollback exactly | E |
| TERM-06 | P0 | Cursor: block, bar, underline, hidden, blinking as the app asks; hollow when the window is not focused | DECSCUSR 1-6 and DECTCEM each change the drawn cursor; blur turns it hollow | U L |
| TERM-07 | P0 | Synchronized output (mode 2026) | No frame shows a half-applied update between begin and end; an unfinished one is released after 1 s | U |
| TERM-08 | P0 | Replies to queries go back to the PTY | `printf '\e[6n'` and a primary DA request each receive a valid answer. OSC 10 and 11 colour queries (unanswered by `@xterm/headless`) report the preset's text and raster colours | U E |
| TERM-09 | P0 | OSC 0/2 set the window title as plain text | Control characters are stripped and length is capped at 256 | U E |
| TERM-11 | P0 | Resizing, also while output streams. Long lines rewrap, the alternate screen does not. PTY resizes are sent at most every 50 ms and the final size always (builder's call) | Resizing 20 times during `seq 1 200000`, down to the minimum size, leaves the last 1,000 lines complete and in order, with `stty size` equal to the grid | U E |
| TERM-10 | P1 | Find in scrollback, OSC 8 links, OSC 52 clipboard write, kitty keyboard protocol, inline images | To be specified one by one | - |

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
| TEXT-07 | P1 | Ligatures | To be specified | - |

### 4.4 COLOR: phosphor presets

Starting values: amber is sampled from the finished picture, the rest are to be tuned in the lab. The tuned shader inputs live in `src/renderer/gpu/phosphor.ts`.

| Preset | Button | Text | Raster centre | Character |
|---|---|---|---|---|
| COLOR | 1 | `#E8DFCC` | `#1C1A16` | full ANSI colour on a neutral tube |
| ICE | 2 | `#CDE8FA` | `#12303F` | cold blue-white |
| GREEN | 3 | `#8DF7A0` | `#0B3A17` | classic green |
| AMBER | 4, default | `#F5C266` | `#5F2F0A` | the reference |

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| COLOR-01 | P0 | Four presets; a change redraws the whole screen, old content included | Within 100 ms the new preset is everywhere on the CRT, afterglow included: no trail keeps the old hue | U E L |
| COLOR-02 | P0 | In AMBER, GREEN and ICE everything on the CRT is one phosphor: ANSI, 256-colour and truecolor map to intensity with a slight hue shift | Hue of every mapped colour stays within 20 degrees of the preset text hue (OKLCH) unless its chroma is below 0.02. This also covers cursor, selection, OSD and emoji | U |
| COLOR-03 | P0 | Mapped colours stay distinguishable | Any two of ANSI 1-7 differ by at least 0.03 in OKLab; each bright variant is at least as luminous as its normal one | U |
| COLOR-04 | P0 | Text is always readable | Before CRT effects at default knobs: ANSI 1-7, 9-15 and default text reach 4.5:1 on the raster centre; ANSI 0, 8 and dim text 3:1; any ANSI pair with text colour different from background 3:1 (adjust the text per background) | U |
| COLOR-05 | P0 | COLOR shows the ANSI palette, 256 colours and truecolor as given; only the 16 ANSI colours are subject to COLOR-04 | A truecolor cell equals its requested sRGB value before CRT effects | U L |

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
| CHASSIS-01 | P0 | `computeLayout(size)` is pure and the only source of geometry for shaders, DOM controls and mouse mapping | For all sizes from 720 x 520 to 3840 x 2160 no two parts overlap (glass in recess excepted) and all stay inside the chassis | U |
| CHASSIS-02 | P0 | Procedural metal as in 3.2: warm to cold gradient, streaks, blotches, scratches, chips, chamfer | Area medians of scene `chassis` are within 24 per RGB channel of 3.2; the same seed gives the same image | L |
| CHASSIS-03 | P0 | Recess with raised lip, dark slope and cast shadow | Visible in scene `chassis`, dark levels as in 3.2 | L |
| CHASSIS-04 | P0 | Name plate reads RETRO-TERM | Legible at the default size; no other name appears anywhere | L |
| CHASSIS-05 | P0 | Vents, four screws with differing slot angles, speaker grille | Present, positioned as in 3.1 | L |
| CHASSIS-06 | P0 | The body is rendered once to a texture | It is redrawn only on a change of size or DPR; moving parts and lamps are drawn over it | U |

### 4.7 CTRL: knobs, buttons, lamps, grille

Controls are invisible DOM elements placed over the drawn ones. Knob values are shown and exposed as integers 0-100 and stored as 0-1. Defaults: BRIGHTNESS 65, GLOW 50, INTERFERENCE 25.

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| CTRL-01 | P0 | Knobs: vertical drag (200 pt = full range, up increases), wheel, arrow keys (5, with Shift 1), Home/End; double-click resets | Each way changes the value, the drawn pointer (270 degree sweep), the effect and the stored setting; values clamp at both ends | U E |
| CTRL-02 | P0 | Buttons select COLOR, ICE, GREEN, AMBER, left to right; the active one is lit | Exactly one is pressed at any time; AMBER on first start; the lit colour matches the preset | E L |
| CTRL-03 | P0 | Power LED: warm white while the session lives | Lit after power-on, off after the shell exits | E |
| CTRL-04 | P0 | Activity LED: cyan, follows PTY traffic | Lights within 100 ms of output, dark 500 ms after it stops, at most 3 full on-off changes a second | U E |
| CTRL-05 | P0 | Fault LED: red when the last command exited non-zero | `false` lights it, `true` clears it; an empty Enter or Ctrl+C at an empty prompt changes nothing | U E |
| CTRL-06 | P0 | Clicking the speaker grille toggles sound | Setting and pressed state flip; OSD shows SOUND ON or SOUND OFF | E |
| CTRL-07 | P0 | Using a control with the mouse does not take the keyboard from the shell | Text typed right after a knob drag or button click reaches the shell | E |

### 4.8 INPUT: keyboard, mouse, clipboard

| ID | P | Requirement | Acceptance criterion | V |
|---|---|---|---|---|
| INPUT-01 | P0 | xterm-compatible keys: arrows (normal and application mode), Home/End, PageUp/Down, Delete, F1-F12, Shift+Tab, Esc, Ctrl+letter, Ctrl+Space and Ctrl+[ \\ ] ^ _, modified arrows; Backspace sends 0x7F. Cmd+Left / Right / Backspace move to the line's start, its end, and delete to its start, as in every macOS text field: they send ^A / ^E / ^U. No other Cmd combination reaches the shell | A table-driven test covers every key and modifier listed | U |
| INPUT-02 | P0 | Option is not Meta: Option+letter types what the layout gives | With the Polish layout ą ć ę ł ń ó ś ź ż and their capitals reach the shell as UTF-8, with no ESC before them. E: CDP `Input.dispatchKeyEvent` with Alt, key and text `ą`; M: a real layout | U E M |
| INPUT-03 | P0 | Dead keys and IME go through a hidden textarea; text in composition is shown at the cursor | Option+e, then e, sends one `é`; a Japanese IME commits once, with no doubled characters; Enter, Backspace and arrows during composition do not reach the shell. E: CDP `Input.imeSetComposition`; M: real input | E M |
| INPUT-04 | P0 | Option+Left/Right send ESC b / ESC f, Option+Backspace sends ESC 0x7F, Option+Enter sends ESC CR | Word movement works in stock zsh; Option+Enter adds a line in Claude Code | U M |
| INPUT-05 | P0 | Selection: drag, double-click word (ends at blanks and `()[]{}'",;`), triple-click line; dragging past the edge scrolls. It stays on its text while output scrolls and is cleared when that text changes or the grid is resized (builder's call) | Selected text equals the text in the buffer; wrapped lines join; trailing blanks are dropped | U E |
| INPUT-06 | P0 | Cmd+C copies the selection; with none it does nothing | Clipboard is exact; Ctrl+C still sends 0x03 | E |
| INPUT-07 | P0 | Cmd+V pastes, bracketed when the app asked for it; line ends become CR; control characters except Tab and line ends are dropped. Without bracketed paste (`cat`, bash 3.2) lines run as they arrive (builder's call) | A paste of two lines at a zsh prompt runs nothing until Enter; an embedded `ESC [201~` cannot end the paste; 200 KB pasted into `cat > file` arrives whole | U E |
| INPUT-08 | P0 | Wheel: scrollback, or mouse reports in mouse mode, or arrow keys in the alternate screen. Trackpad deltas add up to one line per cell height | Checked at the prompt, in `vim` with `mouse=a`, and in `less` | U E |
| INPUT-09 | P0 | Mouse reporting: X10, normal, button and any-motion tracking, with SGR encoding, or the legacy one up to column 223 when 1006 is off. Shift+drag selects instead | A click in vim with `mouse=a` moves the cursor to the clicked cell | U E |
| INPUT-10 | P0 | Mouse positions pass through the same curvature function as the shader; outside the grid they clamp to the nearest cell | At full curvature a click on the drawn centre of all four corner cells and the middle cell hits that cell | U E |
| INPUT-11 | P0 | Focus reports (mode 1004) when asked | Blur and focus send `CSI O` and `CSI I` only while enabled | U |
| INPUT-13 | P0 | A held key repeats: the macOS accent popup is off for this app (`ApplePressAndHoldEnabled` = false) | Holding `l` in vim keeps moving the cursor | M |
| INPUT-12 | P1 | Drop a file to insert its quoted path; context menu | A path with spaces arrives quoted | E |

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
| FX-06 | P0 | OSD: a control change is shown by the CRT in block characters with name, bar and value | Appears within 50 ms, stays about 1.5 s after the last change, then fades; covers at most 3 rows; never enters the buffer or a copy | U E L |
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
| SHELL-01 | P0 | The user's own shell (`$SHELL`, else the account's shell, else `/bin/zsh`) in a real PTY, with a login environment, in the home directory | `tty` prints a device; PATH equals that of a login shell; `RETRO_TERM_SHELL` overrides; a missing path falls through to the next choice. Shells other than zsh and bash start plain, with no fault LED | U E |
| SHELL-02 | P0 | Environment: `TERM=xterm-256color`, `COLORTERM=truecolor`, `TERM_PROGRAM=retro-term`, a UTF-8 `LANG` if none is set | Values as listed; no `RETRO_TERM_*`, Electron or `npm_*` variable reaches the shell, nor `TMUX` / `TMUX_PANE` (tmux would refuse to nest) | U E |
| SHELL-03 | P0 | zsh integration through a ZDOTDIR shim, after which the user's own `.zshenv`, `.zprofile`, `.zshrc` and `.zlogin` have all run in that order and ZDOTDIR is restored | With a fixture home, aliases, prompt, history file and `$ZDOTDIR` equal those of plain zsh; the same for a home whose `.zshenv` moves ZDOTDIR | E |
| SHELL-04 | P0 | bash integration through `--init-file`, which reproduces the login file order. `logout` and `.bash_logout` work as in a login shell | Same check for bash, including the system bash 3.2; `$_`, `PIPESTATUS`, `set -e` and an exported `PROMPT_COMMAND` behave as in plain bash | U E |
| SHELL-05 | P0 | OSC 133 marks carry each command's exit code to the app | `false`, `true` and `(exit 3)` report 1, 0 and 3; only a command that ran (mark C seen) reports one; existing `precmd`, `PROMPT_COMMAND` and DEBUG traps still run | U E |
| SHELL-06 | P0 | Integration can never cost the user a shell | If the shim is unreadable or fails, a plain login shell starts. If no shell starts, or it exits non-zero within 2 s of its start, the CRT shows its output and the reason and waits for a key instead of closing (builder's call) | U E: `RETRO_TERM_SHELL` pointing at a script that prints and exits 1 |
| SHELL-07 | P0 | Output is batched, with backpressure | A 50 MB `cat` completes within 15 s with no gap between frames over 100 ms, unprocessed data stays under 2 MB, and Ctrl+C stops `yes` within 300 ms. Parsing does not depend on drawing: a build in a minimised window runs on | U E |
| SHELL-08 | P0 | UTF-8 split across chunks is reassembled | A multi-byte character cut at every possible point arrives intact; invalid bytes (`cat` of a binary) become U+FFFD | U |
| SHELL-09 | P1 | Working directory from OSC 7; jump between prompts | To be specified | - |

Builder notes. macOS `/etc/zshrc` sets `HISTFILE=${ZDOTDIR:-$HOME}/.zsh_history`, so a naive shim moves the user's history into the shim folder: SHELL-03 checks this. A shim with only `.zshenv` avoids this (tested): it restores ZDOTDIR, sources the user's `.zshenv` and adds the hooks; zsh reads all other files itself. bash ignores `--init-file` in a login shell, so the init file must itself source `/etc/profile` and the first of `.bash_profile`, `.bash_login`, `.profile`. bash before 4.4 has no PS0, and a DEBUG trap would spoil `$_` and `PIPESTATUS` for the user, so there mark C is sent together with D: the fault LED goes out when the next command ends, not when it starts.

zsh wraps a typed line with a sequence (return, erase line) by which xterm forgets that the two rows belong together. The app replaces it, so that such commands are copied and rewrapped whole.

### 4.12 SET: settings

Stored: preset, three knob values, effect level, sound, boot sequence, font size, window bounds (kept by main, outside the shared schema).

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
| A11Y-02 | P0 | Controls are real widgets with names: sliders Brightness, Glow, Interference; radio group Phosphor with Color, Ice, Green, Amber; switch Sound | Found by role and name; value and checked state are correct | E |
| A11Y-03 | P0 | Controls work without a mouse. Cmd+Shift+K moves focus to them, Tab cycles, Esc returns to the terminal; Tab in the terminal belongs to the shell | A keyboard-only test changes every control; at every stop the focus shows as a ring with a contrast of 3:1 (builder's call) | E |
| A11Y-04 | P0 | LED state is available as text | Each LED is a `role=img` named `Power lamp: on`, `Activity lamp: off`, `Fault lamp: on` and so on (builder's call), not colour alone | E |
| A11Y-05 | P1 | VoiceOver reads new output well | Reviewed with VoiceOver | M |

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
| NFR-08 | P0 | Photosensitivity | Never more than 3 flashes in any second, all our sources combined (bell, glitch, fresh text, flicker, activity LED); no saturated red full-screen flash. A flash is a pair of opposing changes in relative luminance of 10 % or more of the maximum (WCAG 2.3.1) | U E |
| NFR-09 | P0 | Untrusted output | No escape sequence can run a command, read the clipboard or change a setting, or keep the app busy: repeat counts above 10,000 are ignored | U E |
| NFR-10 | P0 | Code rules | `pnpm check` passes: no `any`, no logic in `index.ts`, no inline eslint-disable | - |

## 6. Verification

| Way | Tool | Used for |
|---|---|---|
| Unit | `pnpm test` | Pure logic: layout, curvature, colour mapping, encoders, settings, effect timing, shell arguments. Time is injected, never slept on |
| e2e | `pnpm build && pnpm test:e2e` | The real app with a real shell. Reads the screen through the text mirror and controls through roles; pixels only where the picture is the point |
| Visual lab | `pnpm shot <scene> <out.png> [w] [h]` | Fixed scenes with seeded noise. Sampled luminance and colour are asserted; overall likeness is judged against the reference |
| Manual | Checklist before a milestone closes | Finder start, HDR, Polish layout, IME, sound, ssh, Claude Code |

- Test-first: each requirement gets a failing test before code. Its ID is in the test title, so `pnpm test:e2e -g INPUT-10` works.
- `RETRO_TERM_E2E=1` keeps the window hidden, turns the boot sequence off, freezes time-based noise and keeps the clipboard in memory. `RETRO_TERM_BOOT=1` turns the boot sequence back on, `RETRO_TERM_NO_GPU=1` hides the GPU. Noise, flicker and "identical frames" are tested in the lab with running time.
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

M2 and M3 can run in parallel once `computeLayout`, the settings schema and the frame uniforms are fixed.

## 9. Risks

| # | Risk | Response |
|---|---|---|
| R1 | **VT323 has no 16 px grid.** Measured in `@fontsource/vt323` 5.3.1: 1000 units per em, advance 400, pixels of 80 units, so 12.5 font pixels per em. At multiples of 16 px letter edges would be soft or uneven | Settled: TEXT-01 and TEXT-05 use steps of 12.5 device px (25, 37.5, 50 px give cells of 10, 15, 20 px and whole pixel rows). At DPR 1 only every second size is distinct |
| R2 | Transparent frameless windows may resize or cast shadows badly on macOS | Test APP-01 to APP-03 by hand in M0; draw the shadow ourselves if needed |
| R3 | The shell shim breaks someone's config | Fixture homes for zsh and bash, the fallback in SHELL-06, no writes to user files |
| R4 | Effects make text tiring to read | Contrast floors (COLOR-04), low default INTERFERENCE, `subtle` and `off` |
| R5 | Continuous animation drains the battery | NFR-03 idle cap; no frames while hidden |
| R6 | Screenshot tests are flaky across GPUs and macOS versions | Assert sampled ranges, not exact images; freeze noise and time |
| R7 | node-pty or Electron binaries missing after install (helper without its execute bit, blocked build scripts) | `scripts/postinstall.mjs` repairs both; the M0 smoke test spawns a real shell |
| R8 | Too close to a film or game property | No borrowed names, logos, fonts or sounds; review boot log and name plate text |

## 10. Decisions made in this document

Not in the owner's brief; decided here so that builders need not ask. Change them by editing this file.

- APP-02: default window 1280 x 960 pt, minimum 720 x 520 pt.
- "(builder's call)": settled in the engineering review.
- CTRL-01: knob defaults 65 / 50 / 25. The third knob in the reference points almost to its maximum; as INTERFERENCE that would be unreadable.
- FX-01, FX-03, FX-04: the key that skips the boot log still reaches the shell; Ctrl+C and Ctrl+Z light the fault LED without a glitch; the bell flash stays at every effect level.
- 4.9, FX-08: what `subtle` contains, the reduced-motion fades and the steady cursor.
- INPUT-01: Cmd with Left, Right and Backspace edits the line, because that is what these keys do everywhere else on a Mac.
- INPUT-04, A11Y-03: Option with arrows, Backspace and Enter sends the usual macOS terminal sequences; Cmd+Shift+K moves keyboard focus to the controls.
- A user data folder that cannot be written stops the start with a message that names it.
- TEXT-01: font steps of 12.5 device px, not the brief's 16 (R1).
- 4.4, TERM-10: start colours for COLOR, ICE and GREEN; OSC 52 clipboard access is left out for safety.
