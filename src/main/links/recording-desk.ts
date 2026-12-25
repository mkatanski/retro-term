import type { LinkDesk } from './link-desk'

/** Opens nothing and writes down what it was asked for. */
export class RecordingDesk implements LinkDesk {
  readonly calls: string[] = []
  /** No app wants anything. */
  isBroken = false

  openAddress(address: string): Promise<void> {
    if (this.isBroken) return Promise.reject(new Error('No application knows how to open it'))
    this.calls.push(`address ${address}`)
    return Promise.resolve()
  }

  openFile(path: string): Promise<boolean> {
    this.calls.push(`file ${path}`)
    return Promise.resolve(!this.isBroken)
  }

  showFile(path: string): void {
    this.calls.push(`show ${path}`)
  }
}
