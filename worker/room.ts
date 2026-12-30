import { DurableObject } from 'cloudflare:workers'
import { DEFAULTS, newGame, play, refill, reshuffle, swap, take, tooEarly, type Game, type Settings } from '../src/rules.ts'
import { chooseMove } from '../src/bot.ts'
import { ownStep, type Kept } from './games.ts'
import { FULL, GONE, KICKED, LEFT, OTHER_TAB, TAKEN, type ChatLine, type FromServer, type RoomView, type Step, type ToServer } from '../src/proto.ts'
import type { Env } from './index.ts'

type Seat = { kind: 'human'; pid: string } | { kind: 'bot'; name: string } | null
interface Player { key: string; name: string; awaySince: number | null }
interface State {
  code: string
  host: string
  phase: 'lobby' | 'play' | 'over'
  locked: boolean
  settings: Settings
  seats: Seat[]
  players: Record<string, Player>
  banned: string[]
  wins: number[]
  chat: ChatLine[]
  chatId: number
  game: Game | null
  steps?: (Step & { by?: string })[] // every move of this game
  began?: number
  left?: { key: string; pid: string; seat: number }[] // players who left this game
  deadline: number | null // a person's turn ends here
  botAt: number | null // the next bot move
  touched: number
}
interface Tag { pid: string }

const BOT_NAMES = Array.from({ length: 6 }, (_, i) => `Bot ${i + 1}`)
const MAX_PEOPLE = 12
const AWAY_PLAY = 15_000, AWAY_LOBBY = 45_000, EMPTY_ROOM = 6 * 3600_000

const cleanText = (v: unknown, max: number) =>
  typeof v === 'string' ? Array.from(v.replace(/[\p{Cc}\p{Cs}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('') : ''
const oneOf = <T>(v: unknown, list: readonly T[]) => list.includes(v as T)

export class Room extends DurableObject<Env> {
  private s: State | null
  private spent = new Map<string, { at: number; n: number; chat: number }>()

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.s = ctx.storage.kv.get<State>('room') ?? null
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('p', 'P'))
  }

  async create(code: string, bots = false): Promise<boolean> {
    if (this.s) return false
    this.s = {
      code, host: '', phase: 'lobby', locked: false, settings: { ...DEFAULTS }, seats: [null, null, null], players: {}, banned: [],
      wins: [0, 0, 0], chat: [], chatId: 0, game: null, deadline: null, botAt: null, touched: Date.now(),
    }
    if (bots) for (const i of [1, 2]) this.s.seats[i] = this.bot()
    this.save()
    return true
  }

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url), make = url.searchParams.get('new'), taken = make !== null && !(await this.create(url.pathname.slice(-4), make === 'bots'))
    const { 0: client, 1: server } = new WebSocketPair()
    // A close before the connection is up never reaches the browser, so a refusal waits for its first message.
    this.ctx.acceptWebSocket(server, taken ? ['taken'] : [])
    return new Response(null, { status: 101, webSocket: client })
  }

  // ---- sockets

  private tag(ws: WebSocket) { return ws.deserializeAttachment() as Tag | null }
  private live() {
    const m = new Map<string, WebSocket>()
    for (const ws of this.ctx.getWebSockets()) { const t = this.tag(ws); if (t && ws.readyState === WebSocket.OPEN) m.set(t.pid, ws) }
    return m
  }
  private send(ws: WebSocket, m: FromServer) { try { ws.send(JSON.stringify(m)) } catch { /* the socket just closed */ } }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.s
    if (!s) return ws.close(GONE, 'No room has this code')
    if (this.ctx.getTags(ws).includes('taken')) return ws.close(TAKEN, 'Another room has this code')
    if (typeof raw !== 'string' || raw.length > 20_000) return
    let m: ToServer
    try { m = JSON.parse(raw) } catch { return }
    if (!m || typeof m !== 'object') return
    const tag = this.tag(ws)
    if (m.t === 'hi') { if (!tag) this.join(ws, m.key, m.name); return }
    if (!tag || !s.players[tag.pid]) return
    const now = Date.now()
    let use = this.spent.get(tag.pid)
    if (!use || now - use.at > 10_000) this.spent.set(tag.pid, (use = { at: now, n: 0, chat: 0 }))
    if (++use.n > 80) return

    if (m.t === 'chat') {
      const text = cleanText(m.text, 200)
      if (!text) return
      if (++use.chat > 6) return this.send(ws, { t: 'no', why: 'Slow down a little' })
      const line: ChatLine = { id: ++s.chatId, pid: tag.pid, name: s.players[tag.pid].name, seat: this.seatOf(tag.pid), text }
      s.chat = [...s.chat, line].slice(-50)
      this.save()
      for (const w of this.live().values()) this.send(w, { t: 'chat', lines: [line], fresh: true })
      return
    }
    const why = this.act(ws, tag, m)
    if (why) { this.send(ws, { t: 'no', why }); this.send(ws, this.view(tag.pid)); return }
    this.commit()
  }

  async webSocketClose(ws: WebSocket, code: number) {
    try { ws.close(code === 1005 || code === 1006 ? 1000 : code) } catch { /* already closed */ }
    await this.gone(ws)
  }
  async webSocketError(ws: WebSocket) { await this.gone(ws) }

  private async gone(ws: WebSocket) {
    const tag = this.tag(ws), s = this.s
    if (!tag || !s || !s.players[tag.pid]) return
    const other = this.ctx.getWebSockets().some((w) => w !== ws && w.readyState === WebSocket.OPEN && this.tag(w)?.pid === tag.pid)
    if (other) return
    s.players[tag.pid].awaySince = Date.now()
    this.commit()
    // Everybody left in the middle of a game. It is stored now, and again if they come back and finish it.
    if (s.phase === 'play' && !this.live().size) return this.record()
  }

  private join(ws: WebSocket, key: unknown, name: unknown) {
    const s = this.s!
    if (typeof key !== 'string' || key.length < 16 || key.length > 64) return
    if (s.banned.includes(key)) return ws.close(KICKED, 'The host removed you from this room')
    let pid = Object.keys(s.players).find((p) => s.players[p].key === key)
    if (!pid) {
      if (s.locked) return ws.close(FULL, 'The host locked this room')
      if (Object.keys(s.players).length >= MAX_PEOPLE) return ws.close(FULL, 'This room is full')
      pid = crypto.randomUUID().slice(0, 8)
      s.players[pid] = { key, name: cleanText(name, 16) || 'Player', awaySince: null }
      if (s.phase === 'lobby') {
        let at = s.seats.indexOf(null)
        if (at < 0) at = s.seats.findIndex((x) => x?.kind === 'bot')
        if (at >= 0) s.seats[at] = { kind: 'human', pid }
      }
    } else {
      for (const w of this.ctx.getWebSockets()) if (w !== ws && this.tag(w)?.pid === pid) w.close(OTHER_TAB, 'You opened this room in another tab')
      s.players[pid].awaySince = null
      const n = cleanText(name, 16)
      if (n) s.players[pid].name = n
    }
    if (!s.players[s.host]) s.host = pid
    ws.serializeAttachment({ pid } satisfies Tag)
    this.send(ws, { t: 'chat', lines: s.chat, fresh: false })
    this.commit()
  }

  // ---- actions

  private seatOf(pid: string) { return this.s!.seats.findIndex((x) => x?.kind === 'human' && x.pid === pid) }
  private bot(): Seat {
    const used = new Set(this.s!.seats.map((x) => (x?.kind === 'bot' ? x.name : '')))
    return { kind: 'bot', name: BOT_NAMES.find((n) => !used.has(n)) ?? 'Bot' }
  }
  private remove(pid: string) {
    const s = this.s!, seat = this.seatOf(pid)
    if (seat >= 0 && s.phase === 'play') (s.left ??= []).push({ key: s.players[pid].key, pid, seat })
    if (seat >= 0) s.seats[seat] = s.phase === 'play' ? this.bot() : null
    delete s.players[pid]
    if (s.host === pid) this.passHost()
  }
  private passHost() {
    const s = this.s!, live = this.live()
    const next = Object.keys(s.players).sort((a, b) => +live.has(b) - +live.has(a) || +(this.seatOf(b) >= 0) - +(this.seatOf(a) >= 0))[0]
    if (next) s.host = next
  }

  private act(ws: WebSocket, tag: Tag, m: ToServer): string | null {
    const s = this.s!, pid = tag.pid, host = s.host === pid, seat = this.seatOf(pid), lobby = s.phase !== 'play'
    const okSeat = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) < s.seats.length
    switch (m.t) {
      case 'name': {
        const n = cleanText(m.name, 16)
        if (n) s.players[pid].name = n
        return null
      }
      case 'sit': {
        if (!okSeat(m.seat)) return 'No such seat'
        if (s.seats[m.seat]?.kind === 'human') return 'That seat is taken'
        if (!lobby && seat >= 0) return 'You already have a seat in this game'
        if (seat >= 0) s.seats[seat] = null
        s.seats[m.seat] = { kind: 'human', pid }
        return null
      }
      case 'stand':
        if (seat >= 0) s.seats[seat] = lobby ? null : this.bot()
        return null
      case 'leave':
        this.remove(pid)
        if (s.phase === 'play' && s.seats.every((x) => x?.kind !== 'human')) void this.record()
        ws.serializeAttachment(null)
        ws.close(LEFT, 'You left the room')
        return null
      case 'draw':
      case 'shuffle':
      case 'play':
      case 'swap': {
        if (s.phase !== 'play' || !s.game || seat < 0) return 'You are not in this game'
        const g = s.game, was = g.turn, hand = [...g.hands[seat]], n = g.n
        const why = m.t === 'draw' ? take(g, s.settings, seat)
          : m.t === 'shuffle' ? reshuffle(g, s.settings, seat)
          : m.t === 'swap' ? swap(g, s.settings, seat, m.card)
          : m.early && was !== seat ? tooEarly(g, s.settings, seat, m.card)
          : play(g, s.settings, seat, m.card, m.cell)
        if (!why) { if (g.n !== n) this.keep(hand, pid); this.afterMove(was) }
        return why
      }
    }
    if (!host) return 'Only the host can do that'
    switch (m.t) {
      case 'kick': {
        const p = typeof m.pid === 'string' && Object.hasOwn(s.players, m.pid) ? s.players[m.pid] : null
        if (!p || m.pid === pid) return 'That player is not here'
        s.banned = [...s.banned, p.key].slice(-50)
        const sock = this.live().get(m.pid)
        this.remove(m.pid)
        if (sock) { sock.serializeAttachment(null); sock.close(KICKED, 'The host removed you from this room') }
        return null
      }
      case 'host':
        if (typeof m.pid !== 'string' || !Object.hasOwn(s.players, m.pid)) return 'That player is not here'
        s.host = m.pid
        return null
      case 'lock':
        s.locked = !!m.on
        return null
      case 'lobby':
        if (s.phase === 'play') void this.record()
        s.phase = 'lobby'
        s.game = null
        return null
    }
    if (m.t === 'start') {
      if (!lobby) return 'Finish this game first'
      s.seats.forEach((x, i) => { if (!x) s.seats[i] = this.bot() })
      s.game = newGame(s.settings)
      s.steps = []
      s.left = []
      s.began = Date.now()
      s.phase = 'play'
      this.newTurn(1800)
      return null
    }
    if (s.phase !== 'lobby') return 'Go back to the room first'
    switch (m.t) {
      case 'set':
        return this.setup(m.patch)
      case 'bot':
        if (!okSeat(m.seat) || s.seats[m.seat]) return 'That seat is taken'
        s.seats[m.seat] = this.bot()
        return null
      case 'clear':
        if (!okSeat(m.seat) || s.seats[m.seat]?.kind !== 'bot') return 'There is no bot in that seat'
        s.seats[m.seat] = null
        return null
      case 'move':
        if (!okSeat(m.from) || !okSeat(m.to)) return 'No such seat'
        ;[s.seats[m.from], s.seats[m.to]] = [s.seats[m.to], s.seats[m.from]]
        return null
    }
    return 'Unknown request'
  }

  private setup(p: Partial<Settings>): string | null {
    const s = this.s!, n = { ...s.settings }
    if (!p || typeof p !== 'object') return 'Wrong setting'
    if (p.teams !== undefined && oneOf(p.teams, [2, 3])) { if (n.teams !== p.teams) n.lines = p.teams === 2 ? 2 : 1; n.teams = p.teams }
    if (p.perTeam !== undefined && oneOf(p.perTeam, [1, 2])) n.perTeam = p.perTeam
    if (p.lines !== undefined && oneOf(p.lines, [1, 2, 3])) n.lines = p.lines
    if (p.hand !== undefined && oneOf(p.hand, [0, 4, 5, 6, 7])) n.hand = p.hand
    if (p.timer !== undefined && oneOf(p.timer, [0, 15, 30, 60])) n.timer = p.timer
    if (p.level !== undefined && oneOf(p.level, ['easy', 'normal', 'hard'])) n.level = p.level
    if (p.board !== undefined && oneOf(p.board, ['classic', 'shuffled'])) n.board = p.board
    if (p.mode !== undefined && oneOf(p.mode, ['normal', 'manual'])) n.mode = p.mode
    const size = n.teams * n.perTeam
    if (size !== s.seats.length || n.teams !== s.settings.teams) {
      // People keep a seat before bots do. Nobody leaves the room: extra people watch.
      const old: Seat[] = [...s.seats.filter((x) => x?.kind === 'human'), ...s.seats.filter((x) => x?.kind === 'bot')]
      s.seats = Array.from({ length: size }, (_, i) => old[i] ?? null)
      const waiting = Object.keys(s.players).filter((q) => this.seatOf(q) < 0)
      s.seats.forEach((x, i) => { if (x?.kind !== 'human' && waiting.length) s.seats[i] = { kind: 'human', pid: waiting.shift()! } })
      s.wins = [0, 0, 0]
    }
    s.settings = n
    return null
  }

  /** Writes down the newest move, so that players can look back at the game. */
  private keep(hand: number[], by?: string, room = false) {
    const s = this.s!, l = s.game!.last!
    s.steps?.push({ s: l.seat, c: l.card, p: l.cell, ...(by && { by, h: hand, ...(room && { x: 1 as const }) }) })
  }
  /** Puts the game with all its moves in the store of played games. */
  private async record() {
    const s = this.s!, g = s.game!, steps = s.steps
    const who = new Set(steps?.filter((x) => !x.x).map((x) => x.by))
    const seated = s.seats.flatMap((x, seat) => (x?.kind === 'human' ? [{ key: s.players[x.pid].key, pid: x.pid, seat }] : []))
    const players = [...(s.left ?? []), ...seated].filter((x) => who.has(x.pid))
    if (!steps || !players.length) return
    const names = s.seats.map((x) => (x?.kind === 'bot' ? x.name : x ? s.players[x.pid].name : 'Player'))
    const game: Kept = { id: `${s.code}-${s.began}`, at: s.began!, names, settings: s.settings, winner: g.winner, layout: s.settings.board === 'classic' ? null : g.layout, steps }
    for (let i = 0; i < 3; i++) try { return await this.env.GAMES.getByName('all').add(game, players) } catch (e) { console.error('game not saved', e); await new Promise((go) => setTimeout(go, 1000)) }
  }
  private afterMove(was: number) {
    const s = this.s!, g = s.game!
    if (g.winner !== null) {
      s.phase = 'over'
      void this.record()
      s.deadline = s.botAt = null
      if (g.winner >= 0) s.wins[g.winner]++
    } else if (g.turn !== was) this.newTurn(g.last?.lines.length ? 2000 : 0)
  }
  private newTurn(extra = 0) {
    const s = this.s!
    s.deadline = s.settings.timer ? Date.now() + extra + s.settings.timer * 1000 : null
    s.botAt = null
    this.botPause = extra
  }
  private botPause = 0

  // ---- time

  /** Decides when the room must wake up next. */
  private plan(live: Map<string, WebSocket>): number | null {
    const s = this.s!, now = Date.now(), at: number[] = []
    if (!live.size) { s.botAt = null; return s.touched + EMPTY_ROOM }
    if (s.phase === 'play' && s.game) {
      const seat = s.seats[s.game.turn]
      if (seat?.kind === 'bot') s.botAt ??= now + 850 + Math.random() * 500 + this.botPause
      else {
        const away = seat && !live.has(seat.pid) ? s.players[seat.pid]?.awaySince ?? now : null
        s.botAt = away === null ? null : Math.max(now + 900, away + AWAY_PLAY)
        if (s.deadline) at.push(s.deadline + 400)
      }
      if (s.botAt) at.push(s.botAt)
    }
    for (const [pid, p] of Object.entries(s.players)) {
      if (live.has(pid)) continue
      if (s.phase !== 'play' || this.seatOf(pid) < 0 || pid === s.host) at.push(Math.max(now + 500, (p.awaySince ?? now) + AWAY_LOBBY))
    }
    return at.length ? Math.min(...at) : null
  }

  async alarm() {
    const s = this.s
    if (!s) return
    const now = Date.now() + 30, live = this.live()
    if (!live.size) {
      if (now >= s.touched + EMPTY_ROOM) { this.s = null; await this.ctx.storage.deleteAll(); return }
      return this.commit()
    }
    for (const [pid, p] of Object.entries(s.players)) {
      if (live.has(pid) || now < (p.awaySince ?? now) + AWAY_LOBBY) continue
      if (s.phase !== 'play' || this.seatOf(pid) < 0) this.remove(pid)
      else if (pid === s.host) this.passHost()
    }
    const g = s.game
    if (s.phase === 'play' && g) {
      const seat = s.seats[g.turn], late = seat?.kind === 'human' && s.deadline !== null && now >= s.deadline
      if ((s.botAt !== null && now >= s.botAt) || late) {
        const was = g.turn
        // Every swap of a dead card happens at once, and then the card is played.
        for (let more = true; more && g.winner === null && g.turn === was;) {
          refill(g, s.settings, was)
          const m = g.winner === null && g.turn === was ? chooseMove(g, s.settings, was, seat?.kind === 'bot' ? s.settings.level : 'normal') : null
          if (!m) break
          const hand = [...g.hands[was]]
          if (m.kind === 'play') play(g, s.settings, was, m.card, m.cell)
          else swap(g, s.settings, was, m.card)
          this.keep(hand, seat?.kind === 'human' ? seat.pid : undefined, true)
          refill(g, s.settings, was)
          more = m.kind === 'swap'
        }
        s.botAt = null
        this.afterMove(was)
      }
    }
    this.commit()
  }

  private commit() {
    if (!this.s) return
    const live = this.live()
    if (live.size) this.s.touched = Date.now()
    const at = this.plan(live)
    this.save()
    if (at) void this.ctx.storage.setAlarm(at)
    else void this.ctx.storage.deleteAlarm()
    for (const [pid, ws] of live) if (this.s.players[pid]) this.send(ws, this.view(pid))
  }
  private save() {
    if (!this.s) return
    this.ctx.storage.kv.put('room', this.s)
    if (!this.live().size) void this.ctx.storage.setAlarm(this.s.touched + EMPTY_ROOM)
  }

  private view(pid: string): RoomView {
    const s = this.s!, g = s.game, seat = this.seatOf(pid), live = this.live()
    return {
      t: 'room', code: s.code, you: pid, seat, host: s.host, phase: s.phase, locked: s.locked, settings: s.settings, wins: s.wins,
      seats: s.seats.map((x) => x && (x.kind === 'bot'
        ? { kind: 'bot', name: x.name, pid: null, on: true }
        : { kind: 'human', name: s.players[x.pid]?.name ?? 'Player', pid: x.pid, on: live.has(x.pid) })),
      people: Object.entries(s.players).map(([p, x]) => {
        return { pid: p, name: x.name, on: live.has(p), seat: this.seatOf(p) }
      }),
      played: s.phase === 'over' && s.steps?.length ? { at: s.began!, steps: s.steps.map((x) => ownStep(x, pid)) } : null,
      game: g && {
        layout: g.layout, board: g.board, lines: g.lines, turn: g.turn, winner: g.winner, last: g.last, shown: g.shown, n: g.n, early: g.early ?? [], act: g.act ?? null,
        hand: seat >= 0 ? g.hands[seat] : [], deck: g.deck.length, used: { n: g.discard.length, top: g.discard.at(-1) ?? -1 }, timeLeft: s.deadline === null ? null : Math.max(0, s.deadline - Date.now()),
      },
    }
  }
}
