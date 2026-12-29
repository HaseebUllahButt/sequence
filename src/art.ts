// All drawn art: the chinar leaf, the suits, the card faces and the board top.
import { isCorner, isJack, isWild, rankOf, suitOf } from './rules.ts'

export const TEAMS = [
  { name: 'Red', chip: '#a62f22', light: '#f2b7a2', ink: '#ffb9a6' },
  { name: 'Gold', chip: '#dd9a22', light: '#fff0c4', ink: '#ffd886' },
  { name: 'Blue', chip: '#1f6f94', light: '#bfe6f2', ink: '#a5dcf0' },
]
export const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
export const SUITS = ['spades', 'hearts', 'clubs', 'diamonds']
export const cardName = (c: number) => ({ 9: 'Jack', 10: 'Queen', 11: 'King', 12: 'Ace' } as Record<number, string>)[rankOf(c)] ?? RANKS[rankOf(c)]
export const fullName = (c: number) => `${cardName(c)} of ${SUITS[suitOf(c)]}`

const IVORY = '#f6ecd6', INK = '#22262b', RED = '#b8291f', GOLD = '#c9973f', LACQUER = '#12382f'

/** Outline of a chinar leaf, y up, about 2 units tall. Pairs of [x, y, sharp]. */
export function leafPoints(): [number, number, boolean][] {
  const lobes = [ // angle, length, width
    [-20, 0.76, 0.86], [33, 1.0, 1.04], [90, 1.08, 1.12], [147, 1.0, 1.04], [200, 0.76, 0.86],
  ]
  const side: [number, number, boolean][] = [[0.44, 0.13, false], [0.6, 0.265, true], [0.68, 0.135, false], [0.82, 0.165, true], [0.86, 0.075, false]]
  const out: [number, number, boolean][] = []
  lobes.forEach(([deg, len, wide], i) => {
    const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
    const put = (u: number, v: number, sharp: boolean) => out.push([c * u * len - s * v * wide, s * u * len + c * v * wide, sharp])
    for (const [u, v, k] of side) put(u, -v, k)
    put(1, 0, true)
    for (const [u, v, k] of [...side].reverse()) put(u, v, k)
    if (i < lobes.length - 1) {
      const m = ((deg + lobes[i + 1][0]) / 2) * (Math.PI / 180)
      out.push([Math.cos(m) * 0.27, Math.sin(m) * 0.27, false])
    }
  })
  // The stem closes the outline at the bottom.
  out.push([-0.05, -0.16, false], [-0.035, -0.62, true], [0.045, -0.62, true], [0.05, -0.16, false])
  return out
}

export interface Pen { moveTo(x: number, y: number): unknown; lineTo(x: number, y: number): unknown; quadraticCurveTo(a: number, b: number, x: number, y: number): unknown }
export function traceLeaf(p: Pen, cx: number, cy: number, r: number, flip = -1, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn)
  const pts = leafPoints().map(([x, y, k]) => { const yy = y - 0.22; return [cx + (x * c - yy * s) * r, cy + (x * s + yy * c) * r * flip, k] as const })
  const mid = (a: readonly [number, number, boolean], b: readonly [number, number, boolean]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const last = pts[pts.length - 1], [mx, my] = mid(last, pts[0])
  p.moveTo(mx, my)
  pts.forEach((q, i) => {
    const n = pts[(i + 1) % pts.length], [ex, ey] = mid(q, n)
    if (q[2]) { p.lineTo(q[0], q[1]); p.lineTo(ex, ey) } else p.quadraticCurveTo(q[0], q[1], ex, ey)
  })
}
export function leafPath(size = 24): string {
  let d = ''
  const f = (n: number) => n.toFixed(2)
  traceLeaf({ moveTo: (x, y) => (d += `M${f(x)} ${f(y)}`), lineTo: (x, y) => (d += `L${f(x)} ${f(y)}`), quadraticCurveTo: (a, b, x, y) => (d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`) }, size / 2, size / 2, size * 0.49)
  return d + 'Z'
}

type Ctx = CanvasRenderingContext2D
export function fillLeaf(g: Ctx, cx: number, cy: number, r: number, color: string, turn = 0) {
  g.beginPath(); traceLeaf(g, cx, cy, r, -1, turn); g.closePath(); g.fillStyle = color; g.fill()
}
function veins(g: Ctx, cx: number, cy: number, r: number, color: string) {
  g.strokeStyle = color; g.lineWidth = r * 0.035; g.lineCap = 'round'; g.beginPath()
  for (const [deg, l] of [[-20, 0.55], [33, 0.8], [90, 0.88], [147, 0.8], [200, 0.55]]) {
    const a = (deg * Math.PI) / 180
    g.moveTo(cx, cy + 0.22 * r); g.lineTo(cx + Math.cos(a) * l * r, cy + (0.22 - Math.sin(a) * l) * r)
  }
  g.stroke()
}

export function suitPath(g: Ctx, suit: number, x: number, y: number, r: number) {
  g.beginPath()
  if (suit === 3) {
    g.moveTo(x, y - r); g.quadraticCurveTo(x + r * 0.3, y - r * 0.38, x + r * 0.76, y); g.quadraticCurveTo(x + r * 0.3, y + r * 0.38, x, y + r)
    g.quadraticCurveTo(x - r * 0.3, y + r * 0.38, x - r * 0.76, y); g.quadraticCurveTo(x - r * 0.3, y - r * 0.38, x, y - r)
  } else if (suit === 1) {
    g.moveTo(x, y + r * 0.92)
    g.bezierCurveTo(x - r * 0.3, y + r * 0.45, x - r, y + r * 0.1, x - r, y - r * 0.38)
    g.bezierCurveTo(x - r, y - r * 1.02, x - r * 0.18, y - r * 1.02, x, y - r * 0.4)
    g.bezierCurveTo(x + r * 0.18, y - r * 1.02, x + r, y - r * 1.02, x + r, y - r * 0.38)
    g.bezierCurveTo(x + r, y + r * 0.1, x + r * 0.3, y + r * 0.45, x, y + r * 0.92)
  } else {
    if (suit === 0) {
      g.moveTo(x, y - r)
      g.bezierCurveTo(x + r * 0.25, y - r * 0.5, x + r * 0.95, y - r * 0.2, x + r * 0.95, y + r * 0.28)
      g.bezierCurveTo(x + r * 0.95, y + r * 0.82, x + r * 0.25, y + r * 0.82, x, y + r * 0.36)
      g.bezierCurveTo(x - r * 0.25, y + r * 0.82, x - r * 0.95, y + r * 0.82, x - r * 0.95, y + r * 0.28)
      g.bezierCurveTo(x - r * 0.95, y - r * 0.2, x - r * 0.25, y - r * 0.5, x, y - r)
    } else {
      const c = r * 0.43
      for (const [dx, dy] of [[0, -0.52], [-0.5, 0.18], [0.5, 0.18]]) { g.moveTo(x + dx * r + c, y + dy * r); g.arc(x + dx * r, y + dy * r, c, 0, 7) }
      g.rect(x - r * 0.2, y - r * 0.2, r * 0.4, r * 0.4)
    }
    g.moveTo(x, y + r * 0.2)
    g.quadraticCurveTo(x - r * 0.04, y + r * 0.78, x - r * 0.38, y + r * 0.96); g.lineTo(x + r * 0.38, y + r * 0.96); g.quadraticCurveTo(x + r * 0.04, y + r * 0.78, x, y + r * 0.2)
  }
  g.closePath()
}

function lotus(g: Ctx, x: number, y: number, r: number, color: string) {
  const petal = (a: number, l: number, w: number, fill: string) => {
    g.save(); g.translate(x, y + r * 0.45); g.rotate(a); g.beginPath(); g.moveTo(0, 0)
    g.bezierCurveTo(-w, -l * 0.35, -w * 0.8, -l * 0.75, 0, -l); g.bezierCurveTo(w * 0.8, -l * 0.75, w, -l * 0.35, 0, 0)
    g.fillStyle = fill; g.fill(); g.strokeStyle = IVORY; g.lineWidth = r * 0.06; g.stroke(); g.restore()
  }
  for (const s of [-1, 1]) petal(s * 1.25, r * 1.1, r * 0.3, GOLD)
  for (const s of [-1, 1]) petal(s * 0.78, r * 1.3, r * 0.34, color)
  for (const s of [-1, 1]) petal(s * 0.36, r * 1.42, r * 0.34, color)
  petal(0, r * 1.5, r * 0.32, GOLD)
}
function samovar(g: Ctx, x: number, y: number, r: number, color: string) {
  g.fillStyle = color; g.strokeStyle = color; g.lineWidth = r * 0.13; g.lineCap = 'round'
  g.beginPath(); g.moveTo(x - r * 0.24, y - r * 0.62)
  g.bezierCurveTo(x - r * 0.95, y - r * 0.3, x - r * 0.78, y + r * 0.42, x - r * 0.22, y + r * 0.6)
  g.lineTo(x - r * 0.46, y + r * 0.96); g.lineTo(x + r * 0.46, y + r * 0.96); g.lineTo(x + r * 0.22, y + r * 0.6)
  g.bezierCurveTo(x + r * 0.78, y + r * 0.42, x + r * 0.95, y - r * 0.3, x + r * 0.24, y - r * 0.62); g.closePath(); g.fill()
  g.beginPath(); g.moveTo(x - r * 0.6, y + r * 0.12); g.quadraticCurveTo(x - r * 1.0, y, x - r * 1.05, y - r * 0.42); g.stroke()
  g.beginPath(); g.ellipse(x + r * 0.78, y - r * 0.02, r * 0.26, r * 0.36, 0, -1.7, 1.7); g.stroke()
  g.fillStyle = GOLD
  g.beginPath(); g.moveTo(x - r * 0.34, y - r * 0.66); g.quadraticCurveTo(x, y - r * 1.02, x + r * 0.34, y - r * 0.66); g.closePath(); g.fill()
  g.beginPath(); g.arc(x, y - r * 0.98, r * 0.11, 0, 7); g.fill()
  g.fillRect(x - r * 0.62, y - r * 0.02, r * 1.24, r * 0.12)
}
function wind(g: Ctx, x: number, y: number, r: number, color: string) {
  g.strokeStyle = color; g.lineWidth = r * 0.11; g.lineCap = 'round'
  for (const [dy, l, k] of [[-0.18, 1, 0.24], [0.14, 0.72, -0.2]]) {
    g.beginPath(); g.moveTo(x - r * 1.05, y + dy * r); g.lineTo(x + l * r * 0.55, y + dy * r)
    g.arc(x + l * r * 0.55, y + dy * r - k * r, Math.abs(k) * r, k > 0 ? Math.PI / 2 : -Math.PI / 2, k > 0 ? -Math.PI * 0.9 : Math.PI * 0.9, k > 0); g.stroke()
  }
}

/** Draws one card face. `big` is for cards in the hand; the small face is for the board. */
export function drawCard(g: Ctx, card: number, x: number, y: number, w: number, h: number, big: boolean) {
  const suit = suitOf(card), rank = rankOf(card), color = suit % 2 ? RED : INK, rad = w * 0.1
  g.save()
  g.beginPath(); g.roundRect(x, y, w, h, rad); g.fillStyle = IVORY; g.fill()
  const label = RANKS[rank], fs = big ? w * 0.34 : w * 0.46
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = color
  g.font = `800 ${fs}px "Anek Latin Variable"`
  g.fontStretch = rank === 8 ? 'condensed' : 'normal'
  const cx = x + w / 2, ix = x + w * (big ? 0.2 : 0.27), iy = y + (big ? w * 0.36 : w * 0.45)
  g.fillText(label, ix, iy)
  suitPath(g, suit, big ? ix : x + w * 0.74, big ? iy + w * 0.17 : y + w * 0.29, w * (big ? 0.095 : 0.145)); g.fill()
  const my = y + h * (big ? 0.6 : 0.65), r = w * (big ? 0.27 : 0.27)
  if (isJack(card)) {
    if (isWild(card)) {
      fillLeaf(g, cx - r * 0.72, my + r * 0.2, r * 0.7, TEAMS[2].chip, 0.4); fillLeaf(g, cx + r * 0.72, my + r * 0.2, r * 0.7, TEAMS[1].chip, -0.4)
      fillLeaf(g, cx, my - r * 0.25, r * 0.95, IVORY); fillLeaf(g, cx, my - r * 0.25, r * 0.84, TEAMS[0].chip)
    } else { fillLeaf(g, cx + r * 0.45, my - r * 0.5, r * 0.72, GOLD, -0.7); wind(g, cx, my + r * 0.45, r * 1.05, color) }
  } else if (rank === 10) lotus(g, cx, my, r * 0.95, color)
  else if (rank === 11) samovar(g, cx, my, r * 1.05, color)
  else {
    g.fillStyle = color; suitPath(g, suit, cx, my, r * (rank === 12 ? 1.16 : 1)); g.fill()
    if (rank === 12) fillLeaf(g, cx, my + (suit === 1 ? -r * 0.12 : suit === 0 ? r * 0.14 : 0), r * 0.44, '#e7c16f')
  }
  g.restore()
}

const cache = new Map<number, string>()
/** A card face as an image address, for the hand. */
export function cardImage(card: number): string {
  let u = cache.get(card)
  if (!u) {
    const c = document.createElement('canvas'); c.width = 220; c.height = 308
    drawCard(c.getContext('2d')!, card, 0, 0, 220, 308, true)
    cache.set(card, (u = c.toDataURL('image/png')))
  }
  return u
}

export const CELL_W = 0.78, CELL_H = 1, MARGIN = 0.42
export const BOARD_W = CELL_W * 10 + MARGIN * 2, BOARD_H = CELL_H * 10 + MARGIN * 2

/** The full board top: lacquer, gold flower border, 96 cards, 4 leaf corners. */
export function drawBoard(layout: number[], width: number): HTMLCanvasElement {
  const u = width / BOARD_W, c = document.createElement('canvas')
  c.width = width; c.height = Math.round(BOARD_H * u)
  const g = c.getContext('2d')!, W = c.width, H = c.height
  g.fillStyle = LACQUER; g.fillRect(0, 0, W, H)
  const m = MARGIN * u
  g.strokeStyle = GOLD; g.lineWidth = u * 0.025
  g.strokeRect(m * 0.2, m * 0.2, W - m * 0.4, H - m * 0.4)
  // A running vine: small leaves and buds between two curves.
  const vine = (len: number, place: (t: number) => void) => {
    const n = Math.round(len / (u * 0.52))
    for (let i = 0; i < n; i++) {
      g.save(); place(((i + 0.5) / n) * len); const s = i % 2 ? 1 : -1
      g.strokeStyle = '#a27a35'; g.lineWidth = u * 0.018; g.beginPath(); g.moveTo(-u * 0.27, 0); g.quadraticCurveTo(0, s * u * 0.13, u * 0.27, 0); g.stroke()
      if (i % 2) fillLeaf(g, 0, 0, u * 0.095, i % 4 === 1 ? '#c8553a' : GOLD, i)
      else { g.fillStyle = '#e9d9b0'; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(Math.cos(k * 1.257) * u * 0.042, Math.sin(k * 1.257) * u * 0.042, u * 0.028, 0, 7); g.fill() } g.fillStyle = '#c8553a'; g.beginPath(); g.arc(0, 0, u * 0.024, 0, 7); g.fill() }
      g.restore()
    }
  }
  vine(W - m, (t) => g.translate(m / 2 + t, m * 0.58)); vine(W - m, (t) => g.translate(m / 2 + t, H - m * 0.58))
  vine(H - m, (t) => { g.translate(m * 0.58, m / 2 + t); g.rotate(Math.PI / 2) }); vine(H - m, (t) => { g.translate(W - m * 0.58, m / 2 + t); g.rotate(Math.PI / 2) })
  const pad = u * 0.028
  layout.forEach((card, i) => {
    const x = m + (i % 10) * CELL_W * u, y = m + Math.floor(i / 10) * CELL_H * u, w = CELL_W * u, h = CELL_H * u
    if (isCorner(i)) {
      g.beginPath(); g.roundRect(x + pad, y + pad, w - pad * 2, h - pad * 2, w * 0.1); g.fillStyle = '#0c2a23'; g.fill()
      g.strokeStyle = GOLD; g.lineWidth = u * 0.022; g.stroke()
      fillLeaf(g, x + w / 2, y + h / 2, w * 0.4, GOLD); veins(g, x + w / 2, y + h / 2, w * 0.4, '#0c2a23')
    } else drawCard(g, card, x + pad, y + pad, w - pad * 2, h - pad * 2, false)
  })
  return c
}
