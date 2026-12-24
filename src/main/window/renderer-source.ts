import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

/** The built page has a scheme of its own: unlike file:// it can carry headers and reaches no other file. */
export const APP_SCHEME = 'retro-term'
export const APP_ORIGIN = `${APP_SCHEME}://app`
export const APP_URL = `${APP_ORIGIN}/index.html`

/** Inline styles are allowed because they cannot run code; everything else has to be a file of ours. */
const CONTENT_SECURITY_POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

const refuse = (status: number): Response => new Response(null, { status })

/** Answers requests for `APP_ORIGIN` with files below `root`. */
export function createFileResponder(root: string): (request: Request) => Promise<Response> {
  return async (request) => {
    if (request.method !== 'GET') return refuse(405)
    const file = locate(root, request.url)
    const content = file === null ? null : await readFile(file).catch(() => null)
    if (file === null || content === null) return refuse(404)
    return new Response(content, {
      headers: {
        'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
        'content-security-policy': CONTENT_SECURITY_POLICY,
        'x-content-type-options': 'nosniff',
      },
    })
  }
}

function locate(root: string, address: string): string | null {
  if (!address.startsWith(`${APP_ORIGIN}/`)) return null
  try {
    const file = resolve(root, `.${decodeURIComponent(new URL(address).pathname)}`)
    return file.startsWith(root + sep) ? file : null
  } catch {
    return null
  }
}
