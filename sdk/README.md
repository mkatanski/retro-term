# Retro-Term for Node

A client for the interface of Retro-Term: a program in the terminal works the monitor it is shown on, and draws on it.
One file (`retro-term.mjs`) without dependencies, with types, for Node 20 or newer. What every call does, with all
fields and limits, is in [docs/api.md](../docs/api.md).

```js
import { connect, isRetroTerm } from './retro-term.mjs'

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

It is not published. Copy `retro-term.mjs` and `retro-term.d.mts` into your project, or add the folder as a dependency:
`"retro-term-sdk": "file:../retro-term/sdk"`. It is under [MIT](LICENSE), unlike the app, so that you may do that in a program
of any kind.

## What there is

| | |
|---|---|
| `isRetroTerm()` | Whether this program runs in Retro-Term |
| `connect({ name, keep })` | The monitor of the channel this program runs in. With `keep` what is set stays until the shell ends |
| `monitor.state` | What is known of the monitor; events keep it up to date, also those that come before you listen |
| `get()` `set(values)` `effect(name)` `sound(name)` `lamps(lamps)` `keys(keys)` `osd(label, value)` | One for each call |
| `show(scene)` `update(update)` `remove(id)` `idle(on)` `release()` | |
| `call(method, params)` | The same by name, also for calls that are newer than this file |
| `tell(method, params)` | Without waiting for an answer, for updates many times a second. Never throws because the monitor has gone |
| `on(event, listener)` | `key`, `resize`, `shown`, `idle`, `values`, and `close` when the connection has ended. Returns a function that ends it |
| `close()` | Waits for the answers that are still to come, and gives everything back |

`tell` does not say either that a call was wrong. While you build use the methods with an answer: they reject, and the
error says where the mistake is.

A connection keeps the program running until `close()`. What it set is given back in any case, even if it crashes.

## Errors

Calls reject with a `RetroTermError`. Its `code` is one of the numbers in docs/api.md, or

| `code` | |
|---|---|
| `'OUTSIDE'` | The program does not run in Retro-Term |
| `'UNREACHABLE'` | Nobody listens: programs are turned off in the settings, or the app has gone |
| `'CLOSED'` | The connection has ended. Also from `connect`, when what answers does not speak the protocol: then the client hangs up |
| `'TOO_LONG'` | A message of more than 256 KB, which was not sent |

## Examples

Run them in a channel of Retro-Term. Ctrl+C ends each of them.

| | |
|---|---|
| `node examples/sonar.mjs` | Another sonar, with contacts on courses of their own. With `--idle` it replaces the process radar |
| `node examples/chart.mjs` | The load of the machine as an animated chart, in the corner of the terminal |
| `node examples/keys.mjs` | The five keys on the monitor get a meaning of their own |
| `python3 examples/hello.py` | The protocol without a library |
| `node examples/slack-water/main.mjs` | A whole game that uses most of the interface, and runs in any other terminal, too |

The first four show one thing each. The game shows how the parts come together in a program that has a life of its own, and
[its guide](examples/slack-water/README.md#the-monitor) says which file answers which question.

## Changing it

The types are written by hand. `src/main/api/sdk-types.test.ts` compares them with those of the app, so `pnpm typecheck`
fails when a call, a field or a value is missing here. `src/main/api/sdk.test.ts` runs the client and the examples
against a real socket.
