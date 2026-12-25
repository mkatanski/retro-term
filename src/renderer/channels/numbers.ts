import { MAX_CHANNELS } from '@shared/commands'

/** All of these take the numbers of the open channels in ascending order. */
type Numbers = readonly number[]

const ALL: Numbers = Array.from({ length: MAX_CHANNELS }, (_, index) => index + 1)

export const isChannelNumber = (number: number): boolean => ALL.includes(number)

/** Null when all are in use. */
export const lowestFree = (open: Numbers): number | null => ALL.find((number) => !open.includes(number)) ?? null

/** The open channel to show when `closed` goes away; the lower one of two at the same distance. */
export const nearest = (open: Numbers, closed: number): number =>
  open.reduce((best, number) => (Math.abs(number - closed) < Math.abs(best - closed) ? number : best), open[0] ?? closed)

/** The open channel after or before `from`; behind the last one comes the first. */
export const next = (open: Numbers, from: number, direction: 1 | -1): number =>
  open[(open.indexOf(from) + direction + open.length) % open.length] ?? from
