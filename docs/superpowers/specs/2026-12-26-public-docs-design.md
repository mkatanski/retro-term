# The public face of the repository: design

Status: 2026-12-26. The owner ordered the work ("choose the licence, design the style first, then write the documents, on a branch of its own") and wants no questions. Every choice below is the builder's call, with its reason, and has not been reviewed by the owner yet.

Changed on 2026-12-27 by the word of the owner: the README has to say what drives the app, a platform for terminal and retro games. So the first line, the header and "Why" are about games, and "For games" comes before the front panel. The terminal for daily work follows from it, not the other way round. Names of existing games are left out as before.

On the same day a release and CI stopped being non-goals: the repository is public now, so the machines of GitHub are free (PRD, APP-19).

## 1. Why

The repository becomes public. Someone who opens it has seconds to see what Retro-Term is, and minutes to find out whether it runs on their Mac, what they may do with the code, and how to help. Today's README is a good reference and a poor front door: it starts with a list of ten features, and its pictures weigh 9.5 MB.

The yardstick is the README of `bwenv`: one visual idea carried through everything (its padlock and pixel letters), a header, a line that says what it is, badges in the same colours, a recording, a diagram, short sections, and the details in `docs/`.

**Goals.** One idea that belongs to this project alone. Above the fold: what it is and what it looks like in use. A licence that people can understand in two sentences. Every fact checked against the code.

**Non-goals.** A website, a release, signing, a CI workflow (nothing here could check it without pushing, and macOS minutes of a private repository are billed).

**Anti-goals.** Mock-ups that promise more than the app does. Jokes in place of facts. Names from films or games. Headings that nobody can guess the meaning of.

## 2. The idea: every picture is the app

Three directions were weighed:

| Direction | For | Against |
|---|---|---|
| (a) Pixel art cards, as in bwenv | Proven, light | It is the look of bwenv. The app itself looks better than any card about it |
| (b) A printed manual of 1979: paper, ink, figures | Fits the story | Drawn beside the product, in a style the app does not have; cream paper is what everybody does |
| **(c) Every picture is the app itself** | True, and only this project can do it: programs can draw on the tube | The pictures have to be made with the app |

**(c)**. Retro-Term has an interface through which programs draw with the light of the tube. So the lettering in the header, the labels that explain the front panel and the diagram of how it works are programs that run in a channel and draw there. A photograph of the monitor is taken, and that is the picture. Nothing is drawn or generated elsewhere, and the README says so in one line. Three liberties are named in `CONTRIBUTING.md`: some windows are flatter or smaller than the app allows, the recording, which knows no transparency, is cut out along the edge of the monitor, and the server in the picture of the question has another name.

It also proves the claim that programs can work the monitor, before the reader gets to that section.

## 3. The style

**Object.** The monitor is the frame of every picture; there are no cards, borders or drop shadows beside it. Its corners are transparent, so it stands on the light and on the dark theme of GitHub alike.

**Colour comes from the tube.** Each figure has a phosphor of its own, so the five of them are shown by use: header AMBER (the default), panel AMBER, diagram ICE, programs GREEN, and the example game P7, which it chooses itself. Badges take the metal of the vents (`#2D2D26`) for the label and the amber of the text (`#F5C266`) for the value, both from PRD 3.2 and 3.3.

**Lettering.** The name is drawn as bands of four parallel strokes with round corners: a fashion in lettering of the seventies, and what a beam does best. It is made in `scripts/pictures/lettering.mjs`, not taken from a font. All other words in pictures are VT323, the font of the terminal.

**Text in pictures** is short, in capitals where it names a part, and never the only place where something is said: every picture has an `alt` that tells it all.

**Voice.** Plain, short, exact, with the dry calm of a manual for a machine. "The monitor", "the tube", "your shell". No exclamation marks, no superlatives, no "blazingly". What does not work is said in its own section, not in a footnote.

**Headings** are ordinary words (Install, Documentation, License), so that they can be found and linked to.

**Movement.** One recording, near the top. It has no more than one large change of light a second (NFR-08 allows three), and readers who asked their system for less motion get a still picture instead (`prefers-reduced-motion`).

## 4. Pictures

Made by `pnpm pictures [name ...]` (`scripts/pictures/`), in a hidden window with a temporary home folder, like the e2e tests. The programs in `scripts/pictures/programs/` use `sdk/`, so they are examples as well.

| Name | Shows | File |
|---|---|---|
| `header` | A wide monitor with the name on the tube | `.github/assets/header.webp` |
| `demo` | The recording: self test, a shell, a turn of the phosphor switch, the radar | `.github/assets/demo.webp`, `demo-still.webp` |
| `panel` | The monitor explains its own front: labels on the tube, each above its control | `.github/assets/panel.webp` |
| `phosphors` | The five tubes, each with its name | `.github/assets/phosphor-*.webp` |
| `sonar` | `sdk/examples/sonar.mjs` | `.github/assets/sonar.webp` |
| `slack-water` | The example game at its first warning, `sdk/examples/slack-water/` | `.github/assets/slack-water.webp` |
| `signal-path` | The way of a character from the shell to the glass, and what programs may touch | `.github/assets/signal-path.webp` |
| `settings`, `palette` | For the manual | `docs/screenshots/*.webp` |
| `question` | A game on a server asks for the monitor: Slack Water, over a real ssh. For the manual and the README | `docs/screenshots/question.webp` |
| `social-preview` | 1280 x 640, for the repository settings on GitHub | `.github/assets/social-preview.png` |

WebP, because a monitor in PNG has 2.4 MB and in WebP about 200 KB, without a difference to be seen. The recording has 4 MB. All pictures of the README together stay below 6 MB.

## 5. Documents

| File | For | Content |
|---|---|---|
| `README.md` | Whoever opens the page | What it is for, the recording, why, for games (what a game can do, the example, a start of one's own), the panel, phosphors, features, install, first keys, how it works, limits, documents |
| `docs/manual.md` | Users | Everything the old README had on controls, shortcuts, settings, channels, pictures, AppleScript, files |
| `CONTRIBUTING.md` | Contributors | Terms, setup, checks, rules that the tools enforce, tests, pictures, commits |
| `SECURITY.md` | Reporters | The private way, what counts, what does not |
| `LICENSE`, `sdk/LICENSE` | Everybody | Section 6 |
| `.github/ISSUE_TEMPLATE/`, `PULL_REQUEST_TEMPLATE.md` | Reporters, contributors | What is needed to act on it |
| `package.json`, `sdk/package.json` | Tools | `license`, `author`, `repository`, `bugs`, `homepage` |

No code of conduct: it needs an address to turn to, and only the owner can name one. No changelog: `docs/releases/` has the notes of each release.

## 6. Licence

| | At work, for free | Change and share | What it keeps back | |
|---|---|---|---|---|
| **PolyForm Shield 1.0.0** | yes | yes | Products that compete with Retro-Term | **chosen** |
| PolyForm Noncommercial 1.0.0 | no | yes, not commercially | All commercial use | A terminal is a tool for work. Nobody could use it in a job |
| Functional Source License | yes | yes | The same, for two years; then MIT or Apache | Gives everything away on a date, which the owner has not asked for |
| Elastic License 2.0 | yes | yes | Offering it as a hosted service | Nobody hosts a desktop terminal, so it keeps back nothing |

**PolyForm Shield 1.0.0**, word for word, with a `Required Notice` line. It is also the licence of the owner's other source-available project, so there is one set of terms to know. SPDX has no identifier for it, so `package.json` says `SEE LICENSE IN LICENSE`.

**`sdk/` is under MIT.** It is made to become a part of other people's programs, by npm or as a copy. Under Shield those programs would carry its terms with them, and free software could not use it at all. The client is worth nothing without the app, so nothing is lost.

**Contributions** come in under Apache 2.0, by opening a pull request, with no agreement to sign. The project can then ship them under its own licence, today and if that ever changes.

The words "open source" are not used for the app: the licence is not one by the definition of the OSI. The README says "source-available".
