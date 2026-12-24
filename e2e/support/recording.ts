import type { Page } from '@playwright/test'

export interface Snapshot {
  readonly state: string
  readonly power: string
  readonly text: string
}

/**
 * Records every change of the page as it happens, so that what was shown just before the window
 * closed can still be asserted after it is gone.
 */
export async function record(page: Page): Promise<Snapshot[]> {
  const snapshots: Snapshot[] = []
  const marker = 'e2e-snapshot '
  page.on('console', (message) => {
    const text = message.text()
    if (text.startsWith(marker)) snapshots.push(JSON.parse(text.slice(marker.length)) as Snapshot)
  })
  await page.evaluate((prefix) => {
    const attribute = (testId: string, name: string): string =>
      document.querySelector(`[data-testid="${testId}"]`)?.getAttribute(name) ?? ''
    const take = (): void => {
      const snapshot = {
        state: document.documentElement.dataset.state ?? '',
        power: attribute('led-power', 'data-on'),
        text: Array.from(document.querySelector('[data-testid="terminal-mirror"]')?.children ?? [], (row) => row.textContent).join('\n'),
      }
      console.warn(prefix + JSON.stringify(snapshot))
    }
    new MutationObserver(take).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
  }, marker)
  return snapshots
}
