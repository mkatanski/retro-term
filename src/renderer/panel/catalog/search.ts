import { commandWith } from '@shared/commands'
import type { TrustedServer } from '@shared/api'
import type { Settings } from '@shared/settings'
import { isChanged, valueText } from './values'
import { keyRowId, PAGE_LABELS, ROWS, type Row } from './rows'

/** The longest text the find line takes. */
export const FIND_LENGTH = 20

/** The value of a list is a name somebody may look for: what a key does, which shell, which servers. */
function haystack(row: Row, settings: Settings, servers: readonly TrustedServer[]): string {
  const values = row.kind !== 'list' ? [] : row.key === 'servers' ? servers.map(({ name }) => name) : [valueText(row, settings)]
  return [row.label, row.name, PAGE_LABELS[row.page], ...row.words, ...values].join('\n').toUpperCase()
}

/** A shortcut stands on two pages; where everything is listed it counts once, as its command. */
const isTwin = (row: Row): boolean => row.kind === 'shortcut' && row.page !== 'keys'

/** Rows of all pages that the text names, in the order of the pages. Empty, it lists what differs from the factory. */
export function searchRows(text: string, settings: Settings, servers: readonly TrustedServer[] = []): Row[] {
  const wanted = text.trim().toUpperCase()
  if (wanted === '') return ROWS.filter((row) => !isTwin(row) && isChanged(row, settings, servers))
  return ROWS.filter((row) => haystack(row, settings, servers).includes(wanted))
}

/** The row of the command that has this shortcut now. */
export function ownerRow(accelerator: string, settings: Settings): Row | null {
  const owner = commandWith(accelerator, settings.shortcuts)
  return owner === null ? null : ROWS.find((row) => row.id === keyRowId(owner)) ?? null
}
