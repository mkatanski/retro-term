import latinUrl from '@fontsource/vt323/files/vt323-latin-400-normal.woff2?url'
import latinExtUrl from '@fontsource/vt323/files/vt323-latin-ext-400-normal.woff2?url'

/** One family per file: the browser then looks for each character in both. */
const FACES = [['Retro VT323 Latin', latinUrl], ['Retro VT323 Latin Ext', latinExtUrl]] as const

export const VT323_FAMILY = FACES.map(([family]) => `"${family}"`).join(', ')

let loading: Promise<void> | null = null

async function load(): Promise<void> {
  const faces = await Promise.all(FACES.map(([family, url]) => new FontFace(family, `url("${url}")`).load()))
  for (const face of faces) document.fonts.add(face)
}

/** Loads the bundled font once; a failed attempt can be repeated. */
export function loadVt323(): Promise<void> {
  loading ??= load().catch((error: unknown) => {
    loading = null
    throw error
  })
  return loading
}
