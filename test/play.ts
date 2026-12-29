import assert from 'node:assert/strict'
import * as R from '../src/rules.ts'
import { chooseMove } from '../src/bot.ts'

export const S = (o: Partial<R.Settings> = {}): R.Settings => ({ ...R.DEFAULTS, ...o })
export function seeded(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}

export function match(s: R.Settings, levels: R.Level[], seed: number) {
  const rnd = seeded(seed), g = R.newGame(s, rnd)
  let steps = 0, gone = 0
  while (g.winner === null) {
    assert.ok(++steps < 3000, 'game never ends')
    const seat = g.turn, m = chooseMove(g, s, seat, levels[seat % s.teams], rnd)
    assert.ok(m, 'a seat with the turn always has a move')
    assert.equal(m.kind === 'play' ? R.play(g, s, seat, m.card, m.cell, rnd) : R.swap(g, s, seat, m.card, rnd), null)
    if (s.mode === 'manual') {
      // Now and then a player loses a card by playing early. Then everybody draws.
      const e = (seat + 1) % g.hands.length, card = g.hands[e][0]
      if (g.turn !== e && steps % 5 === 0 && card !== undefined) R.tooEarly(g, s, e, card)
      for (let i = 0; i < g.hands.length; i++) while (g.winner === null && R.owed(g, s, i)) assert.equal(g.deck.length ? R.take(g, s, i) : R.reshuffle(g, s, i, rnd), null)
    }
    if (m.kind === 'play' && R.isWind(m.card)) gone++
    const cards = gone + g.deck.length + g.discard.length + g.hands.reduce((n, h) => n + h.length, 0)
    assert.equal(cards, 104)
  }
  return g.winner
}

