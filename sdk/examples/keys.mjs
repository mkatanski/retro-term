// The five keys on the monitor get a meaning of their own while this runs. Ctrl+C or the last key ends it.
import { run } from './run.mjs'

const PHOSPHORS = ['green', 'ice', 'p7', 'amber']

await run('keys', async (monitor, end) => {
  let [phosphor, load, isAlarm] = [-1, 0, false]

  const keys = {
    1: { legend: 'SCAN', press: () => Promise.all([monitor.effect('glitch'), monitor.sound('ping'), monitor.osd('SCANNING')]) },
    2: {
      legend: 'TUBE',
      press: () => {
        phosphor = (phosphor + 1) % PHOSPHORS.length
        return monitor.set({ phosphor: PHOSPHORS[phosphor] })
      },
    },
    3: {
      legend: 'LOAD',
      press: async () => {
        load = load >= 1 ? 0 : load + 0.25
        await monitor.set({ load })
        await monitor.keys({ 3: { legend: 'LOAD', light: load } })
        await monitor.osd('LOAD', load * 100)
      },
    },
    4: {
      legend: 'ALARM',
      press: async () => {
        isAlarm = !isAlarm
        await monitor.lamps({ fault: isAlarm ? 1 : null })
        await monitor.keys({ 4: { legend: 'ALARM', light: isAlarm ? 1 : 0 } })
      },
    },
    5: { legend: 'QUIT', press: async () => end() },
  }

  monitor.on('key', ({ key, action }) => {
    if (action !== 'press') return
    console.log(`key ${key}: ${keys[key].legend}`)
    keys[key].press().catch(end)
  })
  await monitor.keys(Object.fromEntries(Object.entries(keys).map(([number, { legend }]) => [number, { legend }])))
  console.log(`Press the keys on the monitor: ${Object.values(keys).map(({ legend }) => legend).join(', ')}`)
})
