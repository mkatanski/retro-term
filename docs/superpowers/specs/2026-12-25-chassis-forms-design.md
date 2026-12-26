# Chassis of a fixed size, compact monitor, full screen

Request of the owner, 2026-12-25: what lies around the tube must not change its size with the window; its size is a setting;
a compact version and a full-screen one show only the tube with its surround; in full screen the controls come out of the
edge when the mouse goes there. Full screen means a macOS space of its own, never a window that merely fills the desktop.

## What there was

`computeLayout(size)` derived one scale from the window (0.62 to 1.15), so knobs, keys, lamps, lettering and margins grew and
shrank with it. Full screen was the same housing, larger.

## Approaches

| | What | For | Against |
|---|---|---|---|
| A | The scale is a setting. Parts keep their size or are left out where there is no room | Does what was asked, one source of geometry | Needs a smallest window that depends on the setting |
| B | Parts keep their size, grilles and gaps stretch | Fewer parts go missing | The loudspeaker and the vents still change their size |
| C | The housing is drawn at one size and clipped by the window | Simple | Controls would be cut off |

A is built. For the controls in full screen: a second, small chassis (the *drawer*) drawn by the same pass and laid over the
picture. The alternative, sliding the whole picture up, would resize or crop the terminal.

## Decisions

**Size.** Setting `chassisSize`: 60, 75, 85, 100 (default), 115, 130, 150 percent. Everything that is not tube follows it and
nothing else: margins, surround, knobs, keys, lamps, lettering.

**No room.** A part has its full size or is not there. At the bottom the switches and the three knobs always stay; then the
keys, the lamps, the loudspeaker, in this order, as far as they fit; in the drawer the name plate comes after the keys. The vents go below 747 reference px. A part that is not
there has no size, is not drawn, and its widget is hidden. The menu and the settings screen hold everything they do.

**Smallest window.** The least tube is 588 x 340 pt of text, as before at 720 x 520: the settings screen needs that much. The
window is never smaller than that plus what surrounds it, so its minimum depends on size and form (802 x 631 at 100 %,
717 x 515 at 60 %). Main keeps to it, and makes a window larger that has become too small. Only on a display too small for
that is the chassis drawn smaller than the setting says.

**Compact.** Setting `compact`, command *Compact Monitor* (Cmd+Shift+M), in the menu with a tick. The window is the surround
and the tube. The tube stays where it is on the display: the window loses the housing around it and gets it back later, so
no shell hears of another size. A maximised window keeps its size, and the tube grows. The metal of the surround drags the
window, its border resizes it.

**Full screen.** Only main knows, from macOS itself (`isFullScreen`), and tells the page. No size of a window means it. The
surround has square outer corners and reaches the edges of the display.

**Drawer.** In full screen the pointer on the lower surround brings the controls out: the bottom of the housing with the name
plate among them, as wide as its parts, in the middle. It stays while the pointer is on it, a control is held, or the
keyboard is in it, and goes half a second later. Typing puts it away at once, until the pointer has left and come again. A
pointer with a button held does not open it: that is a selection. Slide 0.24 s out and 0.18 s in, none with effects `off` or reduced motion.
*Focus Controls* brings it out in full screen and in the compact monitor, where the mouse does not.

**Calls.** Where no lamp shows a call, the on-screen display says `CHANNEL 2 CALLS`: a number, never the text of the program.

## Parts

| Where | What |
|---|---|
| `chassis/layout.ts` | `computeLayout(window, form)`, `smallestWindow(form)`, `drawer` with a small layout of its own |
| `chassis/pass/` | one set of pipelines, several bodies; `drawer-pass.ts` lays the drawer over the chassis |
| `chassis/controls/` | widgets of absent parts hidden; the tray that moves with the drawer |
| `app/drawer.ts` | when it opens and closes: pure, time passed in |
| `app/view.ts` | form of the chassis from settings and full screen |
| `main/window/` | `window-form.ts` (minimum, peeling the housing off), `full-screen.ts` (what macOS says) |
| `shared/`, `panel/` | two settings, one command, two rows, their figure |

## Not done

The native transition itself cannot be run unseen; a double tells the page in e2e runs.
