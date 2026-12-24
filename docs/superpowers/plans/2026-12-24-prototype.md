# retro-term Prototype Implementation Plan

> **For agentic workers:** each task below is owned by one agent in its own git worktree. Read docs/PRD.md, CLAUDE.md, this file's shared sections and your own task. Work test-first (superpowers:test-driven-development).

**Goal:** a working macOS terminal whose window is a worn, GPU-rendered CRT monitor that looks like docs/reference/target-look.png.

**Architecture:** main owns PTYs, settings and the window; the renderer parses VT data with @xterm/headless into a `CellGrid`, and a chain of WebGPU passes (text → phosphor → bloom → chassis → composite) turns it into light. Everything shared is a contract that already exists in the scaffold.

**Tech stack:** Electron 45, electron-vite 6, TypeScript 6 strict, node-pty 1.1, @xterm/headless 6, raw WebGPU/WGSL, Vitest 5, Playwright 1.66.

**Spec:** docs/PRD.md

## Global constraints

- The PRD's P0 requirements and acceptance criteria for your area are part of your task even where this plan does not repeat them. Put the requirement ID in test titles. Where the PRD and a contract file disagree, the contract file wins; report it.

- Contracts are fixed: `src/shared/{ipc,settings}.ts`, `src/renderer/contracts/*`, `src/renderer/chassis/layout.ts`, `src/renderer/gpu/{crt-geometry,frame-uniforms,phosphor,gpu-device}.ts`, `src/renderer/gpu/*.wgsl`. If one is wrong, report it; do not change it.
- Touch only files your task owns. Do not edit package.json, configs, CLAUDE.md or docs.
- No `any`, no eslint-disable (inline config is off), no logic in `index.ts`, no `console.log`.
- Shaders are `.wgsl` files imported with `?raw` and concatenated in TypeScript (`frame.wgsl` first).
- Time is always seconds on one clock and always passed in; modules never read the clock themselves, so tests control it.
- Commits: conventional style, no trailers and no attribution of any kind.

## DOM contract (used by e2e; the app must match it)

| What | How to find it | State |
|---|---|---|
| App root | `<html>` | `data-state` = `booting` / `running` / `powering-off` / `gpu-error`; `data-phosphor`, `data-effects` mirror the settings |
| Picture | `data-testid="crt"` canvas | |
| Screen text | `data-testid="terminal-mirror"`, role `log`, name "Terminal output" | one child `div` per visible row, right-trimmed |
| Keyboard sink | `data-testid="terminal-input"` textarea, name "Terminal input" | focused after start and after any chassis interaction |
| Screen surface | `data-testid="screen"` | transparent layer over the glass, takes mouse input |
| Knobs | role `slider`, names "Brightness", "Glow", "Interference" | `aria-valuenow` 0..100 |
| Phosphor buttons | radiogroup "Phosphor", role `radio`, names "Color", "Ice", "Green", "Amber" | `aria-checked` |
| Speaker | role `switch`, name "Sound" | `aria-checked` |
| LEDs | `data-testid="led-power"`, `led-activity`, `led-fault`; role `img`, names like "Power lamp: on", "Activity lamp: off", "Fault lamp: on" | `data-on` = `true` / `false` |
| On-screen display | `data-testid="osd"`, role `status` | text such as `BRIGHTNESS 70`; empty when hidden |
| Focus on the controls | Cmd+Shift+K moves focus to the first control, Tab cycles, Esc returns to the terminal | |
| Message instead of a picture | `data-testid="message"`, role `alert` | no GPU, or no shell could start |
| Test API | `window.retroTermTest` (contracts/test-api.ts), e2e mode only | |
| Window title | `document.title` | title set by the shell (OSC 0/2), else the shell name |

E2E mode (`RETRO_TERM_E2E=1`): window never shown, boot sequence off, clipboard kept in memory inside main (never touch the owner's real clipboard), randomness seeded.
`RETRO_TERM_NO_GPU=1` sets `AppInfo.simulateNoGpu`.
`RETRO_TERM_BOOT=1` turns the boot sequence back on for its own test.

## Task A: main process, PTY, preload

Owns `src/main/**`, `src/preload/**`.
- `main.ts` only wires. Window: frameless, transparent, no native shadow, resizable, min size `MIN_WINDOW`, default 1280x960 clamped to the work area, remembers bounds and corrects ones on a missing display. Secure web preferences, CSP-friendly loading, navigation and new windows blocked, permission requests denied, IPC senders checked.
- `pty/`: `PtyManager` over an injected spawn function. Login shell from `RETRO_TERM_SHELL`, else `$SHELL`, else /bin/zsh; bad paths fall back. `TERM=xterm-256color`, `COLORTERM=truecolor`, `TERM_PROGRAM=retro-term`, UTF-8 `LANG` when none is set. Output coalesced (flush at most every 4 ms or 64 KiB, never splitting a surrogate pair), paused above 512 Ki unacknowledged characters and resumed below 128 Ki. Sizes validated. All children killed on quit.
- `shell-integration/`: zsh ZDOTDIR shim and bash init file as `?raw` assets written to userData at start. Sources all of the user's own files, restores ZDOTDIR, emits OSC 133;A/B/C/D with exit code. Proven by tests that run real /bin/zsh and /bin/bash in a temp HOME.
- `settings/`: atomic JSON store (temp file + rename), survives missing and corrupt files, uses `sanitizeSettings`.
- `menu/`: application menu sending `MenuCommand`s with the PRD's shortcuts.
- Survive repeated GPU crashes: `app.disableDomainBlockingFor3DAPIs()` and the `disable-gpu-process-crash-limit` switch, otherwise WebGPU returns no adapter after the second crash.
- Clipboard behind an interface with system and in-memory versions.

## Task B: terminal core and input

Owns `src/renderer/terminal/**`, `src/renderer/input/**`.
Produces:
```ts
class TerminalSession {
  constructor(options: { cols: number; rows: number; scrollback?: number; now: () => number })
  readonly grid: CellGrid            // replaced on resize
  readonly cursor: CursorState
  readonly modes: { mouse: MouseMode; sgrMouse: boolean; bracketedPaste: boolean; applicationCursor: boolean; alternateScreen: boolean; focusEvents: boolean }
  write(data: string, parsed?: () => void): void
  resize(cols: number, rows: number): void
  sync(): boolean                    // once per frame; true when anything visible changed
  setFocused(focused: boolean): void
  scrollLines(lines: number): void
  scrollToBottom(): void
  clear(): void
  selectAll(): void
  readonly selection: Selection      // start/extend/word/line/clear/text
  setPreedit(text: string): void     // text in composition, drawn underlined at the cursor in the grid only
  onInput(listener: (data: string) => void): Unsubscribe     // everything that must go to the PTY
  onBell / onTitle / onCommandStart / onCommandFinished(listener: (exitCode: number) => void)
  dispose(): void
}
encodeKey(event: KeyLike, modes): string | null      // null = let the browser/menu handle it
encodeMouse(event: MouseLike, modes): string | null
encodePaste(text: string, bracketed: boolean): string
pointToCell(client: Point, layout: ChassisLayout, metrics: GridMetrics, curvature: number): { col: number; row: number } // clamped
attachInput(options: { textarea; surface; session; geometry: () => { layout; metrics; curvature }; onActivity: () => void }): { dispose(): void }
createMirror(element: HTMLElement): { update(session: TerminalSession): void }   // throttled by the caller
```

## Task C: text pass

Owns `src/renderer/gpu/text/**`, `src/renderer/lab/scenes/text*.ts`.
Font grid (measured in the font file): 1000 units per em, 80 units per font pixel, advance 400. So 12.5 font pixels per em and 5 across a cell: at `fontSize` CSS px the em is `12.5 * k` device px with a whole k. Accented capitals reach 800 units and ogonki -160 (measured), so Polish fits the row; anything taller must not be clipped.
Produces `createTextPass(device: GPUDevice, fontSize: number): Promise<TextPass>` and pure `computeGridMetrics(screen: Size, fontSize: number, dpr: number, scale: number): GridMetrics`.

## Task D: CRT passes

Owns `src/renderer/gpu/crt/**`, `src/renderer/lab/scenes/crt*.ts`.
Produces `createPhosphorPass(device)`, `createBloomPass(device)`, `createCompositePass(device, targetFormat)`.

## Task E: chassis pass

Owns `src/renderer/chassis/pass/**`, `src/renderer/lab/scenes/chassis*.ts`.
Produces `createChassisPass(device: GPUDevice): Promise<ChassisPass>`.

## Task F: behaviour: effects, sound, controls

Owns `src/renderer/effects/**`, `src/renderer/audio/**`, `src/renderer/chassis/controls/**`.
Produces:
```ts
createEffectsDirector(options: { reducedMotion: () => boolean; random: () => number }): {
  powerOn(t: number): void
  powerOff(t: number): void                  // done when isOff(t)
  isOff(t: number): boolean
  commandStarted(t: number): void
  commandFinished(t: number, exitCode: number): void
  bell(t: number): void
  activity(t: number, chars: number): void
  phosphorChanged(t: number): void
  signal(t: number, settings: Settings): SignalState
  leds(t: number): LedState
}
createOsd(): { show(label: string, value: number | string, t: number): void; text(t: number): string; apply(grid: CellGrid, t: number): CellGrid }
createBootSequence(info: { version: string; shell: string; cols: number; rows: number; gpu: string }): { readonly duration: number; textUntil(elapsed: number): string }
createAudioEngine(): { setEnabled(on: boolean): Promise<void>; keyClick(): void; bell(): void; relay(): void; powerDown(): void; dispose(): void }
mountControls(root: HTMLElement, handlers: { onKnob(id: 'brightness' | 'glow' | 'interference', value: number): void; onPhosphor(id: PhosphorId): void; onSound(on: boolean): void; onRelease(): void }): { update(layout: ChassisLayout, settings: Settings, leds: LedState): void; readonly visuals: ControlVisuals; dispose(): void }
```

## Task G: end-to-end tests, written first

Owns `e2e/**`. Written against the PRD and the DOM contract before the app exists; they go green in task H.

## Task H: integration

Owns `src/renderer/{app,gpu/renderer.ts,main.ts,index.html}` and any glue. Makes every e2e test pass without weakening it.

## Review focus

1. Polish letters typed with Option, and dead keys: must arrive as the letter, never as an escape sequence.
2. Pasting several lines: one bracketed paste when asked for, no line executed early.
3. `yes` or `cat` of a huge file: the window stays responsive and Ctrl+C stops it at once.
4. Resizing while output streams, and very small sizes: no crash, no stale picture.
5. GPU device lost or missing: a readable message, or a rebuilt device, never a dead transparent window.
