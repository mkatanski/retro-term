interface SenderEvent {
  readonly senderFrame: { readonly origin: string; readonly parent: unknown } | null
}

/** True for the top frame of the app's own page. A frame that has already navigated away is null. */
export const isTrustedSender = ({ senderFrame }: SenderEvent, appOrigin: string): boolean =>
  senderFrame?.parent === null && senderFrame.origin === appOrigin
