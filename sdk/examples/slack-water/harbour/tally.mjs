// What is counted for the report. It is made of what has happened, so the two cannot disagree.

export const NOTHING_YET = { names: [], handled: 0, strayed: [], near: 0, incidents: [], closest: null, approaches: [] }

/** The tally after one more sweep. `closest` are the two ships that came closest in it, or null. */
export function count(tally, events, closest, sweep) {
  const all = (type) => events.filter((event) => event.type === type)
  const isRecord = closest !== null && closest.miles < (tally.closest?.miles ?? Infinity)
  return {
    ...tally,
    handled: tally.handled + all('handled').length,
    strayed: [...tally.strayed, ...all('strayed').map(({ ship }) => ship.name)],
    near: tally.near + all('near').length,
    incidents: [...tally.incidents, ...all('incident').map(({ names, aground }) => ({ names, aground, sweep }))],
    closest: isRecord ? { ...closest, sweep } : tally.closest,
    approaches: [...tally.approaches, closest?.miles ?? Infinity],
  }
}
