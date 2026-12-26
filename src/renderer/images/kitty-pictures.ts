import { base64Reader } from './base64-reader'
import { Base64Stream } from './base64-stream'
import type { PictureDesk } from './file-pictures'
import { Film } from './film'
import type { FilmEditor } from './film-editor'
import { refusalOf } from './follower'
import type { ImageSource } from './image-store'
import { parseKittyControl, type KittyControl } from './kitty-control'
import { deletionOf, everywhere, type Deletion, type Whereabouts } from './kitty-deletion'
import { supportedKeys } from './kitty-features'
import { addFrame, composeFrames, controlFilm, OK, removeFrame, type Verdict } from './kitty-frames'
import { KittyNames, type KnownImage } from './kitty-names'
import { cropOf, readUpload, type Outcome } from './kitty-upload'
import { MAX_BASE64_CHARACTERS } from './limits'
import { fittedFrame, kittyFrame } from './picture-frame'
import type { PictureFiles } from './picture-files'
import type { PictureRequest, Placed } from './placed'
import type { Placeholders } from './placeholders'
import type { Placements } from './placements'
import type { PayloadReader } from './stream-scanner'

export interface KittyDesk extends PictureDesk, Whereabouts {
  readonly placements: Placements
  readonly placeholders: Placeholders
  readonly editor: FilmEditor
  readonly files: PictureFiles
  /** Text that makes something happen when the terminal gets there. */
  readonly mark: (deed: () => void) => string
  readonly reply: (data: string) => void
}

interface Upload {
  readonly control: KittyControl
  readonly stream: Base64Stream
  readonly allowance: PayloadReader['allowance']
}

/** What the terminal has to parse for a command, now or as soon as it is known. */
type Result = string | Promise<string>

const NOTHING = (): string => ''
const NO_IMAGE = 'ENOENT:no such image'

/** A chunk repeats at most how much is still to come, how to answer and what it belongs to. */
const CHUNK_KEYS = new Set(['m', 'q', 'i', 'I', 'a'])

const continues = ({ values, action }: KittyControl, upload: Upload): boolean =>
  (values.has('m') || values.size === 0) && [...values.keys()].every((key) => CHUNK_KEYS.has(key)) && (!values.has('a') || action === upload.control.action)

/** Pictures and films in the kitty graphics protocol. */
export class KittyPictures {
  private readonly desk: KittyDesk
  private readonly names = new KittyNames()
  private upload: Upload | null = null
  private isClosed = false

  constructor(desk: KittyDesk) {
    this.desk = desk
  }

  open(header: string): PayloadReader {
    const control = parseKittyControl(header)
    const { action, asks, more } = control
    if (this.upload !== null && continues(control, this.upload)) return this.readChunk(this.upload, more)
    // Questions leave alone what is on its way.
    if (action === 'q' && asks !== '') return this.discard(() => this.answer(control, OK, supportedKeys(control, this.desk.files.reads)))
    if (action !== 'q' || more) this.upload = null
    if (!'tTqf'.includes(action)) return this.discard(() => this.obey(control))
    const refusal = this.refusal(control) ?? this.desk.files.refusal(control)
    if (refusal !== null) return this.discard(() => this.answer(control, refusal))
    const upload = { control, stream: new Base64Stream(), allowance: { left: MAX_BASE64_CHARACTERS } }
    if (more) this.upload = upload
    return this.readChunk(upload, more)
  }

  /** Forgets every name and what is still on its way. */
  reset(): void {
    this.names.clear()
    this.upload = null
  }

  dispose(): void {
    this.reset()
    this.isClosed = true
  }

  /** A picture is gone because the one that it has followed is. Without another place its data goes, too. */
  orphaned({ request: { name, image } }: Pick<Placed, 'request'>): void {
    if (name !== null) this.forgetUnused(name.image, image)
  }

  private readChunk(upload: Upload, more: boolean): PayloadReader {
    const { stream, allowance } = upload
    const forget = (): void => {
      if (this.upload === upload) this.upload = null
    }
    return base64Reader({
      stream, allowance,
      end: () => {
        if (more) return ''
        forget()
        return this.receive(upload)
      },
      drop: () => {
        forget()
        return ''
      },
    })
  }

  /** For commands that carry no data worth reading. */
  private discard(end: () => Result): PayloadReader {
    return base64Reader({ stream: null, allowance: { left: MAX_BASE64_CHARACTERS }, end, drop: NOTHING })
  }

  private refusal({ image, number, isVirtual, parent }: KittyControl): Verdict | null {
    if (image > 0 && number > 0) return 'EINVAL:image id and number exclude each other'
    return isVirtual && parent > 0 ? 'EINVAL:a virtual placement cannot follow another one' : null
  }

  private receive({ control, stream }: Upload): Result {
    const bytes = stream.take()
    if (control.medium === 'd') return this.take(control, readUpload(control, bytes))
    return this.desk.files.read(control, bytes).then((outcome) => (this.isClosed ? '' : this.take(control, outcome)))
  }

  private take(control: KittyControl, outcome: Outcome): Result {
    if ('error' in outcome) return this.answer(control, outcome.error)
    if (control.action === 'q') return this.answer(control, OK)
    return control.action === 'f' ? this.withFilm(control, (film) => addFrame(this.desk.editor, film, control, outcome.source)) : this.keep(control, outcome.source)
  }

  private obey(control: KittyControl): Result {
    const refusal = this.refusal(control)
    if (refusal !== null) return this.answer(control, refusal)
    switch (control.action) {
      case 'p': {
        const known = this.names.find(control)
        return known === null ? this.answer(control, NO_IMAGE) : this.show({ ...control, image: known.id }, known.film)
      }
      case 'd': return this.delete(control)
      case 'a': return this.withFilm(control, (film) => {
        controlFilm(film, control)
        this.desk.changed()
        return null
      })
      case 'c': return this.withFilm(control, (film) => composeFrames(this.desk.editor, film, control))
      default: return this.answer(control, 'EINVAL:unknown action')
    }
  }

  /** Does something to a film. Who sends more frames than can be made has to wait (NFR-09). */
  private withFilm(control: KittyControl, deed: (film: Film) => Verdict | null): Result {
    const known = this.names.find(control)
    const verdict = known === null ? NO_IMAGE : deed(known.film)
    const text = verdict === null ? '' : this.answer({ ...control, image: known?.id ?? control.image }, verdict)
    return this.desk.editor.busy()?.then(() => text) ?? text
  }

  /** A new picture. Under a known name it takes the old one off the screen. */
  private keep(control: KittyControl, source: ImageSource): string {
    const { store, changed } = this.desk
    const film = new Film(store.add(source, changed))
    const isShown = control.action === 'T'
    if (control.image === 0 && control.number === 0) {
      if (isShown && !control.isVirtual) return this.show(control, film)
      // Nobody could ever ask for it.
      film.release()
      return ''
    }
    const id = control.image > 0 ? control.image : this.names.ownId()
    const isTaken = this.names.add({ id, number: control.number, film })
    const replaced = isTaken ? this.removal(everywhere(({ name, image }) => name?.image === id && image !== film)) : ''
    const named = { ...control, image: id }
    return replaced + (isShown ? this.show(named, film) : this.answer(named, OK))
  }

  private show(control: KittyControl, film: Film): string {
    const { placeholders, place, screen, mark } = this.desk
    const { cols, rows, offsetX: x, offsetY: y, staysPut, z, image, placement } = control
    const source = cropOf(control, film)
    const frame = kittyFrame(source ?? film, { cols, rows, x, y }, screen())
    const request = { image: film, source, z, frame, name: image === 0 ? null : { image, placement } }
    if (control.isVirtual) {
      const box = kittyFrame(source ?? film, { cols, rows, x: 0, y: 0 }, screen())
      const virtual = { ...request, frame: fittedFrame(source ?? film, box, screen()) }
      return mark(() => { placeholders.add(virtual) }) + this.answer(control, OK)
    }
    if (control.parent > 0) return mark(() => { this.send(control, this.follow(request, control)) })
    return place({ ...request, shrinks: false, cursor: staysPut ? 'stay' : 'right' }) + this.answer(control, OK)
  }

  /** Whether there is something to follow shows only when the terminal gets there. */
  private follow(request: PictureRequest, { parent: image, parentPlacement: placement, right, down }: KittyControl): Verdict {
    const { placements, placeholders } = this.desk
    const refuse = (verdict: Verdict): Verdict => {
      if (request.name === null) request.image.release()
      return verdict
    }
    const parent = placements.find({ image, placement }) ?? placeholders.find({ image, placement })
    if (parent === undefined) return refuse('ENOPARENT:no such placement')
    const refusal = refusalOf(parent, placements.namesake(request))
    if (refusal !== null) return refuse(refusal)
    placements.follow(request, parent, right, down)
    return OK
  }

  /** Capital letters free the picture as well. */
  private delete(control: KittyControl): string {
    const { target, placement, x, y } = control
    const selector = target.toLowerCase()
    const known = this.names.find(control)
    const frees = target !== selector
    if (selector === 'f') return this.deleteFrame(control, known, frees)
    const deletion = deletionOf(control, known?.id ?? null, this.desk)
    if (deletion === null) return ''
    if (frees && selector === 'r') for (const id of this.names.ids) if (id >= x && id <= y) this.names.forget(id)
    if (frees && 'in'.includes(selector) && placement === 0 && known !== null) this.names.forget(known.id)
    return this.removal(deletion, frees)
  }

  private deleteFrame(control: KittyControl, known: KnownImage | null, frees: boolean): string {
    if (known === null) return ''
    if (removeFrame(known.film, control)) this.desk.changed()
    else if (frees) {
      this.names.forget(known.id)
      return this.removal(everywhere(({ name }) => name?.image === known.id))
    }
    return ''
  }

  private removal({ places, names }: Deletion, frees = false): string {
    const { placements, placeholders, mark } = this.desk
    return mark(() => {
      const virtual = names === null ? [] : placeholders.remove(names)
      const removed = [...placements.remove(places), ...virtual]
      placements.removeOrphans((parent) => virtual.some((one) => one === parent))
      if (!frees) return
      for (const { request: { name, image } } of removed) if (name !== null) this.forgetUnused(name.image, image)
    })
  }

  private forgetUnused(id: number, film: PictureRequest['image']): void {
    const { placements, placeholders } = this.desk
    if (this.names.get(id)?.film === film && !placements.uses(id) && !placeholders.uses(id)) this.names.forget(id)
  }

  /** Answers in turn with everything else the terminal is asked: programs wait for the reply to a later question. */
  private answer(control: KittyControl, verdict: Verdict, extra: readonly string[] = []): string {
    return isAnswered(control, verdict) ? this.desk.mark(() => { this.send(control, verdict, extra) }) : ''
  }

  private send(control: KittyControl, verdict: Verdict, extra: readonly string[] = []): void {
    if (!isAnswered(control, verdict)) return
    const { image, number, placement } = control
    const names = [...(image > 0 ? [`i=${image}`] : []), ...(number > 0 ? [`I=${number}`] : []), ...(placement > 0 ? [`p=${placement}`] : []), ...extra]
    this.desk.reply(`\x1b_G${names.join(',')};${verdict}\x1b\\`)
  }
}

const isAnswered = ({ image, number, quiet }: KittyControl, verdict: Verdict): boolean =>
  (image > 0 || number > 0) && quiet < 2 && (quiet === 0 || verdict !== OK)
