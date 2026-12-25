type VisibilityEvent = 'show' | 'restore' | 'hide' | 'minimize' | 'closed'

/** The part of a window this module uses. */
export interface VisibleWindow {
  on(event: VisibilityEvent, listener: () => void): unknown
}

/** Tells whether the window can be seen: now, and whenever that changes. */
export function watchVisibility(window: VisibleWindow, initially: boolean, onChange: (visible: boolean) => void): void {
  let visible = initially
  const become = (next: boolean) => (): void => {
    if (next === visible) return
    visible = next
    onChange(visible)
  }
  window.on('show', become(true))
  window.on('restore', become(true))
  window.on('hide', become(false))
  window.on('minimize', become(false))
  window.on('closed', become(false))
  onChange(visible)
}
