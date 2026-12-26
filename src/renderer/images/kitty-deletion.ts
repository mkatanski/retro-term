import type { KittyControl } from './kitty-control'
import type { Anchor, Placed, PictureRequest } from './placed'

/** Where things are at the moment when the terminal gets to the command. */
export interface Whereabouts {
  readonly isOnScreen: (placed: Placed) => boolean
  /** Position of the cursor on the screen. */
  readonly cursor: () => { readonly col: number; readonly row: number }
  /** Line of the first row of the screen, counted from the top of the scrollback. */
  readonly firstLine: () => number
}

type Meant = (placed: Placed) => boolean
type MeantByName = (one: Pick<Anchor, 'request'>) => boolean

export interface Deletion {
  /** Pictures that have a place on the screen. */
  readonly places: Meant
  /** Virtual ones, which can only be told by the name of their picture. Null when they are not affected. */
  readonly names: MeantByName | null
}

/** All placements of these pictures, wherever they are. */
export function everywhere(isMeant: (request: PictureRequest) => boolean): Deletion {
  const names: MeantByName = ({ request }) => isMeant(request)
  return { places: names, names }
}

/** What a delete command means (IMG-13). `id`: the picture that it names. Null for a letter that means nothing here. */
export function deletionOf(control: KittyControl, id: number | null, { isOnScreen, cursor, firstLine }: Whereabouts): Deletion | null {
  const { target, placement, x, y, z } = control
  const atCol = ({ place, cols }: Placed, col: number): boolean => place !== null && col >= place.col && col < place.col + cols
  const atRow = (placed: Placed, row: number): boolean => {
    const line = placed.place === null ? Number.NaN : placed.place.line - firstLine()
    return isOnScreen(placed) && row >= line && row < line + placed.rows
  }
  const at = (placed: Placed, col: number, row: number): boolean => atCol(placed, col) && atRow(placed, row)
  const onScreen = (places: Meant): Deletion => ({ places, names: null })
  switch (target.toLowerCase()) {
    case 'a': return onScreen(isOnScreen)
    case 'i':
    case 'n': return everywhere(({ name }) => name?.image === id && (placement === 0 || name.placement === placement))
    case 'c': return onScreen((placed) => at(placed, cursor().col, cursor().row))
    case 'p': return onScreen((placed) => at(placed, x - 1, y - 1))
    case 'q': return onScreen((placed) => at(placed, x - 1, y - 1) && placed.request.z === z)
    case 'x': return onScreen((placed) => atCol(placed, x - 1) && isOnScreen(placed))
    case 'y': return onScreen((placed) => atRow(placed, y - 1))
    case 'z': return onScreen((placed) => placed.request.z === z && isOnScreen(placed))
    case 'r': return everywhere(({ name }) => name !== null && name.image >= x && name.image <= y)
    default: return null
  }
}
