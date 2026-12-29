import test from 'node:test'
import { S, match } from './play.ts'

test('bots finish every room size', () => {
  for (const teams of [2, 3] as const) for (const perTeam of [1, 2] as const) for (const lines of [1, 2, 3])
    for (let i = 0; i < 6; i++) match(S({ teams, perTeam, lines, board: i % 2 ? 'shuffled' : 'classic' }), ['hard', 'normal', 'easy'], i * 97 + lines)
})

test('bots finish manual games', () => {
  for (const teams of [2, 3] as const) for (const perTeam of [1, 2] as const) for (const lines of [1, 2, 3])
    for (let i = 0; i < 3; i++) match(S({ teams, perTeam, lines, mode: 'manual' }), ['hard', 'normal', 'easy'], i * 71 + lines)
})
