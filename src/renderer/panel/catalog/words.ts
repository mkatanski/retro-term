/** Help lines by row id, at most 53 characters each (docs/design/settings-screen.md, section 9). */
export const HELP: Readonly<Record<string, string>> = {
  phosphor: 'Coating of the tube. Also the switch marked PHOSPHOR.',
  brightness: 'Strength of the beam. Also the knob marked BRT.',
  glow: 'Light that spreads in the glass. Also the knob GLOW.',
  interference: 'Snow and shaking lines. Also the knob marked INT.',
  effects: 'OFF gives flat, steady, crisp text.',
  fontSize: 'Size of the text in the terminal, not on this screen.',
  ligatures: 'Draws arrows like -> and signs like != as one sign.',
  burnIn: 'How strongly a still picture stays in the phosphor.',
  glass: 'Dust, fingerprints and the reflection on the glass.',
  degauss: 'Shakes the stains out of the picture. Takes a moment.',
  bootSequence: 'The monitor tests itself when it is switched on.',
  loadReaction: 'Hum and picture follow how hard the Mac is working.',
  slowScan: 'Pictures appear line by line instead of at once.',
  idleMinutes: 'Shows the running processes when nothing happens.',
  radar: 'Closes this screen and shows the process radar.',
  restoreChannels: 'After a restart: their numbers, shells and folders.',
  selectionKeys: 'Y copies what the mouse has selected, once.',
  copyOnSelect: 'Letting go of the mouse copies what it selected.',
  confirmPaste: 'Asks first when pasted lines would run at once.',
  secureInput: 'No other app can listen while a password is typed.',
  optionAsAlt: 'This Option key sends ESC and types no accents.',
  historyLines: 'A channel may take 18 MB for each 10 thousand.',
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
  chassisSize: 'Size of housing, knobs, keys and lamps.',
  compact: 'Only the screen and its frame, without the housing.',
  shell: 'Channels opened from now on start it.',
  confirmClose: 'Asks first when a command is still running.',
  clipboardWrite: 'Programs may fill the clipboard, but never read it.',
  pictureFiles: 'Programs may show a picture by naming its file.',
  api: 'Programs may work the monitor and draw on it.',
  remotePrograms: 'Servers ask you first. TRUSTED lets in only the list.',
  'trusted-servers': 'All programs on these servers may work the monitor.',
  scripting: 'Scripts of apps may open, show and close channels.',
  button: 'What this key of the chassis does when it is pressed.',
  service: 'For a bug report. RETURN copies all the lines.',
  restore: 'Puts every setting and shortcut back. Asks first.',
  command: 'RETURN records a new shortcut for it.',
}

export const KEY_STATE_HELP = {
  ready: 'macOS gives this key to Retro-Term.',
  taken: 'Another app holds this key. Record a different one.',
  off: 'No key is set, so nothing drops down.',
} as const

export const SHELL_HELP = {
  gone: "This shell is gone, so channels start the system's.",
  /** Of a shell that gets no marks (SHELL-12). */
  plain: 'It runs, but the monitor does not see its commands.',
} as const

/** The list of trusted servers, and what its entries do. */
export const SERVERS_HELP = {
  empty: 'ALWAYS, the answer to a question, puts one here.',
  entry: 'No program on this server asks. RETURN takes it off.',
  all: 'Takes all of them off this list.',
  asking: 'A light that comes from there goes out at once.',
} as const

/** Where no script can reach the app. */
export const SCRIPTING_HELP = { missing: 'This copy of the app was built without AppleScript.' } as const

/** What the list of a key's meanings says about them. */
export const BUTTON_HELP = {
  nothing: 'The key does nothing, and nothing stands above it.',
  text: 'Types a text of your own into the terminal.',
  command: 'The same as the command in the menu.',
  writing: 'It is typed where the cursor of the terminal stands.',
} as const

export const RECORDER_HELP = 'No shortcut does anything while this one is asked for.'

export const IDLE_HELP = {
  effects: 'Shows nothing while EFFECTS is OFF.',
  sound: 'Not heard while SOUND is OFF.',
  api: 'Nobody can ask while PROGRAM INTERFACE is OFF.',
} as const

export const WORDS: Readonly<Record<string, readonly string[]>> = {
  phosphor: ['colour', 'color', 'theme'],
  brightness: ['contrast'],
  glow: ['bloom', 'blur'],
  interference: ['noise', 'snow', 'glitch'],
  effects: ['crt', 'curve', 'scanlines'],
  fontSize: ['font', 'zoom'],
  ligatures: ['font', 'arrows'],
  api: ['socket', 'game', 'sonar', 'sdk'],
  remotePrograms: ['ssh', 'server', 'telnet', 'game'],
  'trusted-servers': ['ssh', 'always', 'host', 'game'],
  scripting: ['automation', 'osascript', 'script'],
  clipboardWrite: ['clipboard', 'osc 52'],
  confirmClose: ['quit', 'job'],
  shell: ['zsh', 'bash', 'login'],
  button: ['button', 'legend', 'macro'],
  burnIn: ['ghost'],
  glass: ['dust', 'reflection'],
  degauss: ['coil'],
  bootSequence: ['start'],
  loadReaction: ['cpu'],
  slowScan: ['images', 'scan'],
  restoreChannels: ['restart', 'session', 'tabs'],
  selectionKeys: ['yank', 'vi', 'clipboard'],
  copyOnSelect: ['clipboard', 'mouse'],
  confirmPaste: ['clipboard', 'newline'],
  secureInput: ['password', 'sudo', 'secure keyboard entry'],
  optionAsAlt: ['meta', 'escape', 'accents'],
  historyLines: ['scrollback', 'buffer', 'memory'],
  pictureFiles: ['kitty', 'images'],
  idleMinutes: ['idle', 'processes', 'screensaver'],
  callAfter: ['notify', 'done'],
  callPrograms: ['bell', 'claude'],
  callDock: ['badge'],
  'drop-down-key': ['global', 'hotkey'],
  chassisSize: ['housing', 'bezel', 'scale', 'buttons'],
  compact: ['housing', 'bezel', 'frameless'],
  restore: ['reset', 'default'],
}

/** How long a message stays in the help line, seconds. */
export const MESSAGE_SECONDS = 4
