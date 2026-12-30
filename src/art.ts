// All drawn art: the chinar leaf, the suits, the card faces and the board top.
import { JACK, isCorner, isJack, isWild, rankOf, suitOf } from './rules.ts'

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
export function leafPath(size = 24): string {
  let d = ''
  const f = (n: number) => n.toFixed(2)
  traceLeaf({ moveTo: (x, y) => (d += `M${f(x)} ${f(y)}`), lineTo: (x, y) => (d += `L${f(x)} ${f(y)}`), quadraticCurveTo: (a, b, x, y) => (d += `Q${f(a)} ${f(b)} ${f(x)} ${f(y)}`) }, size / 2, size / 2, size * 0.5)
  return d + 'Z'
}

type Ctx = CanvasRenderingContext2D
/** A flat printed token with the chinar logo, for the four corners of the board. */
export function drawToken(g: Ctx, x: number, y: number, r: number, chip: string, light: string) {
  g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = chip; g.fill()
  g.beginPath(); traceLeaf(g, x, y, r * 0.76); g.closePath(); g.fillStyle = light; g.fill()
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

// Kings, queens and jacks: the traditional faces from Byron Knoll's vector-playing-cards, which are in the public domain.
// One picture holds all twelve: a column for each suit, a row for each of jack, queen and king.
export const FACE_W = 150, FACE_H = 242
let faces: CanvasImageSource | null = null
export const setFaces = (f: CanvasImageSource) => { faces = f }
/** Draws a face. `part` is how much of its height to show, from the top. */
function court(g: Ctx, rank: number, suit: number, x: number, y: number, w: number, part: number) {
  if (!faces) return
  g.save(); g.globalCompositeOperation = 'multiply'
  g.drawImage(faces, suit * FACE_W, (rank - JACK) * FACE_H, FACE_W, FACE_H * part, x, y, w, ((w * FACE_H) / FACE_W) * part)
  g.restore()
}

/** Draws one card face. `big` is a full card for the hand. The small one, for the board, has one large mark or face. */
export function drawCard(g: Ctx, card: number, x: number, y: number, w: number, h: number, big: boolean) {
  const suit = suitOf(card), rank = rankOf(card), color = suit % 2 ? RED : INK, cx = x + w / 2, cy = y + h / 2
  const write = (size: number, tx: number, ty: number) => { g.font = `800 ${size}px "Rubik Variable"`; g.save(); g.translate(tx, ty); if (rank === 8) g.scale(0.82, 1); g.fillText(RANKS[rank], 0, 0); g.restore() }
  g.save()
  g.beginPath(); g.roundRect(x, y, w, h, w * 0.08); g.fillStyle = IVORY; g.fill()
  g.textBaseline = 'alphabetic'; g.textAlign = 'center'; g.fillStyle = color
  if (!big) {
    write(w * 0.46, x + w * 0.27, y + w * 0.45)
    suitPath(g, suit, x + w * 0.74, y + w * 0.29, w * 0.145); g.fill()
    if (rank === 10 || rank === 11) {
      g.beginPath(); g.roundRect(x, y, w, h, w * 0.08); g.clip()
      court(g, rank, suit, x + w * 0.04, y + h - w * 0.74, w * 0.92, 0.5)
    }
    else { suitPath(g, suit, cx, y + h * 0.65, w * 0.27); g.fill() }
    g.restore()
    return
  }
  const face = rank >= 9 && rank < 12, size = face ? 0.215 : 0.27, side = face ? 0.092 : 0.135
  for (const half of [0, 1]) {
    g.save(); g.translate(cx, cy); g.rotate(half * Math.PI); g.translate(-cx, -cy); g.fillStyle = color
    write(w * size, x + w * side, y + w * (size - 0.005)); suitPath(g, suit, x + w * side, y + w * size * 1.42, w * size * 0.28); g.fill()
    g.restore()
  }
  if (rank === 12) { suitPath(g, suit, cx, cy, w * 0.25); g.fill() }
  else if (rank >= 9) {
    const pw = w * 0.66
    const ph = (pw * FACE_H) / FACE_W
    court(g, rank, suit, cx - pw / 2, cy - ph / 2, pw, 1)
    g.strokeStyle = INK; g.lineWidth = w * 0.007; g.strokeRect(cx - pw / 2, cy - ph / 2, pw, ph)
    if (isJack(card)) {
      // The two kinds of jack do different things, so each one says what it does.
      const bh = w * 0.2
      g.fillStyle = isWild(card) ? '#2f6b45' : '#a62f22'; g.fillRect(x, cy - bh / 2, w, bh)
      g.fillStyle = '#fff'; g.font = `800 ${w * 0.16}px "Rubik Variable"`
      g.fillText(isWild(card) ? 'WILD' : 'REMOVE', cx, cy + w * 0.055)
    }
  } else for (const [px, py] of PIPS[rank + 2]) {
    const ty = y + h * (0.17 + 0.66 * py)
    g.save(); g.translate(x + w * (0.36 + 0.3 * px), ty); if (py > 0.5) g.rotate(Math.PI)
    suitPath(g, suit, 0, 0, w * 0.088); g.fill(); g.restore()
  }
  g.restore()
}

const cache = new Map<number, string>(), kept: HTMLImageElement[] = []
function cardCanvas(card: number) {
  const c = document.createElement('canvas'); c.width = 220; c.height = 308
  drawCard(c.getContext('2d', { willReadFrequently: true })!, card, 0, 0, 220, 308, true)
  return c
}
/** A card face as an image address, for the hand. */
export function cardImage(card: number): string {
  let u = cache.get(card)
  if (!u) {
    u = cardCanvas(card).toDataURL('image/png')
    if (faces) cache.set(card, u)
  }
  return u
}
/** Makes all card faces for the hand while the game rests, so a new card shows at once. The browser packs them beside the page. */
export async function warmCards() {
  for (let card = 0; card < 52; card++) {
    if (cache.has(card)) continue
    await rest()
    const b = await new Promise<Blob | null>((ok) => cardCanvas(card).toBlob(ok))
    if (!b || cache.has(card)) continue
    const i = new Image()
    i.src = URL.createObjectURL(b)
    await i.decode().catch(() => {})
    kept.push(i)
    cache.set(card, i.src)
  }
}
/** Waits for a moment when the browser has nothing to do. */
export const rest = () => new Promise<void>((go) => ('requestIdleCallback' in window ? requestIdleCallback(() => go(), { timeout: 1500 }) : setTimeout(go, 24)))

export const CELL_W = 0.78, CELL_H = 1, MARGIN = 0.42
export const BOARD_W = CELL_W * 10 + MARGIN * 2, BOARD_H = CELL_H * 10 + MARGIN * 2

/** The full board top: lacquer, gold flower border, 96 cards, 4 leaf corners. */
export function drawBoard(layout: number[], width: number): HTMLCanvasElement {
  const parts = boardParts(layout, width)
  for (;;) { const p = parts.next(); if (p.done) return p.value }
}
/** The same drawing in about 60 small parts, so that the game can go on between them. */
export function* boardParts(layout: number[], width: number): Generator<void, HTMLCanvasElement> {
  const u = width / BOARD_W, c = document.createElement('canvas')
  c.width = width; c.height = Math.round(BOARD_H * u)
  const g = c.getContext('2d', { willReadFrequently: true })!, W = c.width, H = c.height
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
  vine(W - m, (t) => g.translate(m / 2 + t, m * 0.58)); yield; vine(W - m, (t) => g.translate(m / 2 + t, H - m * 0.58)); yield
  vine(H - m, (t) => { g.translate(m * 0.58, m / 2 + t); g.rotate(Math.PI / 2) }); vine(H - m, (t) => { g.translate(W - m * 0.58, m / 2 + t); g.rotate(Math.PI / 2) })
  const pad = u * 0.028
  for (const [i, card] of layout.entries()) {
    if (i % 2 === 0) yield
    const x = m + (i % 10) * CELL_W * u, y = m + Math.floor(i / 10) * CELL_H * u, w = CELL_W * u, h = CELL_H * u
    if (isCorner(i)) {
      drawToken(g, x + w / 2, y + h / 2, w * 0.45, '#f1e4c6', '#12382f')
    } else drawCard(g, card, x + pad, y + pad, w - pad * 2, h - pad * 2, false)
  }
  return c
}
