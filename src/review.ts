// Looks back at a finished game and finds the moves that could be better.
import { THROUGH, WINDOWS, findLines, isCorner, isJack, isWild, isWind, lineCount, lockedCells, makeLayout, targets, teamOf, type Line, type Settings } from './rules.ts'
import type { Saved } from './proto.ts'

export type Kind = 'row' | 'block' | 'jack' | 'stuck'
/** One move that could be better. `at` is its place in the game, `card` and `cells` are the better move, `line` is the row in question. */
export interface Moment { at: number; kind: Kind; card: number; cells: number[]; line: number[]; have: number; rival: number; later: number; win: boolean }
export interface Frame { layout: number[]; board: number[]; lines: Line[] }

/** The board before each move, and at last the final board. */
export function frames(r: Saved): Frame[] {
  const layout = r.layout ?? makeLayout('classic'), out: Frame[] = [{ layout, board: new Array(100).fill(-1), lines: [] }]
  for (const m of r.steps) {
    const was = out[out.length - 1], team = teamOf(m.s, r.settings)
    if (m.p < 0) { out.push(was); continue }
    const board = [...was.board], lines = [...was.lines]
    if (isWind(m.c)) board[m.p] = -1
    else { board[m.p] = team; for (const cells of findLines(board, lines, m.p, team)) lines.push({ team, cells }) }
    out.push({ layout, board, lines })
  }
  return out
}

/** The fullest row of five through `cell` that `team` can still finish: its cells, and how many it holds beside `cell`. */
function best(f: Frame, cell: number, team: number, locked = lockedCells(f)): { line: number[]; have: number } | null {
  let top: { line: number[]; have: number } | null = null
  for (const w of THROUGH[cell]) {
    const line = WINDOWS[w], rest = line.filter((c) => c !== cell)
    if (rest.some((c) => !isCorner(c) && f.board[c] !== -1 && f.board[c] !== team) || rest.filter((c) => locked.has(c)).length > 1) continue
    const have = rest.filter((c) => isCorner(c) || f.board[c] === team).length
    if (!top || have > top.have) top = { line, have }
  }
  return top
}

export function review(r: Saved): { moments: Moment[]; unlucky: number } {
  const all = frames(r), me = teamOf(r.seat, r.settings), found = new Map<number, Moment>()
  const mine = r.steps.map((m, i) => ({ m, i })).filter(({ m }) => m.s === r.seat && m.h && !m.x)
  const add = (m: Omit<Moment, 'rival' | 'later' | 'win'> & Partial<Moment>) => { if (!found.has(m.at)) found.set(m.at, { rival: -1, later: 0, win: false, ...m }) }
  const makes = (i: number, card: number, cell: number) => {
    if (isWind(card)) return []
    const board = [...all[i].board]
    board[cell] = me
    return findLines(board, all[i].lines, cell, me)
  }

  // Rows that this player could finish, but did not.
  for (const { m, i } of mine) {
    if (m.p < 0 || makes(i, m.c, m.p).length) continue
    for (const card of [...new Set(m.h!)].sort((a, b) => +isJack(a) - +isJack(b))) {
      const cell = targets(all[i], card, me).find((c) => makes(i, card, c).length)
      if (cell === undefined) continue
      const made = makes(i, card, cell)
      add({ at: i, kind: 'row', card, cells: [cell], line: made[0], have: 4, win: lineCount(all[i], me) + made.length >= r.settings.lines })
      break
    }
  }

  // Rows that a rival finished: the last turn when this player could stop them. A row that nobody could stop is bad luck.
  let unlucky = 0
  r.steps.forEach((x, j) => {
    const team = teamOf(x.s, r.settings)
    if (team === me) return
    for (const { cells: line } of all[j + 1].lines.slice(all[j].lines.length)) {
      let chance = false
      for (const { m, i } of [...mine].reverse()) {
        if (i > j || m.p < 0) continue
        const f = all[i], have = line.filter((c) => isCorner(c) || f.board[c] === team).length
        if (have < 3) break
        if (line.some((c) => !isCorner(c) && f.board[c] !== -1 && f.board[c] !== team)) break
        if (makes(i, m.c, m.p).length) continue
        const locked = lockedCells(f)
        const stops = [...new Set(m.h!)].sort((a, b) => +isJack(a) - +isJack(b)).map((card) => ({ card, cells: targets(f, card, me, locked).filter((c) => line.includes(c)) })).find((o) => o.cells.length)
        if (!stops) continue
        chance = true
        add({ at: i, kind: 'block', ...stops, line, have, rival: x.s, later: r.steps.slice(i + 1, j + 1).filter((y) => y.s === x.s).length, win: j === r.steps.length - 1 })
        break
      }
      if (!chance) unlucky++
    }
  })

  for (const { m, i } of mine) {
    if (m.p < 0 || makes(i, m.c, m.p).length) continue
    const f = all[i], locked = lockedCells(f), rivals = [0, 1, 2].slice(0, r.settings.teams).filter((t) => t !== me)
    const danger = isWind(m.c) ? best(f, m.p, f.board[m.p], locked)?.have ?? 0 : Math.max(...rivals.map((t) => best(f, m.p, t, locked)?.have ?? 0))
    const own = isWind(m.c) ? 0 : best(f, m.p, me, locked)?.have ?? -1
    const other = m.h!.filter((c) => !isJack(c)).flatMap((card) => targets(f, card, me, locked).map((cell) => ({ card, cell, b: best(f, cell, me, locked) }))).filter((o) => o.b).sort((a, b) => b.b!.have - a.b!.have)[0]
    if (!other) continue
    const better = { card: other.card, cells: [other.cell], line: other.b!.line, have: other.b!.have }
    // A jack that won almost nothing.
    if (isWild(m.c) && own < 3 && danger < 3 || isWind(m.c) && danger < 2) add({ at: i, kind: 'jack', ...better })
    // A token in a place where no row can ever be made, and that stops nobody.
    else if (!isJack(m.c) && own < 0 && danger < 2 && better.have > 0) add({ at: i, kind: 'stuck', ...better })
  }
  return { moments: [...found.values()].sort((a, b) => a.at - b.at), unlucky }
}
