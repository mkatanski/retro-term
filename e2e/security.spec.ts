import { expect, test } from './support/fixtures'

// The policy itself reports what it blocks, which is what these tests provoke.
test.use({ allowedErrors: /Content Security Policy|blocked\.invalid/ })

test('NFR-06 the page has no Node and the bridge exposes only functions', async ({ term }) => {
  const page = await term.page.evaluate(() => {
    const leaks = (value: object, path: string): string[] =>
      Object.entries(value).flatMap(([key, child]: [string, unknown]) => {
        if (typeof child === 'function') return []
        if (typeof child === 'object' && child !== null) return leaks(child, `${path}.${key}`)
        return [`${path}.${key}`]
      })
    return {
      node: ['require', 'process', 'module', 'Buffer', 'global'].filter((name) => name in window),
      bridge: Object.keys(window.retroTerm).sort(),
      notFunctions: leaks(window.retroTerm, 'retroTerm'),
    }
  })
  expect(page.node).toEqual([])
  expect(page.bridge).toEqual(['api', 'app', 'channels', 'clipboard', 'files', 'links', 'menu', 'pty', 'remote', 'script', 'secureInput', 'settings', 'shells', 'shortcuts', 'system', 'window'])
  expect(page.notFunctions).toEqual([])
  const renderers = await term.app.evaluate(({ app }) =>
    app.getAppMetrics().filter((metric) => metric.type === 'Tab').map((metric) => metric.sandboxed),
  )
  expect(renderers).toEqual([true])
})

test('NFR-07 navigation, new windows, permissions and remote requests are refused', async ({ term }) => {
  const remote: string[] = []
  term.page.context().on('requestfinished', (request) => {
    if (!/^(file|data|blob|devtools|app):/.test(request.url())) remote.push(request.url())
  })
  const home = term.page.url()
  const refused = await term.page.evaluate(async () => {
    const opened = window.open('https://blocked.invalid/window')
    const fetched = await fetch('https://blocked.invalid/fetch').then(
      () => true,
      () => false,
    )
    const permission = await Notification.requestPermission()
    location.assign('https://blocked.invalid/navigation')
    return { opened: opened !== null, fetched, permission }
  })
  expect(refused).toEqual({ opened: false, fetched: false, permission: 'denied' })
  await term.run('echo still-here')
  expect(term.page.url()).toBe(home)
  expect(await term.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)).toBe(1)
  expect(remote).toEqual([])
  const policy = await term.page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content', { timeout: 1_000 })
  expect(policy).toContain("default-src")
  expect(policy).not.toMatch(/unsafe-eval|https?:/)
})
