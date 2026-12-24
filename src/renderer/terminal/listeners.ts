import type { Unsubscribe } from '@shared/ipc'

export type Listener<Value> = (value: Value) => void

export class Listeners<Value = void> {
  private readonly listeners = new Set<Listener<Value>>()

  add(listener: Listener<Value>): Unsubscribe {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  emit(value: Value): void {
    for (const listener of this.listeners) listener(value)
  }

  clear(): void {
    this.listeners.clear()
  }
}
