// How do I make one thing be heard and seen?
//
// Each of these calls lasts for a moment, and nothing has to be undone. Whether there is sound at all, and how much the picture
// may move, is the user's choice: the monitor sees to it, and a call that comes to nothing is no mistake.
import { tenths } from '../harbour/ways.mjs'

/** By the type of the event, see `sweep` in harbour/world.mjs. What is not here is only told by the radio. */
const MOMENTS = {
  contact: { sound: 'ping' },
  leaving: { sound: 'ping' },
  order: { sound: 'relay' },
  warning: { sound: 'bell' },
  near: { effect: 'glitch' },
  incident: { sound: 'thump', effect: 'roll' },
  end: { sound: 'chime', effect: 'degauss' },
}

/** What stands still for minutes, like the rim of the radar, burns a ghost into the tube. The coil takes it away. */
export const GOODBYE = ['effect.play', { name: 'degauss' }]

/** As much as the text says: what will happen only for the most urgent warning, and who else is in danger. */
function onTheGlass({ kind, ships, miles, aground }, worst) {
  const who = ships.join(' AND ')
  if (kind !== worst.kind || who !== worst.ships.join(' AND ')) return ['osd.show', { label: `ALSO ${who}` }]
  const danger = kind === 'near' ? `${tenths(miles)} MILES` : 'COLLIDE'
  return ['osd.show', { label: who, value: aground ? 'RUNS AGROUND' : danger }]
}

/** The calls for what has happened in a sweep, as `[method, params]`. `warnings` are all of now, the most urgent first. */
export function momentsOf(events, [worst]) {
  const each = (what) => [...new Set(events.map(({ type }) => MOMENTS[type]?.[what]).filter(Boolean))]
  // The last one stays on the glass, so the most urgent comes last.
  const news = events.filter(({ type }) => type === 'warning').reverse()
  return [
    ...each('sound').map((name) => ['sound.play', { name }]),
    ...each('effect').map((name) => ['effect.play', { name }]),
    ...news.map((warning) => onTheGlass(warning, worst)),
  ]
}
