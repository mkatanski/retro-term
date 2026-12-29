# retro-term

A platform for terminal and retro games: a real macOS terminal (Electron) whose whole window is a worn 1979-style CRT monitor that a game can work through an interface. It holds the user's own login zsh/bash in a real PTY, drawn with raw WebGPU. vim, htop, tmux, ssh, less and Claude Code must work.

- Requirements: `docs/PRD.md` (IDs are stable; P0 = prototype, V2 to V5 = later versions, all done; P1 = later). What V5 has postponed, and which checks need a person: `docs/PRD-V5.md`. Programs on other machines work the monitor through their terminal (`docs/PRD-remote.md`): over ssh, with servers that are trusted, and in tmux on either side; since 0.2.0. Its conversation (4.1, and "Through the terminal" in `docs/api.md`) is a promise: what `hello;1` programs say and hear never changes.
- Plans and DOM contracts: `docs/superpowers/plans/2026-12-24-prototype.md`, then `2026-12-24-monitor-v2.md`, `2026-12-25-monitor-v3.md`, `2026-12-26-monitor-v5.md` (with measurements), `2026-12-27-remote-r1.md`, `2026-12-28-remote-r2.md`, `2026-12-28-remote-r3.md` (tmux) and `2026-12-28-remote-r4.md` (documents, 0.2.0). Forms of the chassis: `docs/superpowers/specs/2026-12-25-chassis-forms-design.md`. Settings screen: `docs/design/settings-screen.md`.
- For users: `README.md` (front door) and `docs/manual.md` (every control, shortcut and setting). Their style, the licence and the reasons: `docs/superpowers/specs/2026-12-26-public-docs-design.md`.
- Licence: PolyForm Shield 1.0.0, source-available, never called open source; `sdk/` is MIT, because people copy it into their programs. Nothing from `src/` may move into `sdk/` without the owner's word.
- Interface for programs: `docs/api.md` (tests keep it in step with the schema and with the conversation through the terminal), client library and examples in `sdk/`; `sdk/examples/far.py` is that conversation for other languages.
- Visual target: `docs/reference/target-look.png` ("similar", not a copy). No film or game names, logos, sounds or assets.
- Repo files are written in English. The owner wants no questions: decide, and record the decision (PRD section 10).

## Commands

```bash
pnpm install                  # postinstall repairs node-pty and fetches the Electron binary
pnpm dev                      # app with hot reload
pnpm build && pnpm start      # build to out/, run the built app
pnpm check                    # lint + typecheck + unit, in parallel
pnpm typecheck
pnpm lint
pnpm test                     # Vitest, src/**/*.test.ts and the example game in sdk/examples/slack-water
pnpm test src/renderer/chassis/layout.test.ts
pnpm build && pnpm test:e2e   # Playwright; it runs out/, so rebuild after every source change
pnpm test:e2e -g INPUT-10     # one test by title / requirement ID
pnpm shot chassis .lab/chassis.png 1283 861   # lab scene in a hidden window
pnpm pictures [name ...]      # after pnpm build: takes the pictures of README and manual anew, with the real app
pnpm dist                     # .app in release/, signed ad hoc, with the native addon
pnpm dist:zip                 # the same as a zip, as a release has it
pnpm check:app release/*.zip  # unpacks it, checks signature and parts, starts it hidden (APP-19)
pnpm check:sdk                # packs the client as npm gets it, installs it into an empty project, reads its types
pnpm try:remote               # the app with an sshd of its own on 127.0.0.1, and a game there, also in tmux on either side (shows a window: for the owner)
node scripts/build-native.mjs # after pnpm build: the addon alone, or e2e skips shared memory (IMG-12) and fails where a server is trusted (REMOTE-21)
```

macOS arm64/x64 only. pnpm 12, Electron 45 (Chrome 156, Node 24).

## Module map

| Path | Owns |
|---|---|
| `src/shared/` | IPC contract (`ipc.ts`), settings schema and sanitising (`settings.ts`), every command and its default shortcut (`commands.ts`), `accelerator.ts`; `api/`: schema of the interface for programs |
| `src/main/` | window, PTY sessions (batching, backpressure), shell integration, settings store, menu; `drop-down/`, `dock/`, `shortcuts/` (global key), `system/` (CPU load, processes); `api/` (socket, tokens, budgets; `stream-*.ts`: programs that come through their terminal, their secrets, permission and silence, and in tmux whether their pane is active and what has reached them; `hand-watch.ts`: which keys may have been orders to tmux), `servers/` (which program is in front, which server an ssh goes to and whether that is beyond doubt, the list of those that are trusted), `window/` (bounds, minimum, full screen), `shell/` (which shells there are, launch, whether a folder is there), `close/` (asks before a job is ended), `links/` (what may be opened), `channels/` (which channels come back after a restart), `secure-input/` (whether a password is read, the switch of macOS), `look-up/` (dictionary, Quick Look), `files/` (`follow-path.ts`), `pictures/` and `shared-memory/` (pictures that programs name), `scripting/` (AppleScript: event to order, who may give one), `native/` (loads the addon, null without it); `connect-window.ts` wires them to the page |
| `native/` | addon in Objective-C and C: Apple events and who sends them, shared memory, how a process was started (`started-as.m`); `testing/`: helpers of the tests. The dictionary is `build/Retro-Term.sdef` |
| `src/preload/` | typed `window.retroTerm` bridge, the renderer's only way out |
| `src/renderer/contracts/` | `CellGrid`, signal/LED state, pass interfaces |
| `src/renderer/terminal/` | `@xterm/headless` wrapper -> `CellGrid`, selection, text mirror |
| `src/renderer/channels/` | up to 8 shells, one tuned in: open, switch, activity, close and bring back |
| `src/renderer/calls/` | "done" and "waiting" signals: which command, notification or title calls, and when a call is answered |
| `src/renderer/images/` | iTerm2, sixel and kitty pictures: scanning, limits, decoding, line by line drawing, films, placements and placeholders |
| `src/renderer/api/` | what programs hold: values, lamps, keys, scenes, OSD; who wins, and how fast it may change |
| `src/renderer/remote/` | what programs say through their terminal on its way to main (`stream-gate.ts`), and the question whether they may work the monitor: when it is seen, its line, its keys, its buttons |
| `src/renderer/parts/` | the part of the screen that a program in tmux has: finds its two marks, and says when they are active, seen or gone |
| `src/renderer/scene/` | elements and widgets that programs draw, the sonar of the radar among them; `flash-guard.ts` holds back what would flash, `glow.ts` knows how bright a thing is on the tube |
| `src/renderer/links/`, `find/`, `look-up/` | addresses under the pointer; the search line and its matches; the word or file under the pointer |
| `src/renderer/copy/`, `palette/`, `progress/` | copy mode; the list of commands, channels and settings; the line of light that shows how far a program is |
| `src/renderer/panel/` | settings screen: `catalog/` (rows, words), `model/`, `draw/`, `figures/` |
| `src/renderer/radar/` | idle radar of the running processes |
| `src/renderer/input/` | key (old and kitty encoding), mouse and paste encoders, dropped paths, hidden textarea |
| `src/renderer/gpu/` | device, frame uniforms; passes: text -> pictures -> phosphor persistence and burn-in -> bloom -> composite |
| `src/renderer/chassis/` | `layout.ts`, procedural chassis pass (cached to a texture), the drawer with the controls where there is no housing, DOM controls |
| `src/renderer/effects/` | director (power, glitch, LEDs), boot sequence, OSD |
| `src/renderer/audio/` | WebAudio synth |
| `src/renderer/app/` | composition root (`app.ts`), who has the tube (`screens.ts`), channel switching (`tuner.ts`), the user's settings with what programs hold on top (`live-settings.ts`), the five keys (`buttons.ts`), when the drawer comes out (`drawer.ts`), what scripts have done (`scripted.ts`) |
| `src/renderer/lab/` | visual lab, one file per scene in `lab/scenes/` |
| `sdk/` | client library for Node without dependencies, types, examples; `examples/slack-water/`: a game in text (`docs/PRD-slack-water.md`, guide to the code in its `README.md`), every order goes through `give` in `game.mjs`, all numbers in `harbour/rules.mjs`; `monitor/` alone knows of Retro-Term and lays light over the text, which never changes for it; a folder knows only those beneath it (`main.test.mjs`); `testing/fairness.mjs` measures them, `testing/play.mjs` plays a watch in a PTY |
| `scripts/remote/` | an sshd for tests and for `pnpm try:remote`, and the small game on it, also in tmux |
| `scripts/pictures/` | the pictures of the documents: `programs/` draw on the tube through `sdk/`, `pictures.mjs` photographs and films it into `.github/assets/` and `docs/screenshots/` |
| `e2e/` | Playwright `_electron` tests |

- Contracts (`src/shared`, `renderer/contracts`, `chassis/layout.ts`, `gpu/{crt-geometry,frame-uniforms,phosphor,gpu-device}.ts`, `gpu/*.wgsl`) are shared by parallel work. With a file assignment, touch only your files and report a wrong contract instead of changing it.
- `computeLayout(size, form)` is the only source of geometry: shaders, DOM controls and mouse mapping all read it. `form` is the chassis size and one of `housing`, `compact`, `full-screen`. A part without room has no size: ask `isThere(part)`.
- Curvature exists twice, `gpu/crt-geometry.ts` and `.wgsl`. Change both together; mouse mapping depends on it.
- DOM controls are invisible accessible widgets over the drawn chassis. e2e finds them by the roles, names and `data-testid`s in the plan's DOM contract.
- xterm is parser and state only, never its renderer. Shaders are `.wgsl` imported with `?raw`, `frame.wgsl` concatenated first.

## Product invariants

- The platform is tied to no game: neither code nor documents of the app know one. A call of the interface has to be of use to a quite different program, too. `sdk/examples/slack-water` is an example, not the purpose.
- The monitor is an extra for a game, never a condition: what is recommended and shown in `sdk/` runs in every terminal.
- Option is not Meta: Option+letter types Polish characters (ą ć ę ł ń ó ś ź ż). Dead keys and IME go through the textarea. Only the user's own choice makes a side Alt (`optionAsAlt`, off).
- No key is taken from the shell, except one `y` while something is selected with the mouse, in view and not copied yet (SEL-06).
- AMBER (default), GREEN, ICE and P7 are strictly one phosphor (ANSI maps to intensity plus slight hue shift); COLOR shows true colour.
- Effects never delay input or PTY data. Effect level `off` means crisp text on a flat raster; `prefers-reduced-motion` forces no flicker, glitch or rolling.
- Sound is off by default.
- The chassis never changes its size with the window, only with the setting `chassisSize`. The minimum window is `smallestWindow(form)`.
- Full screen is what macOS reports (a space of its own), never a window that is as large as the display.
- Exactly one of boot log, terminal, settings and radar has the tube, the keys and the mouse. Output of all channels is parsed meanwhile. Find line, copy mode and palette lie over the terminal, one at a time.
- A closed channel lives on for 10 s (CHAN-09): what must reach every terminal goes through `bank.living`, not `bank.open`.
- Main stores number, shell and folder of a channel, never text, titles or commands (APP-18).
- Secure keyboard entry counts for the whole Mac: only `electron-secure-switch.ts` touches it, never a test (SEC-04).
- At most 3 flashes a second (NFR-08), whatever the user holds down: this covers channel steps, degauss, glitches, films, changed colours and scripts too. Light and red count each for itself. In scenes text, strokes and terminal are weighed on one scale, `scene/glow.ts`: it has to be that of the picture, and `pnpm shot scene-light` compares the two on all tubes.
- The text of a program's notification is shown nowhere, it only calls (CALL-06). What programs send is bounded in time and memory (NFR-09).
- Every setting and every command has a row on the settings screen; a new key of `Settings` without a row does not compile.
- What a program sets through the interface is held, never stored, and gone when the program is, however it ends. The user's hand wins. The settings screen shows and changes only what the user has set (`store.current`); everything else reads `settings.current`.
- No call of the interface may read the screen, the clipboard or other channels, or type into a shell (API-06).
- A program without a token gets the monitor only through a yes of the user, given to the program in front, and main alone decides that (`stream-channel.ts`). Before the yes nothing is answered but `hi`.
- tmux hands what is typed to its active pane. So main types for a program in tmux only while it knows that the pane of the program is the active one (`stream-pane.ts`), and the secret has two halves, one from the program and one typed, so that a neighbour who reads the second has nothing. With tmux on this Mac a yes belongs to the key of the program that has asked, never to the ssh or the channel, and there is no ALWAYS.
- The scenes of a program in tmux stay within its two marks (U+10EEED in its first and last cell, REMOTE-42). Where these cannot be found nothing of them is shown, however loud the program is.
- Trust is given to a server, never to a name: user, address and port as `ssh -G` says them, and only where ssh has compared the key of the host (`host-check.ts`, 4.3 of `PRD-remote.md`). What `ps` shows of its arguments is good for a name at best: beyond doubt are only those that the addon reads. It stands in `trusted-servers.json` alone and is looked up each time; the page can take a server off, never put one there.
- Nothing of ours may be typed into a shell that a shell could run (REMOTE-04), and nothing at all from the third second of silence on (REMOTE-32): whatever main writes to a PTY for programs goes through `encodeHi`, `encodeSay` or `encodeEnd`.
- A script can do no more: it never types, reads text or uses the clipboard (SCRIPT-02, SCRIPT-04). Orders from programs in our own channels, or of unclear origin, are refused, and a channel that may be busy is never closed without asking (SCRIPT-03).
- Links open with Cmd+click only, through main; what would run is shown in the Finder (LINK-04).
- Shell integration (zsh ZDOTDIR shim, bash `--init-file`, OSC 133 exit codes) must never break user config; on failure start a plain shell.

## Testing (TDD)

1. Write the failing unit test next to the module (`foo.test.ts`), requirement ID in the title.
2. Make it pass, refactor, run `pnpm check`.
3. User-visible behaviour also gets an e2e test: read the screen through `terminal-mirror` (role `log`), controls through roles; assert pixels only when the picture is the point.

- Pass time and randomness in; never read the clock or sleep in logic tests.
- Vitest runs in `node`; DOM tests need `// @vitest-environment jsdom`.
- e2e over ssh (`e2e/support/remote.ts`) runs `/usr/sbin/sshd` as this user on 127.0.0.1 with keys, HOME and ZDOTDIR of its own. It never touches `~/.ssh`.
- tmux in tests (`e2e/support/tmux.ts`) has a socket (`-S`) and a file (`-f`) of its own in the folder of the test: never the user's sessions, never `~/.tmux.conf`.
- e2e uses a temporary HOME and user-data dir, never the developer's files or real clipboard.
- Automated runs never show a window or steal focus. A hidden window (`show: false`, `backgroundThrottling: false`) still renders WebGPU and screenshots with alpha.

Test hooks (env, read by main only): `RETRO_TERM_E2E=1` (hidden window, boot off, in-memory clipboard, seeded randomness, `window.retroTermTest`), `RETRO_TERM_BOOT=1` (boot back on), `RETRO_TERM_USER_DATA` (settings dir), `RETRO_TERM_SHELL` (shell path), `RETRO_TERM_NO_GPU=1` (no adapter), `RETRO_TERM_LOAD=0..1` (pretended CPU load), `RETRO_TERM_TAKEN=<accelerator>` (macOS refuses this global key). In e2e the Dock, the global shortcut, the drop-down, full screen (`retroTermMain.fullScreen.set(true)`), the dialog before closing, the opening of links, the pop-up menu, the dictionary and Quick Look (`lookUp`), secure keyboard entry (`secureInput`) and Apple events (`appleEvents`) are doubles (`globalThis.retroTermMain`). No test sends an Apple event to a real app. `retroTermTest.passTime(seconds)` turns the clock of calls, radar and closed channels; start jobs with `startJob` first, since a command only counts once the app knows that it runs.

## Looking at visuals

```bash
pnpm shot device-check .lab/check.png             # sanity: lab, GPU and screenshot path work
pnpm shot '<scene>?phosphor=green' .lab/x.png     # options reach the scene as URL params
pnpm shot 'monitor?chassis=full-screen&drawer=1&size=1.3' .lab/x.png 1470 956   # housing (default), compact, full-screen; secure=1: the padlock
```

A scene is `src/renderer/lab/scenes/<name>.ts` default-exporting a `LabScene`. Open the PNG and compare it with the reference (1283x861). `pnpm shot scene-light .lab/x.png` fails when text, strokes or terminal colours are brighter or darker than the guard against flashes takes them for. After any shader or chassis change, look; passing tests do not show what it looks like. When the app looks different, take the pictures of the documents again (`pnpm pictures`); no picture there is made in any other way.

## Code rules (enforced by tooling)

- `index.ts` only re-exports; entry points are `main.ts` / `preload.ts`.
- No `any`. `noInlineConfig` is on, so `eslint-disable` comments do nothing: fix the types.
- `contextIsolation` + `sandbox` on, no `nodeIntegration`, strict CSP, no remote content; main validates every IPC sender and payload.
- TS is strict with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `erasableSyntaxOnly` (no enums or parameter properties).
- Aliases: `@shared/*` everywhere, `@renderer/*` in the renderer.

## Gotchas

- After two GPU process crashes Chromium blocks WebGPU for the app; main disables that limit (`disableDomainBlockingFor3DAPIs`, `disable-gpu-process-crash-limit`).
- VT323 has 12.5 font pixels per em (not 16): font sizes in `FONT_SIZES` are steps of 6.25 CSS px so letters stay sharp on a 2x display.
- In a git worktree, link the main checkout's `node_modules` instead of installing; Vite is configured to serve through the link.
- The app is signed ad hoc (`identity: '-'`) without the hardened runtime. With `identity: null` only the binary carries a signature that does not fit the bundle, and macOS calls a downloaded copy damaged.
- CI (`.github/workflows/`) checks each push; a tag `v*` makes a draft release of the app, `sdk-v*` hands the client to npm. They have versions of their own, and only the owner publishes either. electron-builder publishes by itself on a tag unless it gets `--publish never`.
- `posix_spawnp failed`: pnpm dropped the execute bit on node-pty's `spawn-helper`. Run `node scripts/postinstall.mjs`; it also runs Electron's `install.js` (Electron 45 does not download on install).
- pnpm 12 blocks dependency build scripts unless listed in `allowBuilds` in `pnpm-workspace.yaml`.
- TypeScript stays on 6.0.x: typescript-eslint 8 needs `< 6.1`.
- Finder-launched apps get a minimal PATH, so the shell must be a login shell.
- The preload is bundled as CJS (`preload.cjs`) with deps inlined, because of the sandbox.
- These files of `src/renderer/terminal/` reach into xterm (`_core`): `xterm-repairs`, `row-repairs`, `print-repairs`, `color-repairs`, `repeat-limit`, `cluster-limit`, `osc-links`, `capability-queries`, `erase-watch`, `history-length`, `placeholder`, `stream-reader`. So does the count of unread answers into node-pty (`_writeStream._writeQueue`). Check them all on every upgrade; the repairs can go once xterm has fixed #6196 and #6063 and moves markers rightly when long lines are wrapped anew in a full scrollback.
- xterm keeps its rows in a ring: with a full buffer `getLine(length)` is the first row again. Follow wrapped rows with `continuation()` only.
- A cap on output must count everything written: a repeated character brings its combining marks along.
- `radar.painted()` is called only after a frame was really drawn.
- `@xterm/headless` public `modes` lacks SGR mouse (1006) and cursor visibility (25): track them with parser handlers.
- macOS `/etc/zshrc` derives `HISTFILE` from `ZDOTDIR`; the zsh shim must not move the user's history.
- fish, nushell and elvish are not installed here, so their tests are skipped; whoever has them runs `every-shell.test.ts` and `other-shells.test.ts`.
- AppKit resizes 2 pt to either side of the window's border: the visible edge must be the border, without a margin.
- bash ignores `--init-file` in a login shell, so the init file sources `/etc/profile` and the login file itself.
- Main never touches a path that output has named with `fs.*Sync` or `realpath`: a server that is gone holds up all windows. Use `followPath`, or a process of its own (`shell/start-check.ts`).
- `textColor`, `backColor` and `readAround` need the palette of the session, since programs may set colours (OSC 4).
- Whatever closes the find line, copy mode or the palette calls `keys.drop()`, or a held key types into the shell.
- `ps` finds no program between two of a loop: whether a shell is at work, its marks (`Channel.isWorking`) or the modes of its terminal (`pty/at-prompt.ts`) tell.
- `native/sender.c` uses calls of macOS that are not documented; when they go, every script is refused. The dictionary is packed only with the addon: without our handlers the answers of Cocoa end Electron.
