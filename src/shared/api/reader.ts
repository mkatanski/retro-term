/** Why a call is not carried out, in words for the programmer who made it. */
export class ParamError extends Error {}

type Fields = Readonly<Record<string, unknown>>

const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Control characters would move the cursor of whoever prints them, and separators would break a row. */
const cleanText = (text: string): string => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\p{Cs}]/gu, '')

/** One value of a message, and where it stands. Everything a program sends goes through here (NFR-06, NFR-09). */
export class Reader {
  readonly #value: unknown
  readonly path: string

  constructor(value: unknown, path = '') {
    this.#value = value
    this.path = path
  }

  get isMissing(): boolean {
    return this.#value === undefined
  }

  get isNull(): boolean {
    return this.#value === null
  }

  get isNumber(): boolean {
    return typeof this.#value === 'number'
  }

  fail(wanted: string): never {
    throw new ParamError(this.path === '' ? `The parameters must be ${wanted}` : `${this.path} must be ${wanted}`)
  }

  /** Reads an object and refuses names it does not know: a typing mistake should not go unnoticed. */
  fields<Name extends string>(names: readonly Name[]): Readonly<Record<Name, Reader>> {
    const value = this.#value ?? {}
    if (!isFields(value)) return this.fail('an object')
    const unknown = Object.keys(value).find((name) => !names.some((known) => known === name))
    if (unknown !== undefined) throw new ParamError(`${this.#at(unknown.slice(0, 40))} is not known here`)
    return Object.fromEntries(names.map((name) => [name, new Reader(Object.hasOwn(value, name) ? value[name] : undefined, this.#at(name))])) as Record<Name, Reader>
  }

  /** One field, without a look at the others. */
  pick(name: string): Reader {
    return new Reader(isFields(this.#value) && Object.hasOwn(this.#value, name) ? this.#value[name] : undefined, this.#at(name))
  }

  /** The names in an object whose names are data. */
  names(): string[] {
    return isFields(this.#value) ? Object.keys(this.#value) : this.fail('an object')
  }

  list(most: number): Reader[] {
    if (!Array.isArray(this.#value)) return this.fail('a list')
    if (this.#value.length > most) return this.fail(`a list of at most ${most}`)
    return this.#value.map((item: unknown, index) => new Reader(item, `${this.path}[${index}]`))
  }

  number(low: number, high: number, fallback?: number): number {
    if (this.isMissing && fallback !== undefined) return fallback
    const value = this.#value
    return typeof value === 'number' && value >= low && value <= high ? value : this.fail(`a number from ${low} to ${high}`)
  }

  integer(low: number, high: number, fallback?: number): number {
    const value = this.number(low, high, fallback)
    return Number.isInteger(value) ? value : this.fail(`a whole number from ${low} to ${high}`)
  }

  boolean(fallback?: boolean): boolean {
    if (this.isMissing && fallback !== undefined) return fallback
    return typeof this.#value === 'boolean' ? this.#value : this.fail('true or false')
  }

  /** Printable text on one line; what cannot be printed is left out. */
  text(most: number, fallback?: string): string {
    if (this.isMissing && fallback !== undefined) return fallback
    const value = this.#value
    if (typeof value !== 'string') return this.fail('a text')
    if (value.length > most) return this.fail(`a text of at most ${most} characters`)
    return cleanText(value)
  }

  /** A text that is not empty. */
  name(most: number): string {
    const text = this.text(most)
    return text === '' ? this.fail('a text that is not empty') : text
  }

  /** So many hexadecimal digits, in small letters. */
  digits(count: number): string {
    const value = this.#value
    return typeof value === 'string' && value.length === count && /^[0-9a-f]*$/.test(value) ? value : this.fail(`${count} hexadecimal digits`)
  }

  oneOf<Option extends string | number>(options: readonly Option[], fallback?: Option): Option {
    if (this.isMissing && fallback !== undefined) return fallback
    return options.find((option) => option === this.#value) ?? this.fail(`one of ${options.join(', ')}`)
  }

  orNull<T>(read: (reader: Reader) => T): T | null {
    return this.isMissing || this.isNull ? null : read(this)
  }

  #at(name: string): string {
    return this.path === '' ? name : `${this.path}.${name}`
  }
}
