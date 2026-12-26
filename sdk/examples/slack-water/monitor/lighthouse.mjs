// What is shown while nobody plays?
//
// A scene with the place `idle` waits in place of the idle screen of the monitor. It is sent once, and `idle.set` brings it on
// the tube. The key that ends it goes nowhere else: beneath it stands the text of the pause, which says how to go on.

const LAMP = [50, 20]
/** Two beams, one to each side, so that it turns around the lamp in its middle. */
const BEAMS = [[-46, -4], [46, 4], [46, -4], [-46, 4]].map(([x, y]) => [LAMP[0] + x, LAMP[1] + y])

const LIGHTHOUSE = {
  id: 'lighthouse',
  place: 'idle',
  view: [100, 76],
  elements: [
    { type: 'polygon', id: 'beams', points: BEAMS, fill: 0.3, light: 0.3, spin: 24 },
    { type: 'polygon', id: 'roof', points: [[46, 16], [50, 11], [54, 16]], fill: 0.4 },
    { type: 'rect', id: 'lantern', at: [47, 16], size: [6, 8] },
    { type: 'circle', id: 'lamp', center: LAMP, radius: 1.6, fill: 1.4, light: 1.6 },
    { type: 'polygon', id: 'tower', points: [[46, 25], [54, 25], [57, 58], [43, 58]] },
    { type: 'polygon', id: 'band', points: [[45.1, 35], [54.9, 35], [55.8, 45], [44.2, 45]], fill: 0.3 },
    { type: 'line', id: 'rock', points: [[30, 62], [36, 58], [64, 58], [71, 62]] },
    { type: 'line', id: 'sea', points: [[4, 62], [96, 62]], light: 0.5 },
    { type: 'text', id: 'paused', at: [50, 69], text: 'PAUSED', align: 'center' },
  ],
}

/** Gives `show(view, places)`, which brings the lighthouse with a pause and takes it away with it. */
export function createLighthouse(monitor) {
  let wasPaused = false
  monitor.tell('scene.show', LIGHTHOUSE)

  return function show({ cover }, places) {
    const isPaused = cover === 'pause'
    if (isPaused === wasPaused) return
    wasPaused = isPaused
    // Who comes back from another channel, or has a window that is too small, should see at once what to do.
    if (!isPaused || (places.pause && monitor.state.shown)) monitor.tell('idle.set', { on: isPaused })
  }
}
