/** What programs may ask for at most (NFR-09). docs/api.md names them all. */
export const API_LIMITS = {
  clients: 32,
  clientsPerChannel: 8,
  /** Of one line, the unit of the protocol. */
  lineBytes: 256 * 1024,
  /** Calls a client may make a second for as long as it likes, and at once. */
  callsPerSecond: 240,
  burst: 480,
  /** A longer line counts as several calls, one for each time this fits into it. */
  bytesPerCall: 4096,
  /** Answers and events a client has not read. It is let go when there are more. */
  unreadBytes: 1024 * 1024,
  /** Seconds a client may take to say hello. */
  greeting: 5,
  scenes: 8,
  elements: 512,
  /** Of all lines and polygons of a scene together. */
  points: 4096,
  echoes: 512,
  values: 1024,
  text: 256,
  id: 64,
  /** Of the name in hello, and of a label on the OSD. */
  name: 32,
} as const
