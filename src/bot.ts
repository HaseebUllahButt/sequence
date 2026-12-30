import { EMPTY, THROUGH, WINDOWS, canSwap, findLines, isCorner, isDead, isJack, isWind, lineCount, lockedCells, targets, teamOf, type Game, type Level, type Settings } from './rules.ts'

export type Move = { kind: 'play'; card: number; cell: number } | { kind: 'swap'; card: number }

export interface Brain {
  worth: number[] // worth of a row of five that holds k tokens of one team and none of another
  block: number // how much a rival's row matters
  soon: number // extra weight for the rival who moves next
  wild: number // what a place-anywhere jack must earn before it is spent
  wind: number // the same for a take-away jack
  reach: number // extra worth for rows that cards in the hand can fill
  noise: number // how random the choice is
}
export const BRAINS: Record<Level, Brain> = {
  easy: { worth: [1, 2, 3, 5, 8, 30], block: 0, soon: 1, wild: 0, wind: 0, reach: 0, noise: 4 },
  normal: { worth: [1, 4, 12, 40, 160, 1200], block: 0.25, soon: 1, wild: 0, wind: 0, reach: 0, noise: 2 },
  hard: { worth: [1, 5, 24, 120, 610, 40000], block: 0.8, soon: 1.18, wild: 320, wind: 400, reach: 0.95, noise: 0.02 },
}

/** Worth of all open rows through `cell` for `team`, if the cell gets (or loses) that team's token. */
function gain(board: number[], locked: Map<number, number>, cell: number, team: number, B: Brain, reach?: Set<number>): number {
  let sum = 0
  for (const wi of THROUGH[cell]) {
    let have = 0, shared = 0, open = true, held = 0
    for (const c of WINDOWS[wi]) {
      if (c === cell) continue
      if (isCorner(c)) { have++; continue }
      const b = board[c]
      if (b === team) { have++; if (locked.get(c) === team) shared++ }
      else if (b !== EMPTY) { open = false; break }
      else if (reach?.has(c)) held++
    }
    if (!open || shared > 1) continue
    let v = B.worth[have + 1] - B.worth[have]
    if (reach) v *= 1 + held * B.reach
    sum += v
  }
  return sum
}

/** Picks a move from what this seat can see: the board and its own hand. */
export function chooseMove(g: Game, s: Settings, seat: number, level: Level, rnd = Math.random, B: Brain = BRAINS[level]): Move | null {
  const team = teamOf(seat, s), hand = g.hands[seat], lockedSet = lockedCells(g)
  const swaps = canSwap(g, team)
  if (swaps) {
    const dead = hand.find((c) => isDead(g, c))
    if (dead !== undefined && (level !== 'easy' || rnd() < 0.5)) return { kind: 'swap', card: dead }
  }
  const locked = new Map<number, number>()
  for (const l of g.lines) for (const c of l.cells) if (!isCorner(c)) locked.set(c, l.team)

  let reach: Set<number> | undefined
  if (B.reach) {
    reach = new Set()
    for (const c of hand) if (!isJack(c)) for (const t of targets(g, c, team, lockedSet)) reach.add(t)
  }
  const rivals = Array.from({ length: s.teams }, (_, t) => t).filter((t) => t !== team)
  // A rival who moves sooner is a bigger danger.
  const danger = (t: number) => {
    const turns = (t - team + s.teams) % s.teams
    const nearWin = lineCount(g, t) + 1 >= s.lines ? 1.25 : 1
    return B.block * (turns === 1 ? B.soon : 1) * nearWin
  }

  let best: Move | null = null, bestScore = -Infinity
  for (const card of new Set(hand)) {
    for (const cell of targets(g, card, team, lockedSet)) {
      let v = 0
      if (isWind(card)) {
        const victim = g.board[cell]
        v = gain(g.board, locked, cell, victim, B) * danger(victim)
        g.board[cell] = EMPTY
        v += gain(g.board, locked, cell, team, B, reach) * 0.25
        g.board[cell] = victim
        v -= B.wind // keep it for a real threat
      } else {
        v = gain(g.board, locked, cell, team, B, reach)
        for (const t of rivals) v += gain(g.board, locked, cell, t, B) * danger(t)
        g.board[cell] = team
        const made = findLines(g.board, g.lines, cell, team).length
        g.board[cell] = EMPTY
        if (made) v += lineCount(g, team) + made >= s.lines ? 1e6 : 6000
        if (isJack(card)) v -= B.wild
      }
      v += Math.abs(v) * rnd() * B.noise
      if (v > bestScore) { bestScore = v; best = { kind: 'play', card, cell } }
    }
  }
  if (best) return best
  const dead = hand.find((c) => isDead(g, c))
  return dead !== undefined && swaps ? { kind: 'swap', card: dead } : null
}
