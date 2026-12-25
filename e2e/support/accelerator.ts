const MODIFIERS = ['Cmd', 'Ctrl', 'Alt', 'Shift']

const ALIASES: Readonly<Record<string, string>> = {
  cmdorctrl: 'Cmd',
  commandorcontrol: 'Cmd',
  command: 'Cmd',
  cmd: 'Cmd',
  meta: 'Cmd',
  super: 'Cmd',
  control: 'Ctrl',
  ctrl: 'Ctrl',
  option: 'Alt',
  alt: 'Alt',
  shift: 'Shift',
  plus: '=',
  arrowup: 'Up',
  arrowdown: 'Down',
  up: 'Up',
  down: 'Down',
}

/** One spelling for every way Electron lets a macOS shortcut be written. */
export function normalizeAccelerator(accelerator: string): string {
  const parts = accelerator.split(/\+(?=.)/).map((part) => ALIASES[part.toLowerCase()] ?? part.toUpperCase())
  const modifiers = MODIFIERS.filter((modifier) => parts.includes(modifier))
  return [...modifiers, ...parts.filter((part) => !MODIFIERS.includes(part))].join('+')
}
