// Every number of the game. Miles are nautical, and a sweep is a minute of the night.

/** How long a sweep of the radar takes, in ms, and how many times as long with --calm. */
export const SWEEP_MS = 4000
export const CALM = 2

/** Sweeps of a watch, which lasts from 01:00 to 03:00, and of an hour. */
export const WATCH = 120
export const HOUR = 60
/** In the last sweeps nobody new comes, so that everybody can still make it. */
export const LAST_CALL = 30

/** From the station to the rim of the radar. */
export const RIM = 12

/** The speeds of a ship by their number, and the miles that it sails in a sweep at each. */
export const SPEEDS = ['STOP', 'SLOW', 'HALF', 'FULL']
export const MILES = [0, 0.2, 0.4, 0.6]
export const SLOW = 1
export const HALF = 2
/** Degrees that a ship turns in a sweep. */
export const TURN = 15

/** Within this of the station the pilots take over. */
export const PILOTS = 0.5
/** From here on a ship that wants in should slow down. */
export const ARRIVING = 2
/** A ship leaves well if it crosses the rim within these degrees of its bearing. */
export const EXIT = 15

/** Two ships closer than this are an incident. */
export const COLLISION = 0.5
/** Closer than this they are a near miss. They have to be so far apart before there can be another. */
export const NEAR = 1
export const APART = 1.5
/** From this distance on the report shows no danger at all. */
export const FAR_APART = 3.5
/** The incident that ends the watch. */
export const RELIEVED = 3

/** So many sweeps ahead a warning looks. */
export const AHEAD = 5
/** So many sweeps ahead the radar shows the way of the selected ship. */
export const TRACK = 10

export const SHOALS = { count: 2, from: 3.5, to: 7.5, radius: [0.9, 1.1], apart: 4.5 }

export const TRAFFIC = {
  most: 8,
  /** Where the first ships are, in miles from the station. */
  start: [7, 10, RIM],
  /** Sweeps from one new ship to the next, in the first hour and in the second. */
  gaps: [[4, 7], [2, 4]],
  /** So many of them leave the harbour; the others want to come in. */
  leaving: 0.5,
  /** Degrees by which a new ship is off the right course. */
  astray: 30,
  /** Miles that have to be free around a ship that appears at the rim, that leaves the station, and between shoal and first ships. */
  roomAtRim: 3,
  roomAtStation: 1.2,
  roomAtShoal: 1.6,
}

/** Percent of the generator: at rest, for each ship, for the horn, how fast that goes down, and below what the horn is ready. */
export const GENERATOR = { idle: 20, ship: 3, horn: 50, falls: 5, ready: 50 }
/** Miles that the horn is heard. */
export const HORN = 4

/** The echo without a name: when it comes, how long it stays, how far from the station it would pass, and from where ships would see it. */
export const ECHO = { from: [20, 70], stays: [20, 35], past: [3, 6], sight: 2 }

/** What ships say of their own: so many sweeps apart, and how likely in each sweep after that. */
export const REMARKS = { pause: 8, chance: 0.25 }

/** The smallest window that has room for everything. */
export const SMALLEST = { columns: 80, rows: 24 }
