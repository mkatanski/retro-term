import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { APP_ORIGIN, createFileResponder } from './renderer-source'

describe('NFR-07 createFileResponder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'retro-term-renderer-'))
  const root = join(dir, 'renderer')
  mkdirSync(join(root, 'assets'), { recursive: true })
  writeFileSync(join(root, 'index.html'), '<!doctype html>')
  writeFileSync(join(root, 'assets/index-1.js'), 'export {}')
  writeFileSync(join(root, 'assets/vt323.woff2'), 'font')
  writeFileSync(join(dir, 'secret.txt'), 'secret')
  const respond = createFileResponder(root)
  const get = (path: string, init?: RequestInit): Promise<Response> => respond(new Request(`${APP_ORIGIN}${path}`, init))

  afterAll(() => {
    rmSync(dir, { recursive: true })
  })

  it.each([
    ['/index.html', 'text/html; charset=utf-8', '<!doctype html>'],
    ['/index.html?x=1#y', 'text/html; charset=utf-8', '<!doctype html>'],
    ['/assets/index-1.js', 'text/javascript; charset=utf-8', 'export {}'],
    ['/assets/vt323.woff2', 'font/woff2', 'font'],
  ])('serves %s', async (path, type, body) => {
    const response = await get(path)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe(type)
    expect(await response.text()).toBe(body)
  })

  it('sends a policy that allows local sources only', async () => {
    const policy = (await get('/index.html')).headers.get('content-security-policy') ?? ''
    expect(policy).toContain("default-src 'none'")
    expect(policy).toContain("script-src 'self'")
    expect(policy).not.toMatch(/https?:|\*|unsafe-eval/)
  })

  it.each(['/missing.js', '/', '/assets', '/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/%E0%A4%A'])('answers 404 for %s', async (path) => {
    expect((await get(path)).status).toBe(404)
  })

  it('answers nothing but GET', async () => {
    expect((await get('/index.html', { method: 'POST', body: 'x' })).status).toBe(405)
  })

  it('answers for no other host', async () => {
    expect((await respond(new Request('retro-term://other/index.html'))).status).toBe(404)
  })
})
