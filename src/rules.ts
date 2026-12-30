// Pure game rules. The server and the browser both use this file.
// Card code = suit * 13 + rank. Suits: 0 spade, 1 heart, 2 club, 3 diamond.
// Ranks: 0 is "2" ... 8 is "10", 9 is J, 10 is Q, 11 is K, 12 is A.
export const CORNER = -1
export const EMPTY = -1
export const JACK = 9

export type Level = 'easy' | 'normal' | 'hard'
export interface Settings {
  teams: 2 | 3
  perTeam: 1 | 2
  lines: number // lines needed to win
  hand: number // 0 = automatic
  timer: number // seconds per turn, 0 = off
  level: Level
  board: 'classic' | 'shuffled'
  mode: 'normal' | 'manual' // manual: players draw, swap and shuffle with their own hands
}
export interface Line { team: number; cells: number[] }
export interface Last { seat: number; card: number; cell: number; kind: 'place' | 'remove' | 'swap' | 'pass'; team: number; lines: number[][] }
export interface Game {
  layout: number[]
  board: number[] // team per cell, or EMPTY
  lines: Line[]
  hands: number[][]
  deck: number[]
  discard: number[]
  turn: number
  swapped: boolean
  passes: number
  winner: number | null // team, or -1 for a draw
  last: Last | null
  shown: (number | null)[] // the last card each seat played
  n: number // counts turns and swaps
  early: number[] // manual: seats that lost a card by playing before their turn
  act: Act | null // the newest thing that happened at the two piles
}
export interface Act { id: number; seat: number; kind: 'draw' | 'shuffle' | 'early'; card: number }

export const DEFAULTS: Settings = { teams: 3, perTeam: 1, lines: 1, hand: 0, timer: 0, level: 'normal', board: 'classic', mode: 'normal' }

export const suitOf = (c: number) => Math.floor(c / 13)
export const rankOf = (c: number) => c % 13
export const isJack = (c: number) => rankOf(c) === JACK
/** Club and diamond jacks place anywhere. Spade and heart jacks take a token away. */
export const isWild = (c: number) => isJack(c) && suitOf(c) >= 2
export const isWind = (c: number) => isJack(c) && suitOf(c) < 2
export const isCorner = (cell: number) => cell === 0 || cell === 9 || cell === 90 || cell === 99

export const autoHand = (seats: number) => (seats <= 2 ? 7 : seats <= 4 ? 6 : 5)
export const autoLines = (teams: number) => (teams === 2 ? 2 : 1)

const pool = new Uint32Array(512)
let used = pool.length
/** True random numbers from the machine's secure source, from 0 up to 1, in 2^53 even steps. */
export function trueRandom(): number {
  if (used >= pool.length) { crypto.getRandomValues(pool); used = 0 }
  return ((pool[used++] >>> 5) * 67108864 + (pool[used++] >>> 6)) / 9007199254740992
}

/** Fisher-Yates: every order of the cards has the same chance. */
export function shuffle<T>(a: T[], rnd = trueRandom): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** The order of the cards on the printed board. The four corners are free. */
const PRINTED = `
  ** 2S 3S 4S 5S 6S 7S 8S 9S **
  6C 5C 4C 3C 2C AH KH QH TH TS
  7C AS 2D 3D 4D 5D 6D 7D 9H QS
  8C KS 6C 5C 4C 3C 2C 8D 8H KS
  9C QS 7C 6H 5H 4H AH 9D 7H AS
  TC TS 8C 7H 2H 3H KH TD 6H 2D
  QC 9S 9C 8H 9H TH QH QD 5H 3D
  KC 8S TC QC KC AC AD KD 4H 4D
  AC 7S 6S 5S 4S 3S 2S 2H 3H 5D
  ** AD KD QD TD 9D 8D 7D 6D **`

export function makeLayout(kind: Settings['board'], rnd = trueRandom): number[] {
  const cards = PRINTED.trim().split(/\s+/).map((c) => (c === '**' ? CORNER : 'SHCD'.indexOf(c[1]) * 13 + '23456789TJQKA'.indexOf(c[0])))
  if (kind === 'classic') return cards
  const mixed = shuffle(cards.filter((c) => c !== CORNER), rnd)
  return cards.map((c) => (c === CORNER ? CORNER : mixed.pop()!))
}

/** All rows of five on the board: 192 of them. */
export const WINDOWS: number[][] = []
/** For each cell, the rows of five that use it. */
export const THROUGH: number[][] = Array.from({ length: 100 }, () => [])
for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [-1, 1]])
  for (let y = 0; y < 10; y++)
    for (let x = 0; x < 10; x++) {
      const ex = x + dx * 4, ey = y + dy * 4
      if (ex < 0 || ex > 9 || ey > 9) continue
      const w = [0, 1, 2, 3, 4].map((k) => (y + dy * k) * 10 + x + dx * k)
      for (const c of w) THROUGH[c].push(WINDOWS.length)
      WINDOWS.push(w)
    }

export function lockedCells(g: Pick<Game, 'lines'>): Set<number> {
  const s = new Set<number>()
  for (const l of g.lines) for (const c of l.cells) if (!isCorner(c)) s.add(c)
  return s
}

/** New lines that a token at `cell` completes. A new line may share one token with an old one. */
export function findLines(board: number[], lines: Line[], cell: number, team: number): number[][] {
  const locked = new Set<number>()
  for (const l of lines) if (l.team === team) for (const c of l.cells) if (!isCorner(c)) locked.add(c)
  const found: number[][] = []
  for (;;) {
    let best: number[] | null = null, bestShare = 2
    for (const wi of THROUGH[cell]) {
      const w = WINDOWS[wi]
      let share = 0, ok = true
      for (const c of w) {
        if (isCorner(c)) continue
        if (board[c] !== team) { ok = false; break }
        if (locked.has(c)) share++
      }
      if (ok && share < bestShare) { best = w; bestShare = share }
    }
    if (!best) return found
    found.push(best)
    for (const c of best) if (!isCorner(c)) locked.add(c)
  }
}

export const teamOf = (seat: number, s: Pick<Settings, 'teams'>) => seat % s.teams
export const lineCount = (g: Pick<Game, 'lines'>, team: number) => g.lines.reduce((n, l) => n + (l.team === team ? 1 : 0), 0)

export function newGame(s: Settings, rnd = trueRandom): Game {
  const seats = s.teams * s.perTeam
  const deck: number[] = []
  for (let d = 0; d < 2; d++) for (let c = 0; c < 52; c++) deck.push(c)
  shuffle(deck, rnd)
  const size = s.hand || autoHand(seats)
  const hands = Array.from({ length: seats }, () => deck.splice(-size))
  return {
    layout: makeLayout(s.board, rnd), board: new Array(100).fill(EMPTY), lines: [], hands, deck, discard: [],
    turn: Math.floor(rnd() * seats), swapped: false, passes: 0, winner: null, last: null, shown: new Array(seats).fill(null), n: 0, early: [], act: null,
  }
}

type View = Pick<Game, 'layout' | 'board' | 'lines'>

/** Cells where `card` can be played by `team`. */
export function targets(g: View, card: number, team: number, locked = lockedCells(g)): number[] {
  const out: number[] = []
  for (let c = 0; c < 100; c++) {
    if (isCorner(c)) continue
    const b = g.board[c]
    if (isWild(card) ? b === EMPTY : isWind(card) ? b !== EMPTY && b !== team && !locked.has(c) : b === EMPTY && g.layout[c] === card) out.push(c)
  }
  return out
}

/** A dead card has both of its places covered. */
export const isDead = (g: View, card: number) => !isJack(card) && !g.layout.some((l, c) => l === card && g.board[c] === EMPTY)

const note = (g: Game, seat: number, kind: Act['kind'], card = -1) => { g.act = { id: (g.act?.id ?? 0) + 1, seat, kind, card } }

/** Makes a new bank from the used cards. */
function renew(g: Game, seat: number, rnd: () => number) {
  g.deck = shuffle(g.discard, rnd)
  g.discard = []
  note(g, seat, 'shuffle')
}

function draw(g: Game, seat: number, rnd: () => number) {
  if (!g.deck.length && g.discard.length) renew(g, seat, rnd)
  const c = g.deck.pop()
  if (c !== undefined) g.hands[seat].push(c)
}

/** Manual: how many cards this seat can still draw. */
export const owed = (g: Game, s: Settings, seat: number) =>
  s.mode === 'manual' ? Math.max(0, Math.min((s.hand || autoHand(g.hands.length)) - g.hands[seat].length, g.deck.length + g.discard.length)) : 0

/** Can this seat place, take away, swap or draw anything? */
export function canAct(g: Game, seat: number, s: Settings): boolean {
  if (owed(g, s, seat)) return true
  const team = teamOf(seat, s), locked = lockedCells(g)
  return g.hands[seat].some((c) => targets(g, c, team, locked).length > 0 || (!g.swapped && isDead(g, c)))
}

/** True when no card left in the game has a place on the board, for any team. */
function stuck(g: Game, s: Settings): boolean {
  const locked = lockedCells(g), left = new Set([...g.hands.flat(), ...g.deck, ...g.discard])
  for (const card of left) for (let t = 0; t < s.teams; t++) if (targets(g, card, t, locked).length) return false
  return true
}

function endTurn(g: Game, s: Settings) {
  const seats = g.hands.length
  // `passes` counts swaps since the last played card. It stops a game that only swaps.
  if (g.passes < seats * 12 && !(g.passes && stuck(g, s))) for (let i = 0; i < seats; i++) {
    g.turn = (g.turn + 1) % seats
    g.swapped = false
    g.early = (g.early ?? []).filter((x) => x !== g.turn)
    if (canAct(g, g.turn, s)) return
  }
  // Nobody can move: most lines wins, equal lines is a draw.
  const score = Array.from({ length: s.teams }, (_, t) => lineCount(g, t))
  const top = Math.max(...score)
  g.winner = score.filter((x) => x === top).length === 1 ? score.indexOf(top) : -1
}

/** Plays a card. Returns an error text, or null when the move was made. */
export function play(g: Game, s: Settings, seat: number, card: number, cell: number, rnd = trueRandom): string | null {
  if (g.winner !== null) return 'The game is over'
  if (g.turn !== seat) return 'It is not your turn'
  const at = g.hands[seat].indexOf(card)
  if (at < 0) return 'You do not have that card'
  const team = teamOf(seat, s)
  if (!Number.isInteger(cell) || !targets(g, card, team).includes(cell)) return 'That card cannot go there'
  g.hands[seat].splice(at, 1)
  // A used one-eyed jack leaves the game. Other cards can come back when the pack runs out.
  if (!isWind(card)) g.discard.push(card)
  g.shown[seat] = card
  g.passes = 0
  g.n++
  let made: number[][] = []
  if (isWind(card)) {
    g.last = { seat, card, cell, kind: 'remove', team: g.board[cell], lines: [] }
    g.board[cell] = EMPTY
  } else {
    g.board[cell] = team
    made = findLines(g.board, g.lines, cell, team)
    for (const cells of made) g.lines.push({ team, cells })
    g.last = { seat, card, cell, kind: 'place', team, lines: made }
  }
  if (s.mode !== 'manual') draw(g, seat, rnd)
  if (made.length && lineCount(g, team) >= s.lines) g.winner = team
  else endTurn(g, s)
  return null
}

/** Swaps one dead card for a new one. Allowed once in a turn. */
export function swap(g: Game, s: Settings, seat: number, card: number, rnd = trueRandom): string | null {
  if (g.winner !== null) return 'The game is over'
  if (g.turn !== seat) return 'It is not your turn'
  if (g.swapped) return 'You can swap one card in a turn'
  const at = g.hands[seat].indexOf(card)
  if (at < 0) return 'You do not have that card'
  if (!isDead(g, card)) return 'That card still has a free place'
  g.hands[seat].splice(at, 1)
  g.discard.push(card)
  g.swapped = true
  g.passes++
  g.n++
  g.last = { seat, card, cell: -1, kind: 'swap', team: teamOf(seat, s), lines: [] }
  if (s.mode !== 'manual') draw(g, seat, rnd)
  if (!canAct(g, seat, s)) endTurn(g, s)
  return null
}

/** Manual: takes the top card of the bank. */
export function take(g: Game, s: Settings, seat: number): string | null {
  if (g.winner !== null) return 'The game is over'
  if (!owed(g, s, seat)) return null // a second tap
  if (!g.deck.length) return 'The bank is empty. Shuffle it first.'
  g.hands[seat].push(g.deck.pop()!)
  note(g, seat, 'draw')
  if (g.turn === seat && !canAct(g, seat, s)) endTurn(g, s)
  return null
}

/** Manual: when the bank is empty, any player can shuffle the used cards into it. */
export function reshuffle(g: Game, s: Settings, seat: number, rnd = trueRandom): string | null {
  if (g.winner !== null || s.mode !== 'manual') return 'You cannot shuffle now'
  if (!g.deck.length && g.discard.length) renew(g, seat, rnd)
  return null
}

/** Manual: a card played before its turn is lost. This can happen once between two turns, so nobody can use it to change a whole hand. */
export function tooEarly(g: Game, s: Settings, seat: number, card: number): string | null {
  if (g.winner !== null) return 'The game is over'
  const at = g.hands[seat].indexOf(card)
  if (s.mode !== 'manual' || at < 0 || isDead(g, card) || g.early?.includes(seat)) return 'It is not your turn'
  g.hands[seat].splice(at, 1)
  g.discard.push(card)
  g.early = [...(g.early ?? []), seat]
  note(g, seat, 'early', card)
  return null
}

/** Manual: a bot, or the room for an absent player, fills the hand. */
export function refill(g: Game, s: Settings, seat: number, rnd = trueRandom) {
  if (g.winner !== null || !owed(g, s, seat)) return
  while (owed(g, s, seat)) draw(g, seat, rnd)
  if (g.turn === seat && !canAct(g, seat, s)) endTurn(g, s)
}
