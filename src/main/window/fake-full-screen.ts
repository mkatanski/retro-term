/** Stands in for the full screen of macOS in tests, which would take the whole display. */
export class FakeFullScreen {
  isOn = false
  onChange: () => void = () => undefined

  set(on: boolean): void {
    if (on === this.isOn) return
    this.isOn = on
    this.onChange()
  }
}
