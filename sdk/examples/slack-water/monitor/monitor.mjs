// How do the parts come together? This is the way in, and the only file of this folder that the game knows.
//
// What goes in is the view of the game, which the text is made of, too, and what has happened in a sweep. What comes out are lines
// that could have been typed. So the game cannot tell whether there is a monitor, and the monitor can do nothing that a player
// at the keyboard could not do.
//
// In this folder `monitor` is the client of sdk/retro-term.mjs. `monitor.tell('scene.show', scene)` is its `monitor.show(scene)`
// without an answer. It never throws, also when the monitor has gone.
import { createChanges } from './changes.mjs'
import { reach } from './connect.mjs'
import { createHand } from './hand.mjs'
import { keysFor, lineFor } from './keys.mjs'
import { createLighthouse } from './lighthouse.mjs'
import { GOODBYE, momentsOf } from './moments.mjs'
import { dialScene, lampsFor, valuesFor } from './panel.mjs'
import { radarScene } from './radar.mjs'
import { reportScene } from './report.mjs'

/** Puts the game on a monitor that is there. `give(line)` takes an order, as if it had been typed. */
export function equip(monitor, give) {
  const tell = (method, params) => monitor.tell(method, params)
  const { set, scene } = createChanges(tell)
  const hold = createHand(monitor)
  const showLighthouse = createLighthouse(monitor)
  let view

  /** Another channel or the idle screen is on the tube: nobody sees the radar. The game goes on when the player says so. */
  function pauseIfHidden() {
    const { shown, idle } = monitor.state
    if ((!shown || idle) && view.cover === null) give('PAUSE')
  }
  monitor.on('shown', pauseIfHidden)
  monitor.on('idle', pauseIfHidden)
  monitor.on('key', ({ key, action }) => { if (action === 'press') give(lineFor(key, view)) })

  return {
    pauseIfHidden,
    /** `places` says where on the page the text of each part stands. What has no place there gets no light. */
    show(next, places) {
      view = next
      hold(valuesFor(view), view.world.sweep)
      set('lamps.set', lampsFor(view))
      set('keys.set', keysFor(view))
      scene('radar', places.radar && radarScene(view, places.radar))
      scene('dial', places.generator && dialScene(view, places.generator))
      scene('report', places.bars && reportScene(view, places.bars))
      showLighthouse(view, places)
    },
    /** Comes after `show`: what is said of a warning depends on what the text says of it. */
    play: (events) => { for (const [method, params] of momentsOf(events, view.world.warnings)) tell(method, params) },
    leave() {
      tell('idle.set', { on: false })
      tell(...GOODBYE)
    },
  }
}

/** The same whether there is a monitor or not. Without one, every function does nothing. `input` is what the player types. */
export function openMonitor({ give, env }) {
  let station
  let latest
  const { input, close } = reach((monitor) => {
    station = monitor && equip(monitor, give)
    // It may have taken a while, or come back: what is to be seen by now?
    station?.show(...latest)
    station?.pauseIfHidden()
  }, env)

  return {
    input,
    show(...page) {
      latest = page
      station?.show(...page)
    },
    play: (events) => station?.play(events),
    async close() {
      station?.leave()
      await close()
    },
  }
}
