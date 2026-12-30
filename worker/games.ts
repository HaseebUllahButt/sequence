import { DurableObject } from 'cloudflare:workers'
import type { Saved, Step } from '../src/proto.ts'
import type { Env } from './index.ts'

export type Kept = Omit<Saved, 'seat' | 'steps'> & { steps: (Step & { by?: string })[] }
const SHOWN = 60

/** Every game that was played, with all its moves. A player finds their own games with the secret key of their browser. */
export class Games extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS game (id TEXT PRIMARY KEY, at INTEGER NOT NULL, data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS seat (key TEXT NOT NULL, at INTEGER NOT NULL, id TEXT NOT NULL, pid TEXT NOT NULL, seat INTEGER NOT NULL, PRIMARY KEY (key, id)) WITHOUT ROWID;
      CREATE INDEX IF NOT EXISTS mine ON seat (key, at)`)
  }

  add(game: Kept, players: { key: string; pid: string; seat: number }[]) {
    const sql = this.ctx.storage.sql
    sql.exec('INSERT OR REPLACE INTO game VALUES (?, ?, ?)', game.id, game.at, JSON.stringify(game))
    for (const p of players) sql.exec('INSERT OR REPLACE INTO seat VALUES (?, ?, ?, ?, ?)', p.key, game.at, game.id, p.pid, p.seat)
  }

  /** The newest games of one player. The hands of the other players stay hidden. */
  list(key: string): Saved[] {
    const rows = this.ctx.storage.sql.exec<{ data: string; pid: string; seat: number }>('SELECT game.data, seat.pid, seat.seat FROM seat JOIN game USING (id) WHERE seat.key = ? ORDER BY seat.at DESC LIMIT ?', key, SHOWN)
    return [...rows].map(({ data, pid, seat }) => { const g = JSON.parse(data) as Kept; return { ...g, seat, steps: g.steps.map((x) => ownStep(x, pid)) } })
  }
}

/** One move as this player may see it: with the hand only when it was theirs. */
export const ownStep = ({ by, h, ...x }: Step & { by?: string }, pid: string): Step => (by === pid ? { ...x, h } : x)
