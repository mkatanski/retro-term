/** The codes of build/Retro-Term.sdef; a test compares the two. Events are a class and an id. */
export const EVENTS = {
  count: 'corecnte',
  exists: 'coredoex',
  newChannel: 'RTrmNewC',
  show: 'RTrmShow',
  close: 'coreclos',
  press: 'RTrmPres',
  // Cocoa adds these two to every dictionary.
  get: 'coregetd',
  set: 'coresetd',
} as const

export const PARAMETERS = { direct: '----', each: 'kocl', folder: 'RTfo' } as const

export const CHANNEL = 'RTch'

export const APPLICATION_PROPERTIES = { name: 'pnam', version: 'vers', shown: 'RTsc' } as const

/** All that can be asked about a channel. Its text is not among it (SCRIPT-04). */
export const CHANNEL_PROPERTIES = { id: 'ID  ', title: 'RTti', folder: 'RTfo', shown: 'RTsh', busy: 'RTbu' } as const
