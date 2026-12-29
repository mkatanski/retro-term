# Retro-Term for Node

[Retro-Term](https://github.com/mkatanski/retro-term#readme) is a platform for terminal and retro games: a terminal in the shape of a monitor from 1979, which
a game can work. This is the client for that. A program in the terminal turns the knobs of the monitor it is shown on, lights
its lamps, takes over its keys and draws on it, also when it runs on a server and is played over ssh. In every other terminal the
same program goes on without.

One file (`retro-term.mjs`) without dependencies, with types, for Node 20 or newer. What every call does, with all
fields and limits, is in [docs/api.md](https://github.com/mkatanski/retro-term/blob/main/docs/api.md).

```sh
npm install retro-term-sdk
```

```js
import { followMonitor } from 'retro-term-sdk'

let monitor
const following = followMonitor({ name: 'game' }, (found) => {
  monitor = found // undefined when it has gone
  if (found) light(found).catch(() => undefined) // it may go in the middle of this
})

async function light(found) {
  await found.set({ phosphor: 'green', load: 0.9 })
  await found.keys({ 1: { legend: 'SCAN' } })
  found.on('key', ({ action }) => { if (action === 'press') found.tell('effect.play', { name: 'glitch' }) })
  await found.show({
    id: 'load',
    area: { col: -41, row: 1, cols: 40, rows: 10 },
    elements: [{ type: 'chart', id: 'cpu', at: [0, 0], size: [40, 10], capacity: 60, min: 0, max: 100 }],
  })
}

process.stdin.setRawMode(true)
console.log('The game goes on, with a monitor or without. q ends it.')
setInterval(() => { monitor?.tell('scene.update', { id: 'load', push: { cpu: [100 * Math.random()] } }) }, 500)

following.input.on('data', async (typed) => {
  if (String(typed) !== 'q') return
  await following.close()
  process.exit()
})
```

Without npm, copy `retro-term.mjs` and `retro-term.d.mts` into your project. The client is under
[MIT](https://github.com/mkatanski/retro-term/blob/main/sdk/LICENSE), unlike the app, so that you may use it in a program of any kind.

It has a version of its own: the number grows when the client changes, not with each release of the app. An older client goes on
working with a newer app, as [the interface promises](https://github.com/mkatanski/retro-term/blob/main/docs/api.md#versions).

## Wherever the player sits

`followMonitor(options, listener)` finds the monitor on this computer and at the other end of an ssh. On this computer it takes the
socket, and nobody is asked. On a server it asks through the terminal, and the player says yes or no on the monitor itself.
Everywhere else nothing happens, and nothing is to be seen. You write nothing about ssh, and the server needs nothing but your game.

- **The listener is called with a monitor each time there is one**, and with `undefined` when it has gone: the line was dead for a while, or
  the player has taken it back. A new one holds nothing. So write one function that shows everything as it should be now.
- **Read the keyboard from `input`, and nowhere else.** A monitor far away answers where the player types, and `input` is what is
  typed without that. It is a stream like `process.stdin`, and it is there without a monitor, too.
- **Turn raw mode on**, on `process.stdin` as always. Before that nobody is asked, since a shell could get the answer.
- **Leave with `await following.close()`** while raw mode is still on. When the program just ends, or crashes, all it held is given back as well. A
  program that has nothing more to do and does not call `process.exit()` ends without `close()` only when nobody asks any more, after five seconds.
- **Do not wait for a monitor.** Draw your first page, and then call `followMonitor`, which takes a few milliseconds. The player may take half a minute to say yes, or never do.
- **In tmux** it does by itself what is needed: it turns `allow-passthrough` on for its own pane, and puts it back. While there is a monitor the
  first and the last cell of the pane belong to it, so leave them blank. Better draw on the alternate screen there. If tmux runs on
  the side of the player, they need `set -g allow-passthrough on` in `~/.tmux.conf`, and the game asks for the monitor with the first key that they type.

After `monitor.close()` no other is looked for. `followMonitor` takes `env`, `stdin` and `stdout` as well, for a game server that has a stream for
each player. Both streams need `isTTY`, `stdin` also `isRaw`, and in tmux `stdout` has to have `columns`, `rows` and the event `resize`, as those of the
process have them. Of `env` only `TERM` is read then, for the player may have sent the rest.

A Retro-Term before 0.2.0 does not answer over ssh: there the game stays text. In tmux it gives no light either.

`connect` is for whoever has no keyboard, such as a script: it knows only the socket on this computer, and never writes to the terminal.

## What there is

| | |
|---|---|
| `followMonitor({ name }, listener)` | The monitor wherever it is, and each time it comes and goes. Gives `input`, what the player types, and `close()`. New in 0.2.0 |
| `isRetroTerm()` | Whether this program was started in Retro-Term on this computer. Over ssh it is always false: do not ask it before `followMonitor` |
| `connect({ name, keep })` | The monitor of the channel this program runs in. With `keep` what is set stays until the shell ends |
| `markPart(monitor)` | Behind `connect`, for a program that may run in tmux: scenes lie on its pane, whose first and last cell belong to the monitor from then on. Null when the monitor is too old for that. `followMonitor` does it by itself. Gives a function that takes the marks away: call it before you leave |
| `monitor.state` | What is known of the monitor; events keep it up to date, also those that come before you listen |
| `get()` `set(values)` `effect(name)` `sound(name)` `lamps(lamps)` `keys(keys)` `osd(label, value)` | One for each call |
| `show(scene)` `update(update)` `remove(id)` `idle(on)` `release()` | |
| `call(method, params)` | The same by name, also for calls that are newer than this file |
| `tell(method, params)` | Without waiting for an answer, for updates many times a second. Never throws because the monitor has gone |
| `on(event, listener)` | `key`, `resize`, `shown`, `idle`, `values`, and `close` when the connection has ended. Returns a function that ends it |
| `close()` | Waits for the answers that are still to come, and gives everything back |

**Catch what you call, or use `tell`.** When the monitor goes, the calls that still wait for an answer reject with `CLOSED`, and Node ends a program
with a rejection that nobody catches. `tell` never rejects and never throws for that. But it does not say either that a call was wrong. While you build use the methods with an answer: they reject, and the
error says where the mistake is.

A server that has one stream for each player gives `markPart` the stream and the `TERM` of that player: of the environment that
comes with a stream other than `process.stdout` nothing else is read, for the player may have sent it.

A connection keeps the program running until `close()`. What it set is given back in any case, even if it crashes.

## Errors

Calls reject with a `RetroTermError`. Its `code` is one of the numbers in docs/api.md, or

| `code` | |
|---|---|
| `'OUTSIDE'` | The program does not run in Retro-Term |
| `'UNREACHABLE'` | Nobody listens: programs are turned off in the settings, or the app has gone |
| `'CLOSED'` | The connection has ended, or more than 10,000 calls wait for an answer and this was the oldest. Also from `connect`, when what answers does not speak the protocol: then the client hangs up |
| `'TOO_LONG'` | A message of more than 256 KB, which was not sent |

## Examples

They are [in the repository](https://github.com/mkatanski/retro-term/tree/main/sdk/examples), not in the package. Clone it, go to `sdk/`, and run them in a channel of
Retro-Term. The last two work on a server as well, over ssh. Ctrl+C ends each of them.

| | |
|---|---|
| `node examples/sonar.mjs` | Another sonar, with contacts on courses of their own. With `--idle` it replaces the process radar |
| `node examples/chart.mjs` | The load of the machine as an animated chart, in the corner of the terminal |
| `node examples/keys.mjs` | The five keys on the monitor get a meaning of their own |
| `python3 examples/hello.py` | The protocol without a library |
| `python3 examples/far.py` | The conversation through the terminal without a library, for games on a server in other languages. Also in tmux |
| `node examples/slack-water/main.mjs` | A whole game that uses most of the interface, and runs in any other terminal, too |

The first five show one thing each. The game shows how the parts come together in a program that has a life of its own, and
[its guide](https://github.com/mkatanski/retro-term/blob/main/sdk/examples/slack-water/README.md#the-monitor) says which file answers which question.

## Changing it

The types are written by hand. `src/main/api/sdk-types.test.ts` compares them with those of the app, so `pnpm typecheck`
fails when a call, a field or a value is missing here. `src/main/api/sdk.test.ts` runs the client and the examples
against a real socket, and `pnpm check:sdk` looks at the package as npm gives it to somebody.
