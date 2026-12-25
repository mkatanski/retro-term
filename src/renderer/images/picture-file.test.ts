import { describe, expect, it } from 'vitest'
import { readPictureFile } from './picture-file'

/** 13 x 7 px each, written by Pillow. */
const FILES = {
  png: 'iVBORw0KGgoAAAANSUhEUgAAAA0AAAAHCAIAAABcElBNAAAAFUlEQVR4nGM8USHHQARgIkbRMFIHAIWNAWwJ9yoMAAAAAElFTkSuQmCC',
  progressive: '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAFA3PEY8MlBGQUZaVVBfeMiCeG5uePWvuZHI////////////////////////////////////////////////////2wBDAVVaWnhpeOuCguv/////////////////////////////////////////////////////////////////////////wgARCAAHAA0DASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAAAP/EABQBAQAAAAAAAAAAAAAAAAAAAAL/2gAMAwEAAhADEAAAAQC//8QAFBABAAAAAAAAAAAAAAAAAAAAEP/aAAgBAQABBQI//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPwF//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPwF//8QAFBABAAAAAAAAAAAAAAAAAAAAEP/aAAgBAQAGPwI//8QAFBABAAAAAAAAAAAAAAAAAAAAEP/aAAgBAQABPyE//9oADAMBAAIAAwAAABD7/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAwEBPxB//8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAgEBPxB//8QAFBABAAAAAAAAAAAAAAAAAAAAEP/aAAgBAQABPxA//9k=',
  gif: 'R0lGODdhDQAHAIIAAMxmAJmZAMyZAMxmM8yZMwAAAAAAAAAAACwAAAAADQAHAAAIMAAHACAAYIAAgQQNDkjIsGDCAQoHOpwIcSDCggclJgwAkeMAjwcPKoxIkMBFkhEDAgA7',
  lossy: 'UklGRi4AAABXRUJQVlA4ICIAAACQAQCdASoNAAcAB0CWJaACdLoAA5gA2m832PZ4PIpFi8AA',
  lossless: 'UklGRh4AAABXRUJQVlA4TBEAAAAvDIABAAdQvCLXo/+BiOh/AAA=',
  extended: 'UklGRmIAAABXRUJQVlA4WAoAAAAIAAAADAAABgAAVlA4ICIAAACQAQCdASoNAAcAB0CWJaACdLoAA5gA2m832PZ4PIpFi8AARVhJRhoAAABNTQAqAAAACAABARIAAwAAAAEABgAAAAAAAA==',
}

const bytes = (base64: string): Uint8Array<ArrayBuffer> => Uint8Array.from(Buffer.from(base64, 'base64'))
const png = (width: number, height: number): Uint8Array<ArrayBuffer> => {
  const file = bytes(FILES.png)
  const view = new DataView(file.buffer)
  view.setUint32(16, width)
  view.setUint32(20, height)
  return file
}

/** A TIFF structure with nothing but the orientation. */
const orientationOf = (orientation: number, { littleEndian = false, type = 3, count = 1 } = {}): Uint8Array => {
  const exif = new DataView(new ArrayBuffer(26))
  exif.setUint16(0, littleEndian ? 0x4949 : 0x4d4d)
  exif.setUint16(2, 42, littleEndian)
  exif.setUint32(4, 8, littleEndian)
  exif.setUint16(8, 1, littleEndian)
  exif.setUint16(10, 0x112, littleEndian)
  exif.setUint16(12, type, littleEndian)
  exif.setUint32(14, count, littleEndian)
  exif.setUint16(18, orientation, littleEndian)
  return new Uint8Array(exif.buffer)
}
const app1 = (exif: Uint8Array): number[] => [0xff, 0xe1, 0, 8 + exif.length, 0x45, 0x78, 0x69, 0x66, 0, 0, ...exif]
/** The checksum is left out: only the decoder looks at it. */
const chunk = (type: string, data: Uint8Array): number[] =>
  [0, 0, 0, data.length, ...[...type].map((char) => char.charCodeAt(0)), ...data, 0, 0, 0, 0]
const insert = (file: Uint8Array, at: number, ...parts: ArrayLike<number>[]): Uint8Array =>
  Uint8Array.from([...file.subarray(0, at), ...parts.flatMap((part) => Array.from(part)), ...file.subarray(at)])

const jpeg = bytes(FILES.progressive)
/** Behind the first segment, and behind the frame header. */
const BEHIND_APP0 = 20
const BEHIND_FRAME = jpeg.findIndex((byte, at) => byte === 0xff && jpeg[at + 1] === 0xc2) + 2 + 17
const BEHIND_IHDR = 33

describe('readPictureFile (IMG-01)', () => {
  it.each([
    ['png', 'image/png'], ['progressive', 'image/jpeg'], ['gif', 'image/gif'], ['lossy', 'image/webp'], ['lossless', 'image/webp'], ['extended', 'image/webp'],
  ] as const)('finds the size of a %s file without decoding it', (name, type) => {
    expect(readPictureFile(bytes(FILES[name]))).toEqual({ type, width: 13, height: 7 })
  })

  it('swaps the sides of a photo that the camera took upright', () => {
    for (const littleEndian of [true, false]) {
      for (const [orientation, width, height] of [[3, 13, 7], [5, 7, 13], [6, 7, 13], [8, 7, 13], [9, 13, 7], [0, 13, 7]] as const) {
        const exif = orientationOf(orientation, { littleEndian })
        expect(readPictureFile(insert(jpeg, 2, app1(exif)))).toMatchObject({ width, height })
        expect(readPictureFile(insert(bytes(FILES.png), BEHIND_IHDR, chunk('tEXt', Uint8Array.from([65, 0, 66])), chunk('eXIf', exif)))).toMatchObject({ width, height })
      }
    }
  })

  // The expected sizes in the next three tests are what createImageBitmap made of these files in Electron 45.
  it('IMG-05: reads the orientation from the same place as the decoder', () => {
    const [upright, turned] = [orientationOf(1), orientationOf(6)]
    const sides = (file: Uint8Array): number[] | null => {
      const picture = readPictureFile(file)
      return picture && [picture.width, picture.height]
    }
    expect(sides(insert(jpeg, 2, app1(turned), app1(upright)))).toEqual([7, 13])
    expect(sides(insert(jpeg, 2, app1(upright), app1(turned)))).toEqual([13, 7])
    expect(sides(insert(jpeg, BEHIND_FRAME, app1(turned)))).toEqual([7, 13])
    expect(sides(insert(jpeg, 2, app1(orientationOf(6, { type: 4 }))))).toEqual([13, 7])
    expect(sides(insert(jpeg, 2, app1(orientationOf(6, { count: 2 }))))).toEqual([13, 7])
    const image = bytes(FILES.png)
    expect(sides(insert(image, BEHIND_IHDR, chunk('eXIf', turned), chunk('eXIf', upright)))).toEqual([7, 13])
    expect(sides(insert(image, BEHIND_IHDR, chunk('eXIf', upright), chunk('eXIf', turned)))).toEqual([13, 7])
    expect(sides(insert(image, image.length - 12, chunk('eXIf', turned)))).toEqual([13, 7])
  })

  it('IMG-05: finds the frame header of a JPEG the way its decoder does', () => {
    const size = { width: 13, height: 7 }
    // A header for 9 x 9 px, where a reader that takes the marker before it for one with a length goes on.
    const decoy = [0, 13, 0xff, 0xc0, 0, 11, 8, 0, 9, 0, 9, 1, 1, 0x11, 0]
    for (const marker of [0x01, 0xd0, 0xd7]) expect(readPictureFile(insert(jpeg, BEHIND_APP0, [0xff, marker]))).toMatchObject(size)
    expect(readPictureFile(insert(jpeg, BEHIND_APP0, [1, 2, 3], [0xff, 0], [0xff, 0xff]))).toMatchObject(size)
    for (const marker of [0x00, 0x01, 0xd3]) {
      const found = readPictureFile(insert(jpeg, BEHIND_APP0, [0xff, marker], decoy))
      expect(found, marker.toString(16)).toMatchObject({ width: 9, height: 9 })
    }
    for (const part of [[0xff, 0xd8], [0xff, 0xd9], [0xff, 0xda, 0, 2], [0xff, 0xf0, 0, 4, 1, 1], [0xff, 0x02, 0, 2], [0xff, 0xfe, 0, 0], [0xff, 0xfe, 0, 1]]) {
      expect(readPictureFile(insert(jpeg, BEHIND_APP0, part)), String(part)).toBeNull()
    }
  })

  it('IMG-05: a GIF is as large as its first frame needs, whatever its header says', () => {
    const gif = bytes(FILES.gif)
    const FRAME = 37
    const change = (changes: Record<number, number>, file: Uint8Array = gif): Uint8Array => file.map((byte, at) => changes[at] ?? byte)
    expect(readPictureFile(change({ 6: 5, 8: 3 }))).toMatchObject({ width: 13, height: 7 })
    expect(readPictureFile(change({ 6: 0, 8: 0 }))).toMatchObject({ width: 13, height: 7 })
    expect(readPictureFile(change({ [FRAME + 1]: 9 }))).toMatchObject({ width: 22, height: 7 })
    expect(readPictureFile(change({ [FRAME + 6]: 0xff, [FRAME + 8]: 0xff }))).toBeNull()
    expect(readPictureFile(insert(gif, FRAME, [0x21, 0xfe, 2, 0x2c, 0x2c, 0]))).toMatchObject({ width: 13, height: 7 })
    expect(readPictureFile(insert(change({ [FRAME + 6]: 0xff }), FRAME, [0x21, 0xf9, 4, 0, 0, 0, 0, 0]))).toBeNull()
    expect(readPictureFile(insert(gif, FRAME, [0, 0, 0]))).toBeNull()
    expect(readPictureFile(gif.subarray(0, FRAME + 4))).toBeNull()
    expect(readPictureFile(change({ 4: 0x35 }))).toBeNull()
  })

  it('IMG-05: refuses what is too large, empty or no picture at all', () => {
    expect(readPictureFile(png(4096, 4096))).toMatchObject({ width: 4096, height: 4096 })
    expect(readPictureFile(png(4097, 10))).toBeNull()
    expect(readPictureFile(png(10, 0xffffffff))).toBeNull()
    expect(readPictureFile(png(0, 10))).toBeNull()
    expect(readPictureFile(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>'))).toBeNull()
    expect(readPictureFile(new Uint8Array(0))).toBeNull()
  })

  it('IMG-05: survives files that end anywhere or are damaged', () => {
    for (const base64 of Object.values(FILES)) {
      const file = bytes(base64)
      for (let length = 0; length < file.length; length += 1) {
        expect(() => readPictureFile(file.subarray(0, length))).not.toThrow()
        const damaged = Uint8Array.from(file)
        damaged[length] = 255 - (damaged[length] ?? 0)
        expect(() => readPictureFile(damaged)).not.toThrow()
      }
    }
  })
})
