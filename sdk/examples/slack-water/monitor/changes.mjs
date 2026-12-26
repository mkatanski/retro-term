// How do I send only what is new?
//
// Every part of this folder says all that should be there now, as often as it likes. Here it is remembered what the monitor
// knows already, and only the difference is sent. So a quiet sweep takes one or two calls.

const isSame = (one, other) => JSON.stringify(one) === JSON.stringify(other)

/** `tell(method, params)` sends a call. */
export function createChanges(tell) {
  const known = {}
  const scenes = {}

  /** For the calls that leave alone what they do not name, such as `lamps.set` and `keys.set`. */
  function set(method, fields) {
    const news = Object.entries(fields).filter(([name, value]) => !isSame(value, known[method]?.[name]))
    if (news.length > 0) tell(method, Object.fromEntries(news))
    known[method] = fields
  }

  /** A scene as it should be now, or undefined for none. Each of its elements needs an `id`. */
  function scene(id, wanted) {
    const before = scenes[id]
    scenes[id] = wanted
    if (wanted === undefined) {
      if (before !== undefined) tell('scene.remove', { id })
      return
    }
    const { elements, ...frame } = wanted
    const { elements: old = [], ...oldFrame } = before ?? {}
    if (!isSame(frame, oldFrame)) {
      tell('scene.show', { id, ...wanted })
      return
    }
    const news = elements.filter((element) => !old.some((one) => isSame(one, element)))
    const gone = old.map((one) => one.id).filter((name) => !elements.some((element) => element.id === name))
    if (news.length + gone.length > 0) tell('scene.update', { id, set: news, remove: gone })
  }

  return { set, scene }
}
