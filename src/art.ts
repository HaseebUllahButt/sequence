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

// The chinar logo: five slim lobes with hooked teeth, deep round gaps, and a curved stem.
// Lobe: angle, length, width.
const LOBES = [[-14, 0.8, 0.86], [38, 1.03, 1], [90, 1.16, 1.06], [142, 1.03, 1], [194, 0.8, 0.86]]
// One side of a lobe from its base to its tip. Each step: control point, then end point.
const SIDE = [[0.4, 0.1, 0.45, 0.13], [0.52, 0.2, 0.655, 0.29], [0.63, 0.2, 0.65, 0.15], [0.73, 0.17, 0.845, 0.2], [0.82, 0.125, 0.84, 0.09], [0.92, 0.055, 1, 0]]
const GAP = 0.27, SINK = 0.2

export interface Pen { moveTo(x: number, y: number): unknown; lineTo(x: number, y: number): unknown; quadraticCurveTo(a: number, b: number, x: number, y: number): unknown }
type Place = (x: number, y: number) => [number, number]
const placer = (cx: number, cy: number, r: number, flip: number, turn: number): Place => {
  const c = Math.cos(turn), s = Math.sin(turn)
  return (x, y) => { const v = y - SINK; return [cx + (x * c - v * s) * r, cy + (x * s + v * c) * r * flip] }
}
export function traceLeaf(p: Pen, cx: number, cy: number, r: number, flip = -1, turn = 0) {
  const at = placer(cx, cy, r, flip, turn), rad = Math.PI / 180
  p.moveTo(...at(0.035, -0.2))
  LOBES.forEach(([deg, len, wide], i) => {
    const c = Math.cos(deg * rad), s = Math.sin(deg * rad), q = (u: number, v: number) => at(c * u * len - s * v * wide, s * u * len + c * v * wide)
    const first = SIDE[0]
    if (i === 0) p.quadraticCurveTo(...at(0.1, -0.2), ...q(first[2], -first[3]))
    else {
      const m = ((deg + LOBES[i - 1][0]) / 2) * rad
      p.quadraticCurveTo(...at(Math.cos(m) * GAP * 0.86, Math.sin(m) * GAP * 0.86), ...q(first[2], -first[3]))
    }
    for (const [a, b, x, y] of SIDE.slice(1)) p.quadraticCurveTo(...q(a, -b), ...q(x, -y))
    for (let k = SIDE.length - 1; k > 0; k--) p.quadraticCurveTo(...q(SIDE[k][0], SIDE[k][1]), ...q(SIDE[k - 1][2], SIDE[k - 1][3]))
  })
  p.quadraticCurveTo(...at(-0.1, -0.2), ...at(-0.035, -0.2))
  p.quadraticCurveTo(...at(-0.03, -0.5), ...at(0.085, -0.74))
  p.lineTo(...at(0.155, -0.7))
  p.quadraticCurveTo(...at(0.045, -0.48), ...at(0.035, -0.2))
}
/** The veins of the leaf as thin pointed strips, cut into the logo. */
export function traceVeins(p: Pen, cx: number, cy: number, r: number, flip = -1, turn = 0) {
  const at = placer(cx, cy, r, flip, turn), rad = Math.PI / 180
  for (const [deg, len] of LOBES) {
    const c = Math.cos(deg * rad), s = Math.sin(deg * rad), q = (u: number, v: number) => at(c * u - s * v, s * u + c * v)
    p.moveTo(...q(0.05, -0.022)); p.lineTo(...q(len * 0.84, 0)); p.lineTo(...q(0.05, 0.022)); p.lineTo(...q(0.05, -0.022))
    for (const k of [-1, 1]) { p.moveTo(...q(len * 0.36, 0)); p.lineTo(...q(len * 0.57, k * 0.17)); p.lineTo(...q(len * 0.41, 0)); p.lineTo(...q(len * 0.36, 0)) }
  }
}
const asPath = (trace: typeof traceLeaf, size: number) => {
  let d = ''
  const f = (n: number) => n.toFixed(2)
  trace({ moveTo: (x, y) => (d += `M${f(x)} ${f(y)}`), lineTo: (x, y) => (d += `L${f(x)} ${f(y)}`), quadraticCurveTo: (a, b, x, y) => (d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`) }, size / 2, size / 2, size * 0.5)
  return d + 'Z'
}
export const leafPath = (size = 24) => asPath(traceLeaf, size)
export const veinPath = (size = 24) => asPath(traceVeins, size)

type Ctx = CanvasRenderingContext2D
/** A printed token with the chinar logo, for the four corners of the board. */
export function drawToken(g: Ctx, x: number, y: number, r: number, chip: string, light: string) {
  const dot = (q: number, fill: string) => { g.beginPath(); g.arc(x, y, q, 0, 7); g.fillStyle = fill; g.fill() }
  dot(r, chip)
  g.strokeStyle = light; g.lineWidth = r * 0.05; g.beginPath(); g.arc(x, y, r * 0.86, 0, 7); g.stroke()
  g.beginPath(); traceLeaf(g, x, y, r * 0.72); g.closePath(); g.fillStyle = light; g.fill()
  g.beginPath(); traceVeins(g, x, y, r * 0.72); g.fillStyle = chip; g.fill()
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

/** Where the suit marks stand on a number card, as on any normal deck: column, row, both 0 to 1. */
const PIPS: Record<number, [number, number][]> = (() => {
  const l = 0, m = 0.5, r = 1, two: [number, number][] = [[m, 0], [m, 1]], four: [number, number][] = [[l, 0], [r, 0], [l, 1], [r, 1]], six: [number, number][] = [...four, [l, 0.5], [r, 0.5]]
  const eight: [number, number][] = [...four, [l, 1 / 3], [r, 1 / 3], [l, 2 / 3], [r, 2 / 3]]
  return { 2: two, 3: [...two, [m, 0.5]], 4: four, 5: [...four, [m, 0.5]], 6: six, 7: [...six, [m, 0.25]], 8: [...six, [m, 0.25], [m, 0.75]], 9: [...eight, [m, 0.5]], 10: [...eight, [m, 1 / 6], [m, 5 / 6]] }
})()

/** Our own king, queen and jack: a bust that also reads upside down. `r` is half the panel width. */
function court(g: Ctx, rank: number, suit: number, x: number, y: number, r: number, tall: number) {
  const main = suit % 2 ? RED : '#27476b', dark = suit % 2 ? '#7c1a13' : '#16293f', skin = '#f0cfa6', hair = rank === 10 ? '#5b3218' : rank === 11 ? '#8d8272' : '#7a4a22'
  g.save(); g.beginPath(); g.rect(x - r, y - tall, r * 2, tall * 2); g.fillStyle = '#fbf4e4'; g.fill(); g.clip()
  for (const half of [0, 1]) {
    g.save(); g.translate(x, y); g.rotate(half * Math.PI)
    g.beginPath(); g.moveTo(-r, 0); g.lineTo(r, -r * 0.0); g.lineTo(r, -tall); g.lineTo(-r, -tall); g.closePath(); g.clip()
    const u = r, hy = -tall * 0.56
    // Robe with a collar and a gold band.
    g.fillStyle = main; g.beginPath(); g.moveTo(-u * 1.1, 0); g.quadraticCurveTo(-u * 0.95, hy + u * 0.52, -u * 0.28, hy + u * 0.4); g.lineTo(u * 0.28, hy + u * 0.4); g.quadraticCurveTo(u * 0.95, hy + u * 0.52, u * 1.1, 0); g.fill()
    g.fillStyle = dark; g.beginPath(); g.moveTo(-u * 0.32, hy + u * 0.38); g.lineTo(0, 0); g.lineTo(u * 0.32, hy + u * 0.38); g.fill()
    g.fillStyle = GOLD; for (const k of [-1, 1]) { g.beginPath(); g.moveTo(k * u * 0.24, hy + u * 0.36); g.lineTo(k * u * 0.42, hy + u * 0.4); g.lineTo(k * u * 0.09, 0); g.lineTo(-k * u * 0.02, 0); g.fill() }
    // Hair behind the head.
    g.fillStyle = hair; g.beginPath()
    if (rank === 10) g.ellipse(0, hy + u * 0.1, u * 0.46, u * 0.56, 0, 0, 7); else g.roundRect(-u * 0.38, hy - u * 0.3, u * 0.76, u * 0.62, u * 0.16)
    g.fill()
    g.fillStyle = skin; g.beginPath(); g.rect(-u * 0.12, hy + u * 0.2, u * 0.24, u * 0.26); g.fill()
    g.beginPath(); g.ellipse(0, hy, u * 0.28, u * 0.36, 0, 0, 7); g.fill()
    if (rank === 11) { g.fillStyle = hair; g.beginPath(); g.moveTo(-u * 0.29, hy + u * 0.02); g.quadraticCurveTo(-u * 0.24, hy + u * 0.6, 0, hy + u * 0.62); g.quadraticCurveTo(u * 0.24, hy + u * 0.6, u * 0.29, hy + u * 0.02); g.quadraticCurveTo(u * 0.16, hy + u * 0.14, 0, hy + u * 0.12); g.quadraticCurveTo(-u * 0.16, hy + u * 0.14, -u * 0.29, hy + u * 0.02); g.fill() }
    // Face.
    g.fillStyle = '#2b1b12'; for (const k of [-1, 1]) { g.beginPath(); g.arc(k * u * 0.11, hy - u * 0.04, u * 0.032, 0, 7); g.fill() }
    g.strokeStyle = '#2b1b12'; g.lineWidth = u * 0.028; g.lineCap = 'round'
    for (const k of [-1, 1]) { g.beginPath(); g.moveTo(k * u * 0.05, hy - u * 0.12); g.lineTo(k * u * 0.17, hy - u * 0.12); g.stroke() }
    g.strokeStyle = '#b07a4e'; g.beginPath(); g.moveTo(0, hy - u * 0.04); g.lineTo(u * 0.035, hy + u * 0.08); g.lineTo(-u * 0.01, hy + u * 0.09); g.stroke()
    g.strokeStyle = '#a32c22'; g.lineWidth = u * 0.04; g.beginPath(); g.moveTo(-u * 0.065, hy + u * 0.185); g.quadraticCurveTo(0, hy + u * 0.225, u * 0.065, hy + u * 0.185); g.stroke()
    // Headwear: king's crown, queen's band with a jewel, jack's cap with a feather.
    const top = hy - u * 0.24
    if (rank === 11) {
      g.fillStyle = GOLD; g.beginPath(); g.moveTo(-u * 0.4, top); g.lineTo(-u * 0.47, top - u * 0.4); g.lineTo(-u * 0.2, top - u * 0.2); g.lineTo(0, top - u * 0.5); g.lineTo(u * 0.2, top - u * 0.2); g.lineTo(u * 0.47, top - u * 0.4); g.lineTo(u * 0.4, top); g.closePath(); g.fill()
      g.fillStyle = main; g.fillRect(-u * 0.4, top - u * 0.07, u * 0.8, u * 0.08)
    } else if (rank === 10) {
      g.fillStyle = GOLD; g.beginPath(); g.moveTo(-u * 0.34, top + u * 0.02); g.quadraticCurveTo(-u * 0.26, top - u * 0.28, 0, top - u * 0.42); g.quadraticCurveTo(u * 0.26, top - u * 0.28, u * 0.34, top + u * 0.02); g.quadraticCurveTo(0, top - u * 0.16, -u * 0.34, top + u * 0.02); g.fill()
      g.fillStyle = main; g.beginPath(); g.arc(0, top - u * 0.21, u * 0.07, 0, 7); g.fill()
    } else {
      g.fillStyle = main; g.beginPath(); g.moveTo(-u * 0.42, top + u * 0.03); g.quadraticCurveTo(-u * 0.44, top - u * 0.36, u * 0.05, top - u * 0.34); g.quadraticCurveTo(u * 0.44, top - u * 0.3, u * 0.42, top + u * 0.03); g.fill()
      g.fillStyle = GOLD; g.fillRect(-u * 0.44, top - u * 0.04, u * 0.88, u * 0.1)
      g.strokeStyle = GOLD; g.lineWidth = u * 0.07; g.beginPath(); g.moveTo(u * 0.3, top - u * 0.08); g.quadraticCurveTo(u * 0.62, top - u * 0.3, u * 0.55, top - u * 0.62); g.stroke()
    }
    g.fillStyle = suit % 2 ? RED : INK; suitPath(g, suit, -u * 0.72, -tall + u * 0.34, u * 0.2); g.fill()
    g.restore()
  }
  g.restore()
  g.strokeStyle = main; g.lineWidth = r * 0.045; g.strokeRect(x - r, y - tall, r * 2, tall * 2)
}

/** Draws one card face. `big` is a full card for the hand. The small one, for the board, shows only its number and suit. */
export function drawCard(g: Ctx, card: number, x: number, y: number, w: number, h: number, big: boolean) {
  const suit = suitOf(card), rank = rankOf(card), color = suit % 2 ? RED : INK, cx = x + w / 2, cy = y + h / 2
  const write = (size: number, tx: number, ty: number) => { g.font = `800 ${size}px "Anek Latin Variable"`; g.fontStretch = rank === 8 ? 'condensed' : 'normal'; g.fillText(RANKS[rank], tx, ty) }
  g.save()
  g.beginPath(); g.roundRect(x, y, w, h, w * 0.08); g.fillStyle = IVORY; g.fill()
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = color
  if (!big) {
    write(w * 0.46, x + w * 0.27, y + w * 0.45)
    suitPath(g, suit, x + w * 0.74, y + w * 0.29, w * 0.145); g.fill()
    suitPath(g, suit, cx, y + h * 0.65, w * 0.27); g.fill()
    g.restore()
    return
  }
  for (const half of [0, 1]) {
    g.save(); g.translate(cx, cy); g.rotate(half * Math.PI); g.translate(-cx, -cy); g.fillStyle = color
    write(w * 0.27, x + w * 0.135, y + w * 0.265); suitPath(g, suit, x + w * 0.135, y + w * 0.385, w * 0.077); g.fill()
    g.restore()
  }
  if (rank === 12) { suitPath(g, suit, cx, cy, w * 0.25); g.fill() }
  else if (rank >= 9) {
    court(g, rank, suit, cx, cy, w * 0.255, h * 0.4)
    if (isJack(card)) {
      // The two kinds of jack do different things: plus places anywhere, minus takes a token away.
      const bx = x + w * 0.84, by = y + w * 0.17, r = w * 0.115
      g.beginPath(); g.arc(bx, by, r, 0, 7); g.fillStyle = isWild(card) ? '#2f6b45' : '#a62f22'; g.fill()
      g.fillStyle = '#fff'; g.fillRect(bx - r * 0.56, by - r * 0.13, r * 1.12, r * 0.26)
      if (isWild(card)) g.fillRect(bx - r * 0.13, by - r * 0.56, r * 0.26, r * 1.12)
    }
  } else for (const [px, py] of PIPS[rank + 2]) {
    const ty = y + h * (0.17 + 0.66 * py)
    g.save(); g.translate(x + w * (0.36 + 0.3 * px), ty); if (py > 0.5) g.rotate(Math.PI)
    suitPath(g, suit, 0, 0, w * 0.088); g.fill(); g.restore()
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
  // A running vine with buds and flowers.
  const vine = (len: number, place: (t: number) => void) => {
    const n = Math.round(len / (u * 0.52))
    for (let i = 0; i < n; i++) {
      g.save(); place(((i + 0.5) / n) * len); const s = i % 2 ? 1 : -1
      g.strokeStyle = '#a27a35'; g.lineWidth = u * 0.018; g.beginPath(); g.moveTo(-u * 0.27, 0); g.quadraticCurveTo(0, s * u * 0.13, u * 0.27, 0); g.stroke()
      if (i % 2) { g.fillStyle = i % 4 === 1 ? '#c8553a' : GOLD; for (const k of [-1, 1]) { g.beginPath(); g.ellipse(k * u * 0.05, 0, u * 0.055, u * 0.028, k * 0.6, 0, 7); g.fill() } }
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
      drawToken(g, x + w / 2, y + h / 2, w * 0.45, '#f1e4c6', '#12382f')
    } else drawCard(g, card, x + pad, y + pad, w - pad * 2, h - pad * 2, false)
  })
  return c
}
