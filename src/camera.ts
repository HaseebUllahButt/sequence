// Where the camera stands. The 3D table and the first flat picture of the board both use this, so they match.
import { BOARD_H, BOARD_W } from './art.ts'
export interface Rect { x: number; y: number; w: number; h: number }
export const FOV = 26
const T = Math.tan((FOV * Math.PI) / 360)

/** Distance and vertical shift that make the board fill the stage. */
export function fit(s: Rect, tilt: number) {
  const c = Math.cos(tilt), n = Math.sin(tilt), hw = BOARD_W / 2 + 0.1, hh = BOARD_H / 2 + 0.1, a = s.w / s.h
  let d = 26, shift = 0
  for (let i = 0; i < 6; i++) {
    const lo = (-hh * c) / (d - hh * n) / T, hi = (hh * c) / (d + hh * n) / T
    shift = (lo + hi) / 2
    d *= Math.max(hw / (d - hh * n) / T / a, (hi - lo) / 2)
  }
  return { d, shift }
}

/** The CSS transform that lays a flat board picture, `size` pixels wide, exactly where the 3D board will be. */
export function flat(s: Rect, tilt: number, size: number) {
  const { d, shift } = fit(s, tilt), c = Math.cos(tilt), n = Math.sin(tilt), k = size / BOARD_W, f = s.h / 2 / T
  const ox = s.x + s.w / 2, oy = s.y + (s.h / 2) * (1 + shift), wv = -n / k, w0 = d + (BOARD_H / 2) * n
  return `matrix3d(${[f / k, 0, 0, 0, ox * wv, oy * wv + (c * f) / k, 0, wv, 0, 0, 1, 0, ox * w0 - (BOARD_W / 2) * f, oy * w0 - (BOARD_H / 2) * c * f, 0, w0].join()})`
}
