# Contributing to Retro-Term

Thanks for wanting to help. Retro-Term is a platform for terminal and retro games, and it can only be one as long as it is a
good terminal. So the bar for a change is simple: the shell comes first. No effect may delay a key, hide text or
change what gets copied, and nothing that a program prints may do what its user has not asked for.

- **A bug or an idea:** open an [issue](https://github.com/mkatanski/retro-term/issues/new/choose).
- **A game or a program of yours lacks something:** open an [issue](https://github.com/mkatanski/retro-term/issues/new/choose),
  too, and say what it is for. The interface grows by what real programs need, as long as a quite different one could use it
  as well: "show a dial" passes, "show the danger of a collision" does not. No game gets a call of its own.
- **A security problem:** report it privately, see [SECURITY.md](SECURITY.md).
- **A bigger change:** open an issue first, so that we agree on the shape before you write it. What is not wanted is listed
  too: splits, several windows, themes, other systems than macOS ([docs/PRD.md](docs/PRD.md#2-goals-non-goals-anti-goals)).

Retro-Term is looked after by one person, in spare time. An answer can take a while.

## Contribution terms

By opening a pull request, you license your contribution under the
[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). There is no agreement to sign. It lets the project ship
your work under its own licenses, the [PolyForm Shield License 1.0.0](LICENSE) for the app and [MIT](sdk/LICENSE) for `sdk/`,
today and if they ever change.

## Setup

You need a Mac, Node.js 22.12 or newer and pnpm. The command line tools of Xcode are needed only for AppleScript,
pictures in shared memory, and servers that can be trusted (ALWAYS).

```sh
git clone https://github.com/mkatanski/retro-term.git
cd retro-term
pnpm install        # repairs node-pty and fetches the Electron binary
pnpm dev            # the app with hot reload
```

## Checks

```sh
pnpm check                      # types, lint and unit tests, in parallel
pnpm build && node scripts/build-native.mjs && pnpm test:e2e   # the real app, in hidden windows
pnpm test:e2e -g INPUT-10       # one test, by its title or the ID of a requirement
```

The e2e tests run what is in `out/`, so build after every change. They use a temporary home folder, never show a window, and
never touch your clipboard. Those that go through ssh start an sshd of their own on 127.0.0.1, and leave your `~/.ssh` alone. Tests for
programs that you have not installed, such as tmux, are skipped.

On GitHub every push runs `pnpm check`, packs the app and starts it once. The e2e tests do not run there: its machines are too
slow for tests that measure time, and their display is too small. Run them on your Mac when code of the app has changed,
and say in the pull request what you ran.

## Releases

The app and the client in `sdk/` are released apart from each other, each with a version of its own. The client changes rarely,
and what they have to agree on is the [version of the interface](docs/api.md#versions), not theirs.

**The app**

1. Set `version` in `package.json`, and describe the release in `docs/releases/v<version>.md`. One line for each
   paragraph: GitHub shows every line break there.
2. When that is on `main`, push the tag: `git tag v<version> && git push origin v<version>`.
3. The [workflow](.github/workflows/release.yml) checks everything, builds the app and makes a **draft** with the zip and its
   checksum. Nobody sees it until the maintainer publishes it.

`pnpm dist:zip` makes the same zip on your Mac, and `pnpm check:app release/*.zip` looks at it as somebody gets it. The app is
signed without a certificate of Apple (ad hoc), so macOS asks before it opens a downloaded one.

**The client**

1. Set `version` in `sdk/package.json`. `pnpm check:sdk` looks at the package as npm gives it to somebody.
2. When that is on `main`, push the tag: `git tag sdk-v<version> && git push origin sdk-v<version>`.
3. The [workflow](.github/workflows/release-sdk.yml) checks everything and hands the package to npm, where it waits. The
   maintainer approves it there with 2FA.

It makes no release on GitHub, so that the latest release there is always the app.

## Rules that the tools enforce

- No `any`, and no way around a lint rule: comments that switch one off do nothing here. Fix the type or the code.
- An `index.ts` only exports. Logic lives in files with names.
- The page has no Node. Its only way out is the typed bridge in `src/preload/`, and main checks everything that comes
  through it.

And some that only people can keep:

- `computeLayout` in `src/renderer/chassis/layout.ts` is the only place that knows where something is.
- The curvature of the glass exists twice, in TypeScript and in WGSL (`src/renderer/gpu/crt-geometry`). Change both.
- At most three flashes a second, all sources together. This cannot be turned off.
- A new setting or command gets a row on the settings screen; a new call of the interface gets its place in `docs/api.md`.
  Tests or types will tell you.
- No names, logos, fonts, sounds or pictures from films or games.

[CLAUDE.md](CLAUDE.md) has the map of the source, the invariants and the traps we have already fallen into. It is written
for coding agents and just as good for people.

## Tests first

1. Requirements are in [docs/PRD.md](docs/PRD.md) and have IDs that never change. A new behaviour gets one.
2. Write the failing unit test next to the module (`foo.test.ts`), with the ID in its title. Then make it pass.
3. What a user can see also gets an e2e test. It reads the screen through the text mirror and finds controls by their role.

Pass time and randomness in; a logic test never reads the clock or sleeps.

The app reads these variables. The tests set them, and some help by hand:

| Variable | |
|---|---|
| `RETRO_TERM_USER_DATA` | Folder for the settings |
| `RETRO_TERM_SHELL` | Path of the shell |
| `RETRO_TERM_NO_GPU=1` | As if there were no graphics adapter |
| `RETRO_TERM_E2E=1` | Test run: hidden window, no boot sequence, own clipboard, no sound, no Dock, no global shortcut |
| `RETRO_TERM_BOOT=1` | In a test run: with the boot sequence |
| `RETRO_TERM_LOAD=0.5` | In a test run: the load of the machine, 0 to 1 |
| `RETRO_TERM_TAKEN=Ctrl+Alt+T` | In a test run: a shortcut that another app holds |

## Looking at it

Passing tests do not show what it looks like. After a change to a shader or the chassis, take a picture of a scene from the
visual lab and compare it with [the reference](docs/reference/target-look.png):

```sh
pnpm shot chassis .lab/chassis.png 1283 861
pnpm shot 'monitor?phosphor=green' .lab/monitor.png
```

The scenes are in `src/renderer/lab/scenes/`.

## The pictures in the documents

All of them are the app itself, photographed in a hidden window. Nothing is drawn anywhere else, so when the app changes its
looks, take them again:

```sh
pnpm build && pnpm pictures              # all of them
pnpm build && pnpm pictures header demo  # only these
```

`slack-water` takes about two minutes, because the game is photographed at its own pace.

It needs Node.js 22.18 or newer, `cwebp` and `img2webp`, ImageMagick and ffmpeg (`brew install webp imagemagick ffmpeg`). What the tube shows is
drawn by the programs in `scripts/pictures/programs/`, through the same interface that everybody's programs use. Three things
are not as in daily use: some windows are smaller or flatter than the app would let you make them, the recording is cut
out along the edge of the monitor, and the server that asks in `question` has a made-up name in place of your own Mac's.

The style is described in [its design](docs/superpowers/specs/2026-12-26-public-docs-design.md).

## Commits and pull requests

Commit messages begin with a prefix and say in plain words what has changed:

- `feat:` a new behaviour, `fix:` a bug fix, `docs:` documentation, `test:` tests only, `chore:` tooling.
- Example: `fix: keep the selection when the window is resized`.

A pull request lands on `main` as one commit with its title as the subject.
