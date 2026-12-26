interface Named {
  readonly id: string
}

/** What was chosen last. It lives as long as the window: what somebody did is written down nowhere. */
export interface Recent {
  /** The last one first. */
  readonly ids: readonly string[]
  note(id: string): void
  /** The same things, those that were used last before all others. */
  first<Thing extends Named>(things: readonly Thing[]): Thing[]
}

export function createRecent(most: number): Recent {
  let ids: readonly string[] = []
  return {
    get ids() {
      return ids
    },
    note(id) {
      ids = [id, ...ids.filter((other) => other !== id)].slice(0, most)
    },
    first(things) {
      const used = ids.flatMap((id) => things.filter((thing) => thing.id === id))
      return [...used, ...things.filter(({ id }) => !ids.includes(id))]
    },
  }
}
