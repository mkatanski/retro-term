export declare const HOST: string

export interface SshServer {
  readonly port: number
  /** The home folder on the far side. */
  readonly home: string
  /** For `ssh -F`. */
  readonly config: string
  /** user@address:port, as the question names it. */
  readonly name: string
  readonly pid: number
  stop(): Promise<void>
}

export declare function startSshServer(options: { readonly folder: string; readonly files?: Readonly<Record<string, string>> }): Promise<SshServer>
export declare function childrenOf(root: number): number[]
