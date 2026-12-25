/** Help lines by row id, at most 53 characters each (docs/design/settings-screen.md, section 9). */
export const HELP: Readonly<Record<string, string>> = {
  phosphor: 'Coating of the tube. Also the five square keys.',
  brightness: 'Strength of the beam. Also the knob marked BRT.',
  glow: 'Light that spreads in the glass. Also the knob GLOW.',
  interference: 'Snow and shaking lines. Also the knob marked INT.',
  effects: 'OFF gives flat, steady, crisp text.',
  fontSize: 'Size of the text in the terminal, not on this screen.',
  burnIn: 'How strongly a still picture stays in the phosphor.',
  glass: 'Dust, fingerprints and the reflection on the glass.',
  degauss: 'Shakes the stains out of the picture. Takes a moment.',
  bootSequence: 'The monitor tests itself when it is switched on.',
  loadReaction: 'Hum and picture follow how hard the Mac is working.',
  slowScan: 'Pictures appear line by line instead of at once.',
  idleMinutes: 'Shows the running processes when nothing happens.',
  radar: 'Closes this screen and shows the process radar.',
  sound: 'Every sound the monitor makes.',
  volume: 'Loudness of everything.',
  hum: 'Share of the mains hum in it.',
  keyClicks: 'A relay answers every key.',
  callAfter: 'Calls when a command ends that ran longer than this.',
  callPrograms: 'Programs may call too: bell, notice or a question.',
  callDock: 'A call also shows on the icon in the Dock.',
  'drop-down-key': 'Drops the monitor from the top edge, in any app.',
  'key-state': 'No key is set, so nothing drops down.',
  dropDownHides: 'The dropped monitor leaves when you use another app.',
  service: 'For a bug report. RETURN copies all the lines.',
  restore: 'Puts every setting and shortcut back. Asks first.',
  command: 'RETURN records a new shortcut for it.',
}

export const KEY_STATE_HELP = {
  ready: 'macOS gives this key to Retro-Term.',
  taken: 'Another app holds this key. Record a different one.',
  off: 'No key is set, so nothing drops down.',
} as const

export const RECORDER_HELP = 'No shortcut does anything while this one is asked for.'

export const IDLE_HELP = {
  effects: 'Shows nothing while EFFECTS is OFF.',
  sound: 'Not heard while SOUND is OFF.',
} as const

export const WORDS: Readonly<Record<string, readonly string[]>> = {
  phosphor: ['colour', 'color', 'theme'],
  brightness: ['contrast'],
  glow: ['bloom', 'blur'],
  interference: ['noise', 'snow', 'glitch'],
  effects: ['crt', 'curve', 'scanlines'],
  fontSize: ['font', 'zoom'],
  burnIn: ['ghost'],
  glass: ['dust', 'reflection'],
  degauss: ['coil'],
  bootSequence: ['start'],
  loadReaction: ['cpu'],
  slowScan: ['images', 'scan'],
  idleMinutes: ['idle', 'processes', 'screensaver'],
  callAfter: ['notify', 'done'],
  callPrograms: ['bell', 'claude'],
  callDock: ['badge'],
  'drop-down-key': ['global', 'hotkey'],
  restore: ['reset', 'default'],
}

/** How long a message stays in the help line, seconds. */
export const MESSAGE_SECONDS = 4
