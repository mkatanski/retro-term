import { isLinkTarget } from '@shared/links'

/** A link as OSC 8 announces it. */
export interface LinkRequest {
  /** Joins cells that lie apart, such as the rows of a link in a box. */
  readonly id?: string | undefined
  readonly uri: string
}

export interface StoredLink {
  readonly target: string
  /** All cells of this link belong together, wherever they are; without a name only those that touch do. */
  readonly isNamed: boolean
}

export const MAX_LINKS = 4096
/** The specification of OSC 8 asks terminals for no more. */
const MAX_NAME_LENGTH = 250

const encoder = new TextEncoder()
const decoder = new TextDecoder('utf-8', { ignoreBOM: true })

/**
 * A text of its own. What the parser hands out is a view into the whole sequence, which may be megabytes of something
 * else and would stay in memory as long as the view (NFR-09).
 */
const ownCopy = (text: string): string => decoder.decode(encoder.encode(text))

/**
 * Where the links of one terminal lead. The cells hold only the number of their link, so nothing has to be done when
 * they scroll, rewrap or go. A number whose target had to make room stands for no link, and never for another one.
 */
export class LinkStore {
  private readonly numbers = new Map<string, number>()
  /** The one that was announced longest ago comes first. */
  private readonly links = new Map<number, StoredLink & { readonly key: string }>()
  private last = 0

  get size(): number {
    return this.links.size
  }

  /** The number for the cells of this link, or 0 when it leads nowhere we would go. */
  add({ id = '', uri }: LinkRequest): number {
    if (!isLinkTarget(uri)) return 0
    const name = id.length > MAX_NAME_LENGTH ? '' : id
    const key = `${name}\0${uri}`
    const number = this.numbers.get(key) ?? this.last + 1
    const link = this.links.get(number) ?? { target: ownCopy(uri), isNamed: name !== '', key: ownCopy(key) }
    this.last = Math.max(this.last, number)
    // To the end of the line.
    this.links.delete(number)
    this.links.set(number, link)
    this.numbers.set(link.key, number)
    if (this.links.size > MAX_LINKS) this.forgetOldest()
    return number
  }

  get(number: number): StoredLink | null {
    const link = this.links.get(number)
    return link === undefined ? null : { target: link.target, isNamed: link.isNamed }
  }

  clear(): void {
    this.numbers.clear()
    this.links.clear()
  }

  private forgetOldest(): void {
    for (const [number, { key }] of this.links) {
      this.links.delete(number)
      this.numbers.delete(key)
      return
    }
  }
}
