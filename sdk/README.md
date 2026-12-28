# Retro-Term for Node

[Retro-Term](https://github.com/mkatanski/retro-term#readme) is a platform for terminal and retro games: a terminal in the shape of a monitor from 1979, which
a game can work. This is the client for that. A program in the terminal turns the knobs of the monitor it is shown on, lights
its lamps, takes over its keys and draws on it. In every other terminal the same program goes on without.

One file (`retro-term.mjs`) without dependencies, with types, for Node 20 or newer. What every call does, with all
fields and limits, is in [docs/api.md](https://github.com/mkatanski/retro-term/blob/main/docs/api.md).

```sh
npm install retro-term-sdk
```

```js
import { connect, isRetroTerm } from 'retro-term-sdk'

if (isRetroTerm()) {
  const monitor = await connect({ name: 'game' })

  await monitor.set({ phosphor: 'green', load: 0.9 })
  await monitor.keys({ 1: { legend: 'SCAN' } })
  monitor.on('key', ({ key, action }) => { if (action === 'press') void monitor.effect('glitch') })

  await monitor.show({
    id: 'load',
    area: { col: -41, row: 1, cols: 40, rows: 10 },
    elements: [{ type: 'chart', id: 'cpu', at: [0, 0], size: [40, 10], capacity: 60, min: 0, max: 100 }],
  })
  monitor.tell('scene.update', { id: 'load', push: { cpu: [42] } })

  await monitor.close()
}
```

Without npm, copy `retro-term.mjs` and `retro-term.d.mts` into your project. The client is under
[MIT](https://github.com/mkatanski/retro-term/blob/main/sdk/LICENSE), unlike the app, so that you may use it in a program of any kind.

It has a version of its own: the number grows when the client changes, not with each release of the app. An older client goes on
working with a newer app, as [the interface promises](https://github.com/mkatanski/retro-term/blob/main/docs/api.md#versions).

## What there is

| | |
|---|---|
| `isRetroTerm()` | Whether this program runs in Retro-Term |
| `connect({ name, keep })` | The monitor of the channel this program runs in. With `keep` what is set stays until the shell ends |
| `markPart(monitor)` | Behind `connect`, for a program that may run in tmux: scenes lie on its pane, whose first and last cell belong to the monitor from then on. Null when the monitor is too old for that |
| `monitor.state` | What is known of the monitor; events keep it up to date, also those that come before you listen |
| `get()` `set(values)` `effect(name)` `sound(name)` `lamps(lamps)` `keys(keys)` `osd(label, value)` | One for each call |
| `show(scene)` `update(update)` `remove(id)` `idle(on)` `release()` | |
| `call(method, params)` | The same by name, also for calls that are newer than this file |
| `tell(method, params)` | Without waiting for an answer, for updates many times a second. Never throws because the monitor has gone |
| `on(event, listener)` | `key`, `resize`, `shown`, `idle`, `values`, and `close` when the connection has ended. Returns a function that ends it |
| `close()` | Waits for the answers that are still to come, and gives everything back |

`tell` does not say either that a call was wrong. While you build use the methods with an answer: they reject, and the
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
Retro-Term. Ctrl+C ends each of them.

| | |
|---|---|
| `node examples/sonar.mjs` | Another sonar, with contacts on courses of their own. With `--idle` it replaces the process radar |
| `node examples/chart.mjs` | The load of the machine as an animated chart, in the corner of the terminal |
| `node examples/keys.mjs` | The five keys on the monitor get a meaning of their own |
| `python3 examples/hello.py` | The protocol without a library |
| `node examples/slack-water/main.mjs` | A whole game that uses most of the interface, and runs in any other terminal, too |

The first four show one thing each. The game shows how the parts come together in a program that has a life of its own, and
[its guide](https://github.com/mkatanski/retro-term/blob/main/sdk/examples/slack-water/README.md#the-monitor) says which file answers which question.

## Changing it

The types are written by hand. `src/main/api/sdk-types.test.ts` compares them with those of the app, so `pnpm typecheck`
fails when a call, a field or a value is missing here. `src/main/api/sdk.test.ts` runs the client and the examples
against a real socket, and `pnpm check:sdk` looks at the package as npm gives it to somebody.
