import type { LookUpDesk } from './look-up-desk'

/** Shows nothing and writes down what it was asked for. */
export class RecordingLookUp implements LookUpDesk {
  readonly calls: string[] = []

  define(word: string): void {
    this.calls.push(`define ${word}`)
  }

  preview(path: string, name: string): void {
    this.calls.push(`preview ${path} as ${name}`)
  }
}
