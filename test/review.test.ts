import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../src/rules.ts'
import { chooseMove } from '../src/bot.ts'
import { frames, review } from '../src/review.ts'
import { S, seeded } from './play.ts'
import type { Saved, Step } from '../src/proto.ts'

const L = R.makeLayout('classic'), at = (cell: number) => L[cell]
const saved = (steps: Step[], o: Partial<R.Settings> = {}): Saved => ({ id: 'x', at: 0, seat: 0, names: ['You', 'Bot 1'], settings: S({ teams: 2, lines: 1, ...o }), winner: 1, layout: null, steps })
const me = (p: number, h: number[] = []): Step => ({ s: 0, c: at(p), p, h: [at(p), ...h] }), bot = (p: number): Step => ({ s: 1, c: at(p), p })

test('a rival row that could be stopped is a missed block', () => {
  const r = review(saved([bot(41), me(3), bot(42), me(16), bot(43), me(78, [at(45)]), bot(44), me(81), bot(45)]))
  const b = r.moments.filter((m) => m.kind === 'block')
  assert.equal(b.length, 1)
  assert.deepEqual([b[0].at, b[0].cells, b[0].have, b[0].later, b[0].win], [5, [45], 3, 2, true])
  assert.equal(r.unlucky, 0)
})
test('a rival row that no card could stop is bad luck', () => {
  const r = review(saved([bot(41), me(3), bot(42), me(16), bot(43), me(12), bot(44), me(81), bot(45)]))
  assert.equal(r.moments.filter((m) => m.kind === 'block').length, 0)
  assert.equal(r.unlucky, 1)
})
test('a row that was not finished is a missed row', () => {
  const r = review(saved([me(41), bot(3), me(42), bot(16), me(43), bot(78), me(44), bot(81), me(6, [at(45)])]))
  assert.deepEqual(r.moments.filter((m) => m.kind === 'row').map((m) => [m.at, m.cells, m.win]), [[8, [45], true]])
})
test('the saved moves rebuild every game', () => {
  for (let k = 0; k < 40; k++) {
    const s = S({ teams: k % 2 ? 3 : 2, lines: 2, board: k % 3 ? 'classic' : 'shuffled' }), rnd = seeded(k), g = R.newGame(s, rnd), steps: Step[] = []
    while (g.winner === null) {
      const seat = g.turn, h = [...g.hands[seat]], m = chooseMove(g, s, seat, 'normal', rnd)!
      m.kind === 'play' ? R.play(g, s, seat, m.card, m.cell, rnd) : R.swap(g, s, seat, m.card, rnd)
      steps.push({ s: seat, c: g.last!.card, p: g.last!.cell, h })
    }
    const all = frames({ ...saved(steps), settings: s, layout: g.layout }), end = all[all.length - 1]
    assert.deepEqual(end.board, g.board)
    assert.deepEqual(end.lines, g.lines)
    for (const m of review({ ...saved(steps), settings: s, layout: g.layout }).moments) assert.ok(steps[m.at].h!.includes(m.card) && m.cells.every((c) => R.targets(all[m.at], m.card, 0).includes(c)))
  }
})
