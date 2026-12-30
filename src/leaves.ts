import { leafPath } from './art.ts'

const AUTUMN = ['#c8451f', '#e07a1f', '#eab03a', '#a5301c', '#d65f22', '#f0c860']
interface Leaf { x: number; y: number; r: number; fall: number; sway: number; pace: number; at: number; turn: number; spin: number; roll: number; rolling: number; tone: string }

/** Chinar leaves fall over the whole screen. Each one starts above the top edge and leaves past the bottom edge. */
export function leafFall() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.getElementById('leaves')) return
  const c = document.createElement('canvas'), g = c.getContext('2d')!, shape = new Path2D(leafPath(100))
  c.id = 'leaves'
  c.setAttribute('aria-hidden', 'true')
  document.body.append(c)
  let w = 0, h = 0
  const size = () => { const k = Math.min(devicePixelRatio, 2); w = innerWidth; h = innerHeight; c.width = w * k; c.height = h * k; g.setTransform(k, 0, 0, k, 0, 0) }
  size()
  addEventListener('resize', size)
  const any = (a: number, b: number) => a + Math.random() * (b - a), small = Math.min(w, h) < 600, n = small ? 38 : 80
  // The leaves wait at different heights above the screen, so they come one after another.
  let leaves: Leaf[] = Array.from({ length: n }, (_, i) => {
    const r = small ? any(13, 25) : any(17, 36), fall = h * any(0.2, 0.26) + r * 2.4
    return { x: ((i * 0.618) % 1) * w, y: -r - any(0, 3.2) * fall, r, fall, sway: any(18, 54), pace: any(1.1, 2), at: any(0, 6.3), turn: any(0, 6.3), spin: any(-0.9, 0.9), roll: any(0, 6.3), rolling: any(1.2, 2.6), tone: AUTUMN[i % AUTUMN.length] }
  })
  let then = 0
  const step = (now: number) => {
    const dt = then ? Math.min((now - then) / 1000, 0.05) : 0
    then = now
    g.clearRect(0, 0, w, h)
    for (const l of leaves) {
      l.at += l.pace * dt; l.turn += l.spin * dt; l.roll += l.rolling * dt
      l.y += l.fall * (1 + 0.28 * Math.sin(l.at * 2)) * dt
      if (l.y < -l.r) continue
      const flat = Math.cos(l.roll), k = l.r / 50
      g.save()
      g.translate(l.x + Math.sin(l.at) * l.sway, l.y)
      g.rotate(l.turn + Math.cos(l.at) * 0.35)
      g.scale(k, k * (Math.abs(flat) < 0.12 ? 0.12 : flat))
      g.translate(-50, -50)
      g.fillStyle = l.tone
      g.fill(shape)
      if (flat < 0) { g.fillStyle = '#3a140826'; g.fill(shape) } // the back of a leaf is darker
      g.restore()
    }
    leaves = leaves.filter((l) => l.y < h + l.r * 1.5)
    if (leaves.length) requestAnimationFrame(step)
    else { removeEventListener('resize', size); c.remove() }
  }
  requestAnimationFrame(step)
}
