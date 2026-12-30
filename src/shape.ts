// Small builders for the solid shapes on the table. One point is 11 numbers: place, direction, picture place, colour.
export interface Solid { points: number[]; faces: number[] }
/** One point on an outline seen from above: x, y (up the board), and the direction that points outward. */
export type Outline = [x: number, y: number, nx: number, ny: number][]
/** One step down the side of a shape: how far out, how high, and the direction it faces. */
export type Ring = [out: number, up: number, nOut: number, nUp: number]
export type RGB = [number, number, number]

export const linear = (hex: string) => [1, 3, 5].map((i) => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }) as RGB

/** A rectangle with round corners. */
export function rounded(w: number, h: number, q: number, steps: number): Outline {
  const out: Outline = []
  for (const [ax, ay, bx, by, cx, cy] of [[w - q, -h, w, -h, w, -h + q], [w, h - q, w, h, w - q, h], [-w + q, h, -w, h, -w, h - q], [-w, -h + q, -w, -h, -w + q, -h]])
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, s = 1 - t, tx = s * (bx - ax) + t * (cx - bx), ty = s * (by - ay) + t * (cy - by), l = Math.hypot(tx, ty)
      out.push([s * s * ax + 2 * s * t * bx + t * t * cx, s * s * ay + 2 * s * t * by + t * t * cy, ty / l, -tx / l])
    }
  return out
}
/** A point that can grow into a circle. */
export const circle = (n: number): Outline => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [0, 0, Math.cos(a), Math.sin(a)] })

/** Joins one outline through several rings, from the top of the shape down its outer side. */
export function loft(line: Outline, rings: Ring[]): Solid {
  const points: number[] = [], faces: number[] = [], n = line.length
  for (const [out, up, no, nu] of rings) for (const [x, y, nx, ny] of line) points.push(x + nx * out, up, -y - ny * out, nx * no, nu, -ny * no, 0, 0, 1, 1, 1)
  for (let r = 0; r + 1 < rings.length; r++) for (let i = 0; i < n; i++) {
    const a = r * n + i, b = r * n + ((i + 1) % n)
    faces.push(a, a + n, b + n, a, b + n, b)
  }
  return { points, faces }
}

/** Turns a side drawing around the middle, like a potter's wheel. The drawing goes from the top down. */
export function turned(side: [number, number][], n: number): Solid {
  const dir = side.slice(1).map(([x, y], i) => { const dx = x - side[i][0], dy = y - side[i][1], l = Math.hypot(dx, dy); return [-dy / l, dx / l] })
  return loft(circle(n), side.map(([x, y], i) => {
    const p = dir[i - 1] ?? dir[i], q = dir[i] ?? p, a = p[0] + q[0], b = p[1] + q[1], l = Math.hypot(a, b) || 1
    return [x, y, a / l, b / l]
  }))
}

/** A flat plate with any outline, cut into triangles one corner at a time. */
export function plate(line: [number, number, ...number[]][], up: number, uv: (x: number, y: number) => [number, number] = () => [0, 0]): Solid {
  const p = line.filter(([x, y], i) => { const [a, b] = line[(i + 1) % line.length]; return Math.hypot(a - x, b - y) > 1e-6 })
  let area = 0
  p.forEach(([x, y], i) => { const [a, b] = p[(i + 1) % p.length]; area += x * b - a * y })
  if (area < 0) p.reverse()
  const cross = (a: number, b: number, c: number) => (p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0])
  const left = p.map((_, i) => i), dents = left.filter((i) => cross((i + p.length - 1) % p.length, i, (i + 1) % p.length) <= 0), faces: number[] = []
  for (let i = 0, miss = 0; left.length > 2 && miss <= left.length;) {
    const n = left.length, a = left[(i + n - 1) % n], b = left[i % n], c = left[(i + 1) % n]
    if (cross(a, b, c) > 0 && !dents.some((k) => k !== a && k !== b && k !== c && cross(a, b, k) >= 0 && cross(b, c, k) >= 0 && cross(c, a, k) >= 0)) { faces.push(a, b, c); left.splice(i % n, 1); miss = 0 }
    else { i++; miss++ }
    i %= left.length
  }
  return { points: p.flatMap(([x, y]) => [x, up, -y, 0, 1, 0, ...uv(x, y), 1, 1, 1]), faces }
}

export const painted = (a: Solid, col: RGB): Solid => ({ points: a.points.map((x, i) => (i % 11 > 7 ? col[(i % 11) - 8] : x)), faces: a.faces })
export const join = (a: Solid, b: Solid): Solid => ({ points: [...a.points, ...b.points], faces: [...a.faces, ...b.faces.map((i) => i + a.points.length / 11)] })
