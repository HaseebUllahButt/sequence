import test from 'node:test'
import assert from 'node:assert/strict'
import * as R from '../src/rules.ts'
import { S, seeded } from './play.ts'

test('the board has each card twice, no jacks, four free corners', () => {
  for (const kind of ['classic', 'shuffled'] as const) {
    const l = R.makeLayout(kind, seeded(3)), seen = new Map<number, number>()
    l.forEach((c, i) => { if (R.isCorner(i)) assert.equal(c, -1); else seen.set(c, (seen.get(c) ?? 0) + 1) })
    assert.equal(seen.size, 48)
    for (const [c, n] of seen) { assert.equal(n, 2); assert.ok(!R.isJack(c)) }
  }
  assert.equal(R.WINDOWS.length, 192)
})

test('five in a row makes a line, and a corner counts for everyone', () => {
  const b = new Array(100).fill(-1)
  for (const c of [1, 2, 3, 4]) b[c] = 0
  assert.deepEqual(R.findLines(b, [], 4, 0), [[0, 1, 2, 3, 4]])
  assert.deepEqual(R.findLines(b, [], 4, 1), [])
})

test('a second line may share one token only', () => {
  const b = new Array(100).fill(-1)
  for (let c = 20; c < 26; c++) b[c] = 0
  const first = [{ team: 0, cells: [20, 21, 22, 23, 24] }]
  assert.equal(R.findLines(b, first, 25, 0).length, 0)
  for (let c = 26; c < 29; c++) b[c] = 0
  assert.deepEqual(R.findLines(b, first, 28, 0), [[24, 25, 26, 27, 28]])
  const nine = new Array(100).fill(-1)
  for (let c = 20; c < 29; c++) nine[c] = 0
  assert.equal(R.findLines(nine, [], 24, 0).length, 2)
})

test('a jack cannot remove a token in a finished line, or your own', () => {
  const s = S({ teams: 2, lines: 2 }), g = R.newGame(s, seeded(1))
  g.turn = 0
  for (const c of [20, 21, 22, 23, 24, 40]) g.board[c] = 1
  g.board[50] = 0
  g.lines.push({ team: 1, cells: [20, 21, 22, 23, 24] })
  g.hands[0][0] = R.JACK
  assert.deepEqual(R.targets(g, R.JACK, 0), [40])
  assert.ok(R.play(g, s, 0, R.JACK, 22))
  assert.equal(R.play(g, s, 0, R.JACK, 40), null)
  assert.equal(g.board[40], -1)
})

test('every dead card can be swapped in one turn', () => {
  const s = S({ teams: 2 }), g = R.newGame(s, seeded(2))
  g.turn = 0
  const card = g.layout[1]
  g.hands[0] = [card, card, 23, 24]
  assert.ok(R.swap(g, s, 0, card))
  g.layout.forEach((l, c) => { if (l === card) g.board[c] = c === 1 ? 0 : 1 })
  assert.equal(R.swap(g, s, 0, card), null)
  assert.equal(R.swap(g, s, 0, card), null)
  assert.equal(g.hands[0].length, 4)
  assert.equal(g.turn, 0)
  assert.deepEqual(g.discard, [card, card])
})

test('a used jack goes to the used cards, and only its player draws a card', () => {
  const s = S({ teams: 2 }), g = R.newGame(s)
  g.turn = 0
  g.board[40] = 1
  g.hands[0][0] = R.JACK
  const size = g.hands[0].length, rival = [...g.hands[1]]
  g.deck = [5]
  assert.equal(R.play(g, s, 0, R.JACK, 40), null)
  assert.equal(g.hands[0].length, size)
  assert.deepEqual(g.hands[1], rival)
  assert.equal(g.discard.at(-1), R.JACK)
})

test('the shuffle gives every card the same chance in every place', () => {
  const rounds = 40000, n = 26, seen = Array.from({ length: n }, () => new Array<number>(n).fill(0))
  let pairs = 0
  for (let i = 0; i < rounds; i++) {
    const d = R.shuffle(Array.from({ length: n }, (_, k) => k))
    d.forEach((card, place) => { seen[card][place]++; if (place && card === d[place - 1] + 1) pairs++ })
  }
  const want = rounds / n, chi = seen.flat().reduce((t, x) => t + (x - want) ** 2 / want, 0), free = (n - 1) ** 2
  const off = (chi - free) / Math.sqrt(2 * free), next = pairs / rounds
  console.log('evenness score', off.toFixed(2), '(fair is -5 to 5); neighbours kept', next.toFixed(3), '(fair is', ((n - 1) / n).toFixed(3) + ')')
  assert.ok(Math.abs(off) < 5)
  assert.ok(Math.abs(next - (n - 1) / n) < 0.03)
})

test('manual: you draw your own card, lose a card played early, and shuffle an empty bank', () => {
  const s = S({ teams: 2, mode: 'manual' }), g = R.newGame(s)
  const size = g.hands[0].length, place = (seat: number) => { const c = g.hands[seat].find((x) => !R.isWind(x) && !R.isDead(g, x))!; return [c, R.targets(g, c, seat)[0]] as const }
  g.turn = 0
  g.hands[0][0] = 0; g.hands[1][0] = 1
  assert.equal(R.play(g, s, 0, ...place(0)), null)
  assert.equal(g.hands[0].length, size - 1) // no card comes by itself
  assert.equal(R.take(g, s, 0), null)
  assert.equal(g.hands[0].length, size)
  assert.equal(R.take(g, s, 0), null) // a second tap gives nothing
  assert.equal(g.hands[0].length, size)

  const [card] = place(0), board = [...g.board]
  assert.equal(R.tooEarly(g, s, 0, card), null)
  assert.equal(g.discard.at(-1), card)
  assert.deepEqual(g.board, board)
  assert.equal(g.turn, 1)
  assert.ok(R.tooEarly(g, s, 0, place(0)[0])) // once between two turns

  g.discard.push(...g.deck.splice(0))
  const n = g.discard.length
  assert.ok(R.take(g, s, 0))
  assert.equal(R.reshuffle(g, s, 1), null)
  assert.equal(g.deck.length, n)
  assert.equal(R.take(g, s, 0), null)
  assert.equal(g.hands[0].length, size)
})
