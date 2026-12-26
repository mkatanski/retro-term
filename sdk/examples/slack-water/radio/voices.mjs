// What is said on the radio: only text. In an answer {COURSE} and {SPEED} are what the ship will do.
// A remark tells nothing that could be of use to the player. None of them speaks of the echo without a name.

export const REMARK_LETTERS = 27

/** The five manners of the ships. */
export const MANNERS = {
  brisk: {
    answers: {
      speed: {
        STOP: ['STOPPING, AYE', 'STOP, AYE'],
        SLOW: ['SLOW, AYE', 'SLOWING, AYE'],
        HALF: ['HALF, AYE', 'HALF AHEAD, AYE'],
        FULL: ['FULL, AYE', 'FULL AHEAD, WITH PLEASURE'],
      },
      course: ['{COURSE}, AYE', 'COMING TO {COURSE}, AYE', 'STEERING {COURSE}'],
      both: ['{COURSE} AND {SPEED}, AYE'],
    },
    remarks: [
      'WHAT A SOUP TONIGHT', 'ALL WELL. COLD HANDS', 'KETTLE IS ON OVER HERE', 'COOK SAYS GOOD MORNING', 'THE MATE LOST AT CARDS',
      'GOOD VOICE YOU HAVE', 'WE ARE OUT OF BISCUITS', 'A NIGHT LIKE WOOL', 'NEVER LIKED THIS SHIFT', 'DECK IS WET. SPIRITS DRY',
    ],
  },
  oldHand: {
    answers: {
      speed: {
        STOP: ['STOPPING. WE HAVE TIME', 'STOP IT IS'],
        SLOW: ['SLOW. NO HURRY, STATION', 'SLOW IT IS'],
        HALF: ['HALF. AS IN THE OLD DAYS', 'HALF IT IS'],
        FULL: ['FULL. IF SHE LETS ME', 'FULL IT IS, STATION'],
      },
      course: ['{COURSE}. I KNOW THE WAY', '{COURSE} IT IS', 'EASY NOW. {COURSE}'],
      both: ['{COURSE} AND {SPEED} IT IS'],
    },
    remarks: [
      'MY FATHER KNEW THIS WATER', 'FORTY YEARS. SAME FOG', 'I KNEW THE ONE BEFORE YOU', 'EVEN THE GULLS SLEEP', 'MY TOBACCO IS DAMP AGAIN',
      'WE DID THIS BY EAR ONCE', 'THE SEA FORGETS NOBODY', 'A PIPE AND A BLANKET', 'THEY BUILT BETTER ONCE', 'MY KNEE DOES NOT LIKE IT',
    ],
  },
  worried: {
    answers: {
      speed: {
        STOP: ['STOPPING. WHAT IS IT?', 'STOP? STOPPING, STATION'],
        SLOW: ['SLOWING. IS THAT ENOUGH?', 'SLOW. IF YOU SAY SO'],
        HALF: ['HALF. ARE YOU SURE?', 'HALF, THEN. IF YOU THINK'],
        FULL: ['FULL? IN THIS? FULL, THEN', 'FULL. I HOPE YOU SEE US'],
      },
      course: ['{COURSE}. YOU ARE SURE?', '{COURSE}, YES. {COURSE}', 'TURNING TO {COURSE}. IS IT?'],
      both: ['{COURSE} AND {SPEED}. IS IT?'],
    },
    remarks: [
      'I HEAR BELLS. DO YOU?', 'SOMEBODY IS HUMMING', 'IS IT ALWAYS SO QUIET?', 'DID YOU SAY MY NAME?', 'THE DOG STAYS UNDER DECK',
      'ARE YOU STILL THERE?', 'I COUNTED THE CREW TWICE', 'PLEASE KEEP TALKING', 'THE LAMP KEEPS FLICKERING', 'MY WATCH IS TICKING LOUDLY',
    ],
  },
  formal: {
    answers: {
      speed: {
        STOP: ['STOPPING ENGINES, STATION', 'WE STOP AS ORDERED'],
        SLOW: ['REDUCING TO SLOW, STATION', 'SLOW AS ORDERED, STATION'],
        HALF: ['HALF AS ORDERED, STATION', 'ENGINE AT HALF, STATION'],
        FULL: ['FULL AS ORDERED, STATION', 'ENGINE AT FULL, STATION'],
      },
      course: ['STEERING {COURSE}, STATION', 'COURSE {COURSE}, STATION', '{COURSE} AS ORDERED'],
      both: ['{COURSE} AND {SPEED}, STATION'],
    },
    remarks: [
      'STATION, WE ARE STILL HERE', 'STATION, GOOD MORNING', 'FOR THE LOG, FOG AS BEFORE', 'THE CAPTAIN SENDS REGARDS', 'THE CREW IS IN GOOD ORDER',
      'WE THANK YOU, STATION', 'BREAKFAST IS AT SIX', 'OUR FLAG IS WET, STATION', 'OUR LOG IS UP TO DATE', 'WE HAVE WOUND THE CLOCKS',
    ],
  },
  tired: {
    answers: {
      speed: { STOP: ['STOP', 'STOPPING'], SLOW: ['SLOW', 'SLOW. FINE'], HALF: ['HALF', 'HALF. FINE'], FULL: ['FULL', 'FULL. FINE'] },
      course: ['{COURSE}', '{COURSE}. FINE', 'MM. {COURSE}'],
      both: ['{COURSE}. {SPEED}'],
    },
    remarks: [
      'IS THERE COFFEE ASHORE?', 'WHAT DAY IS IT?', 'I COULD SLEEP STANDING', 'SIX WEEKS AT SEA', 'MY BUNK IS CALLING', 'STILL DARK, THEN',
      'THE COOK GAVE UP', 'WAKE ME WHEN IT IS DAY', 'THE SAME SONG ALL NIGHT', 'THE COFFEE WENT COLD',
    ],
  },
}

/** What the first ship says that comes close to the echo without a name. */
export const SEES_NOTHING = 'WE SEE NOTHING THERE'

/** What the station writes down itself. */
export const NEWS = {
  contact: 'NEW CONTACT, {NAME}',
  leaving: '{NAME} CASTS OFF FOR {TO}',
  in: '{NAME} IS IN',
  out: '{NAME} IS OUT AND AWAY',
  strayed: '{NAME} HAS STRAYED',
  near: 'NEAR MISS, {SHIPS}',
  collision: '{SHIPS} HAVE COLLIDED',
  aground: '{NAME} IS AGROUND',
  horn: 'HORN. {COUNT} SHIPS STOP',
  hornForOne: 'HORN. 1 SHIP STOPS',
  silence: '* NO ANSWER',
}
