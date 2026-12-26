/** Which entries are in view, and which of them is marked. */
export interface ListView {
  /** Index of the entry in the first row. */
  readonly first: number
  /** Index of the marked entry; -1 while the list is empty. */
  readonly marked: number
}

const within = (value: number, least: number, most: number): number => Math.max(least, Math.min(most, value))
const lastFirst = (count: number, room: number): number => Math.max(0, count - room)

/** A view that fits a list of this length: something is marked, that is in view, and no room below is wasted. */
export function viewOf({ first, marked }: ListView, count: number, room: number): ListView {
  if (count === 0) return { first: 0, marked: -1 }
  const mark = within(marked, 0, count - 1)
  return { first: within(within(first, mark - room + 1, mark), 0, lastFirst(count, room)), marked: mark }
}

/**
 * Moves the mark by a row, or by as many as there is room for. Held down, a key that leaves the view turns the page: the list
 * must not run through under the eyes (NFR-08).
 */
export function moveMark(view: ListView, by: number, count: number, room: number, isHeld: boolean): ListView {
  const marked = within(view.marked + by, 0, count - 1)
  if (Math.abs(by) > 1) return viewOf({ first: view.first + by, marked }, count, room)
  const isInView = marked >= view.first && marked < view.first + room
  const first = isInView || !isHeld ? view.first : by > 0 ? marked : marked - room + 1
  return viewOf({ first, marked }, count, room)
}

/** Moves the list below the mark, which goes along at the edge. */
export function scrollView(view: ListView, by: number, count: number, room: number): ListView {
  const first = within(view.first + by, 0, lastFirst(count, room))
  return viewOf({ first, marked: within(view.marked, first, first + room - 1) }, count, room)
}
