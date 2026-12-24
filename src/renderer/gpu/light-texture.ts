import type { Size } from '../chassis/layout'

/**
 * Size of every texture that holds the picture's light: the screen rect in whole device px. The text, phosphor,
 * bloom and composite passes must agree on it, or text would no longer land on whole pixels.
 */
export function lightTextureSize(screen: Size, dpr: number): Size {
  return {
    width: Math.max(1, Math.round(screen.width * dpr)),
    height: Math.max(1, Math.round(screen.height * dpr)),
  }
}
