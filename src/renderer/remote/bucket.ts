/** Lets so many through at once, and so many a second from then on. `now` counts seconds. */
export function createBucket({ most, perSecond }: { readonly most: number; readonly perSecond: number }, now: () => number): { take(): boolean } {
  let left = most
  let time = now()
  return {
    take() {
      const t = now()
      left = Math.min(most, left + (t - time) * perSecond)
      time = t
      if (left < 1) return false
      left -= 1
      return true
    },
  }
}
