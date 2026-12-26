// The rules and the keys on one page. The game opens with it, and `--help` prints it.
import { COLLISION, EXIT, GENERATOR, HORN, NEAR, PILOTS, SMALLEST, TRACK, TURN } from '../harbour/rules.mjs'

export const HELP = [
  'ONE AT NIGHT, FOG. UNTIL 03:00 SHIPS CAN PASS THE MOUTH OF THE HARBOUR',
  'THEY DO NOT SEE EACH OTHER. YOU SEE THEM ALL, AND YOU HAVE THE RADIO',
  '',
  'EVERY SHIP HAS A GOAL OF ITS OWN. THE TABLE SAYS IT IN THE COLUMN "TO". ON THE',
  'RADAR CAPITALS ARE SHIPS, AND SMALL LETTERS ARE WHERE THEY WANT TO GO',
  `TO MOUTH    IT COMES IN: TO THE STATION +  WITHIN ${PILOTS} MILES, SLOW OR STOPPED`,
  `TO 090 k    K GOES OUT: OVER THE RIM AT k, ON BEARING 090, GIVE OR TAKE ${EXIT}`,
  'STRAYED     IT CROSSES THE RIM ANYWHERE ELSE',
  `INCIDENT    A SHIP ON A SHOAL #  OR TWO WITHIN ${COLLISION} MILES. THE THIRD ENDS IT`,
  `NEAR MISS   TWO WITHIN ${NEAR.toFixed(1)} MILES`,
  '',
  `K OR TAB    SELECTS A SHIP. THE MARKS : ARE ITS WAY IN THE NEXT ${TRACK} SWEEPS`,
  'ARROWS      LEFT, RIGHT: TURN IT BY 10 DEGREES. UP, DOWN: FASTER, SLOWER',
  '270 SLOW    COURSE AND SPEED, OR ONE OF THEM: STOP, SLOW, HALF, FULL',
  'K 270       FOR SHIP K. NORTH IS 000, EAST 090. K +20, K -20: STARBOARD, PORT',
  `HORN        STOPS ALL WITHIN ${HORN} MILES. READY WHEN THE GENERATOR IS BELOW ${GENERATOR.ready} %`,
  'PAUSE       OR SPACE. HELP IS THIS PAGE. QUIT AND CTRL+C GO HOME',
  '',
  `ORDERS ARE CARRIED OUT WHEN THE SWEEP ENDS. A SHIP TURNS ${TURN} DEGREES A SWEEP`,
]

/** In the middle of the rows from the state of the watch to the line of the order. */
export function drawHelp(page, { columns, rows }) {
  const top = 1 + Math.floor((rows - 4 - HELP.length) / 2)
  const left = Math.floor((columns - SMALLEST.columns) / 2)
  HELP.forEach((line, index) => page.put(top + index, left, line))
}
