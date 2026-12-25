import type { CloseDialog } from './close-guard'

/** Stands in for the dialog in e2e runs, so that none ever opens. Unless told otherwise the user wants to close. */
export class FakeCloseDialog implements CloseDialog {
  /** What the user will answer. */
  answer: 'close' | 'cancel' = 'close'
  /** The jobs named in each question so far. */
  readonly questions: (readonly string[])[] = []

  ask(jobs: readonly string[]): Promise<boolean> {
    this.questions.push(jobs)
    return Promise.resolve(this.answer === 'close')
  }
}
