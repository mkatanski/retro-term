import { CHASSIS_SIZES } from '@shared/settings'
import { CHASSIS_MODES, type ChassisForm } from '../chassis/layout'

/** ?chassis=housing|compact|full-screen and ?size=, one of CHASSIS_SIZES. */
export const formFromParams = (params: URLSearchParams): ChassisForm => ({
  mode: CHASSIS_MODES.find((mode) => mode === params.get('chassis')) ?? 'housing',
  size: CHASSIS_SIZES.find((size) => size === Number(params.get('size'))) ?? 1,
})

/** ?drawer=0..1: how far the drawer with the controls is out. */
export function drawerFromParams(params: URLSearchParams): number {
  const out = Number(params.get('drawer') ?? '0')
  return Number.isFinite(out) ? Math.min(1, Math.max(0, out)) : 0
}
