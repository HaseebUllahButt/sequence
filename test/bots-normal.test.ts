import test from 'node:test'
import assert from 'node:assert/strict'
import { S, match } from './play.ts'

test('normal bots beat easy bots', () => {
  const s = S({ teams: 2, lines: 2 })
  let won = 0, drawn = 0
  for (let i = 0; i < 240; i++) {
    const r = match(s, i % 2 ? ['normal', 'easy'] : ['easy', 'normal'], i + 1000)
    if (r === -1) drawn++
    else if (r === (i % 2 ? 0 : 1)) won++
  }
  const rate = won / (240 - drawn)
  console.log('normal wins', rate.toFixed(2))
  assert.ok(rate > 0.55)
})
