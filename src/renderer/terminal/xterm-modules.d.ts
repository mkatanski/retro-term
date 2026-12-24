/**
 * The packages' `module` and `main` fields lead bundlers and Node to different files, one of which does not exist.
 * Their real ES modules work in both, but are not described by the packages' typings.
 */
declare module '@xterm/headless/lib-headless/xterm-headless.mjs' {
  export { Terminal } from '@xterm/headless'
}

declare module '@xterm/addon-unicode11/lib/addon-unicode11.mjs' {
  import type { IUnicodeHandling } from '@xterm/headless'

  export class Unicode11Addon {
    /** Only registers a width table. */
    activate(terminal: { readonly unicode: Pick<IUnicodeHandling, 'register'> }): void
    dispose(): void
  }
}
