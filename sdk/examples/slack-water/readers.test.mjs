import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const FOLDER = import.meta.dirname
const ROOT = resolve(FOLDER, '../../..')
const GUIDE = relative(ROOT, join(FOLDER, 'README.md'))
/** The documents in which somebody who writes a program for the monitor begins to read. */
const DOCUMENTS = ['README.md', 'sdk/README.md', 'docs/api.md']
/** On npm the README of the client stands alone, so it names the repository in full. */
const HERE = /^https:\/\/github\.com\/mkatanski\/retro-term(?:\/(?:blob|tree)\/main\/|(?=#readme$))/

const read = (name) => readFileSync(join(ROOT, name), 'utf8')

/** Where the links and pictures of a document lead within the repository: `{ file, heading }`, from its root. */
const linksOf = (name) => [...read(name).matchAll(/\]\(([^)\s]+)\)|(?:href|src|srcset)="([^"]+)"/g)]
  .map(([, link, attribute]) => link ?? attribute)
  .map((link) => ({ link: link.replace(HERE, ''), from: HERE.test(link) ? '.' : dirname(name) }))
  .filter(({ link }) => link !== '#readme' && !/^[a-z]+:/.test(link))
  .map(({ link, from }) => ({ path: link.split('#')[0], heading: link.split('#')[1], from }))
  .map(({ path, heading, from }) => ({ file: path === '' ? name : relative(ROOT, resolve(ROOT, from, path)), heading }))

/** The headings of a document as GitHub names them in a link. */
const headingsOf = (name) => [...read(name).replaceAll(/^```[\s\S]*?^```/gm, '').matchAll(/^#+ (.+)$/gm)]
  .map(([, title]) => title.toLowerCase().replaceAll(/[^\p{L}\p{N} _-]/gu, '').replaceAll(' ', '-'))

describe('SW-54 a reader finds the game, and in it the place for a call', () => {
  it.each(DOCUMENTS)('%s leads to its guide', (name) => {
    expect(linksOf(name).map(({ file }) => file)).toContain(GUIDE)
  })

  it('from the recipes straight to the part about the monitor', () => {
    expect(linksOf('docs/api.md')).toContainEqual({ file: GUIDE, heading: 'the-monitor' })
  })

  it.each([...DOCUMENTS, GUIDE])('%s has no link that leads nowhere', (name) => {
    const links = linksOf(name)
    expect(links.length).toBeGreaterThan(0)
    expect(links.filter(({ file }) => !existsSync(join(ROOT, file)))).toEqual([])
    const withHeading = links.filter(({ file, heading }) => heading !== undefined && statSync(join(ROOT, file)).isFile())
    expect(withHeading.filter(({ file, heading }) => !headingsOf(file).includes(heading))).toEqual([])
  })
})
