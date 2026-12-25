/**
 * Runs things one per turn of the event loop, so that keys and frames get their chance in between. Unlike timers,
 * which the browser delays by 4 ms once they follow each other, messages do not make a long queue slow.
 */
export function createNextTurn(): (run: () => void) => void {
  const { port1, port2 } = new MessageChannel()
  const waiting: (() => void)[] = []
  port1.onmessage = () => { waiting.shift()?.() }
  return (run) => {
    waiting.push(run)
    port2.postMessage(null)
  }
}
