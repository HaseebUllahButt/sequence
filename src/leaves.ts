import { leafPath } from './art.ts'

const AUTUMN = ['#c8451f', '#e07a1f', '#eab03a', '#a5301c', '#d65f22', '#f0c860']
const SIZE = 72, STEP = 0.14 // the picture size in pixels, and the seconds between two points of a path
const pictures = AUTUMN.map((tone) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${SIZE}" height="${SIZE}"><path fill="${tone}" d="${leafPath(100)}"/></svg>`)}`)
// The pictures are unpacked early, so the first leaves do not wait for them.
const ready = pictures.map((src) => { const i = new Image(SIZE, SIZE); i.src = src; void i.decode().catch(() => {}); return i })

/**
 * Chinar leaves fall over the whole screen. Each one starts above the top edge and leaves past the bottom edge.
 * The whole path of a leaf is known at the start, so the graphics chip moves it alone and the page does no work.
 */
export function leafFall() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || document.getElementById('leaves')) return
  const w = innerWidth, h = innerHeight, small = Math.min(w, h) < 600, n = small ? 34 : 64
  const any = (a: number, b: number) => a + Math.random() * (b - a)
  const box = document.createElement('div')
  box.id = 'leaves'
  box.setAttribute('aria-hidden', 'true')
  document.body.append(box)
  let gone = 0
  const drop = (i: number) => {
    const r = small ? any(13, 25) : any(17, 36), x = ((i * 0.618) % 1) * w, speed = h * any(0.2, 0.26) + r * 2.4
    const sway = any(18, 54), pace = any(1.1, 2), at = any(0, 6.3), turn = any(0, 6.3), spin = any(-0.9, 0.9), roll = any(0, 6.3), rolling = any(1.2, 2.6)
    const wave = (t: number) => (0.14 / pace) * (Math.cos(2 * at) - Math.cos(2 * (at + pace * t)))
    const time = (h + r * 4) / speed + 0.3, steps = Math.ceil(time / STEP), path: Keyframe[] = []
    for (let k = 0; k <= steps; k++) {
      const t = (k / steps) * time, a = at + pace * t, size = (r * 2) / SIZE
      // Parts of the screen, not pixels, so a leaf still reaches the bottom after the phone turns.
      const px = ((x + Math.sin(a) * sway - SIZE / 2) / w) * 100, py = ((speed * (t + wave(t)) - r * 1.5 - SIZE / 2) / h) * 100
      path.push({ transform: `translate3d(${px.toFixed(2)}vw,${py.toFixed(2)}vh,0) rotate(${(turn + spin * t + Math.cos(a) * 0.35).toFixed(3)}rad) scale(${size.toFixed(3)},${(size * Math.cos(roll + rolling * t)).toFixed(3)})` })
    }
    const leaf = ready[i % ready.length].cloneNode() as HTMLImageElement
    box.append(leaf)
    leaf.animate(path, { duration: time * 1000, fill: 'both' }).onfinish = () => { leaf.remove(); if (++gone === n) box.remove() }
    // The leaves come one after another, so there is never much to do at once.
    if (i + 1 < n) setTimeout(drop, 3200 / n, i + 1)
  }
  drop(0)
}
