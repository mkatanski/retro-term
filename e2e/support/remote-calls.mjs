// Makes the same calls whichever way it finds the monitor, and prints what comes back.
import { followMonitor } from '../../sdk/retro-term.mjs'

const print = (text) => { process.stdout.write(`${text}\r\n`) }
const answer = (call) => call.then((result) => JSON.stringify(result), (error) => `${error.code} ${error.message}`)

process.stdin.setRawMode(true)
followMonitor({ name: 'calls' }, async (monitor) => {
  if (monitor === undefined) return
  const { cols, rows, shown, values } = await monitor.get()
  print(`state ${cols}x${rows} ${shown} ${Object.keys(values).length}`)
  const calls = [
    ['monitor.set', { brightness: 0.4, phosphor: 'p7' }], ['monitor.set', { brightness: 7 }], ['lamps.set', { fault: 1 }], ['scene.shwo'], ['hello', {}],
    ['scene.show', { id: 'zażółć 🙂', elements: [{ type: 'text', at: [1, 1], text: 'ąę 🙂' }] }], ['scene.update', { id: 'none' }], ['scene.show', { id: 'x', elements: [{ type: 'dot', at: [1] }] }],
    ['sound.play', { name: 'ping' }], ['release'],
  ]
  for (const [method, params] of calls) print(`${method} ${(await answer(monitor.call(method, params))).slice(0, 60)}`)
  await monitor.close()
  print('done')
  process.exit(0)
})
