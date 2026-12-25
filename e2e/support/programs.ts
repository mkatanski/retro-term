import { expect } from '@playwright/test'
import type { ApiAnswer, ApiCall, ApiEvent, ApiNotice, MonitorPatch, Scene } from '../../src/shared/api'
import type { ProgramsTestApi } from '../../src/renderer/contracts/test-api'
import type { Terminal } from './terminal'

/** A program in one channel, as main passes on what it asks for. No socket and no server are in between. */
export class Program {
  private readonly term: Terminal
  private readonly client: number
  private readonly channel: number

  constructor(term: Terminal, client = 1, channel = 1) {
    this.term = term
    this.client = client
    this.channel = channel
  }

  call(call: ApiCall): Promise<ApiAnswer> {
    return this.term.page.evaluate(([client, asked, channel]) => {
      const programs: ProgramsTestApi | undefined = window.retroTermTest?.programs
      if (programs === undefined) throw new Error('window.retroTermTest is missing')
      return programs.request(client, asked, channel)
    }, [this.client, call, this.channel] as const)
  }

  /** For what has to work. */
  async do(call: ApiCall): Promise<void> {
    expect(await this.call(call)).not.toHaveProperty('refusal')
  }

  hold(values: MonitorPatch): Promise<void> {
    return this.do({ method: 'monitor.set', values })
  }

  show(id: string, scene: Partial<Scene> = {}): Promise<void> {
    return this.do({
      method: 'scene.show',
      scene: { id, place: 'terminal', area: null, view: null, opaque: false, elements: [{ type: 'dot', id: 'd', blink: 0, light: 1, width: 3, spin: 0, at: [5, 5] }], ...scene },
    })
  }

  /** Its connection is gone, as after a crash. */
  leave(): Promise<void> {
    return this.term.page.evaluate((client) => { window.retroTermTest?.programs.gone(client) }, this.client)
  }

  /** What it has been told so far. */
  async heard(): Promise<ApiEvent[]> {
    const notices = await this.term.page.evaluate((): readonly ApiNotice[] => window.retroTermTest?.programs.notices() ?? [])
    return notices.filter(({ client }) => client === this.client).map(({ event }) => event)
  }

  async expectToHear(event: ApiEvent): Promise<void> {
    await expect.poll(() => this.heard()).toContainEqual(event)
  }
}
