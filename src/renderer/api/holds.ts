export interface Held<Value> {
  readonly client: number
  readonly value: Value
}

/** Null gives a value back; those left out stay as they are. */
export type HoldPatch<Values> = { readonly [Name in keyof Values]?: Values[Name] | null }

/**
 * What several clients hold, by name. Of each name the value that was set last counts; when its client gives it back,
 * the one before it does (API-04).
 */
export interface Holds<Values extends object> {
  set(client: number, patch: HoldPatch<Values>): void
  /** The one that counts. */
  get<Name extends keyof Values>(name: Name): Held<Values[Name]> | undefined
  /** Those that somebody holds. */
  readonly names: readonly (keyof Values)[]
  /** Takes a value from everybody. */
  drop(name: keyof Values): void
  release(client: number): void
}

export function createHolds<Values extends object>(names: readonly (keyof Values)[]): Holds<Values> {
  /** The last one of each list counts. */
  const held: { [Name in keyof Values]?: readonly Held<Values[Name]>[] } = {}

  const put = <Name extends keyof Values>(name: Name, client: number, value: Values[Name] | null | undefined): void => {
    if (value === undefined) return
    const others = (held[name] ?? []).filter((one) => one.client !== client)
    held[name] = value === null ? others : [...others, { client, value }]
  }

  return {
    set(client, patch) {
      for (const name of names) put(name, client, patch[name])
    },
    get: (name) => held[name]?.at(-1),
    get names() {
      return names.filter((name) => (held[name]?.length ?? 0) > 0)
    },
    drop(name) {
      held[name] = []
    },
    release(client) {
      for (const name of names) put(name, client, null)
    },
  }
}
