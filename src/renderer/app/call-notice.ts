/** Where the chassis has no lamps to see, the on-screen display says which channel calls (CALL-07), never why (CALL-06). */
export interface CallNotice {
  /** `calling`: the numbers of the channels that call now. */
  look(calling: readonly number[], lampsCanBeSeen: boolean): void
}

export function createCallNotice(say: (text: string) => void): CallNotice {
  let known: readonly number[] = []
  return {
    look(calling, lampsCanBeSeen) {
      if (calling === known) return
      const fresh = calling.filter((number) => !known.includes(number)).sort((a, b) => a - b)
      known = calling
      if (lampsCanBeSeen || fresh.length === 0) return
      say(fresh.length === 1 ? `CHANNEL ${fresh.join('')} CALLS` : `CHANNELS ${fresh.join(' ')} CALL`)
    },
  }
}
