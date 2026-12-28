export declare const FAR_FILES: Readonly<Record<string, string>>
/** Of each tmux that may be left, in the home folder of either side. */
export declare const TMUX_SOCKETS: readonly string[]
export declare function nearFiles(server: { readonly config: string }): Readonly<Record<string, string>>
