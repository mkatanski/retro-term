/** The circle of a sonar. CSS px from the top-left corner of the screen, like GridMetrics. */
export interface Scope {
  readonly cx: number
  readonly cy: number
  readonly radius: number
  /** One reference px of the chassis: pens are multiples of it. */
  readonly unit: number
  /** There is a row above and below for the numbers of the bearings. */
  readonly bearings: boolean
}
