import { newCode } from '../src/proto.ts'
import { Games } from './games.ts'
import { Room } from './room.ts'
export { Games, Room }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  GAMES: DurableObjectNamespace<Games>
  ASSETS: Fetcher
  LIMIT: RateLimit
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export default {
  async fetch(req, env) {
    const url = new URL(req.url), ip = req.headers.get('cf-connecting-ip') ?? 'local'
    const origin = req.headers.get('origin')
    if (origin && new URL(origin).host !== url.host) return json({ error: 'Wrong site' }, 403)

    // For pages that were opened before the browser chose the code itself.
    if (url.pathname === '/api/new' && req.method === 'POST') {
      if (!(await env.LIMIT.limit({ key: 'new:' + ip })).success) return json({ error: 'Too many rooms. Wait one minute.' }, 429)
      for (let i = 0; i < 6; i++) {
        const code = newCode()
        if (await env.ROOM.getByName(code).create(code)) return json({ code })
      }
      return json({ error: 'No free room. Try again.' }, 503)
    }

    const ws = /^\/api\/room\/([A-Z]{4})$/.exec(url.pathname)
    if (ws) {
      if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'Wrong request' }, 426)
      if (!(await env.LIMIT.limit({ key: (url.searchParams.has('new') ? 'new:' : 'ws:') + ip })).success) return json({ error: 'Too many tries. Wait one minute.' }, 429)
      return env.ROOM.getByName(ws[1]).fetch(req)
    }

    // The key goes in the body, so it never shows in an address or a log.
    if (url.pathname === '/api/games' && req.method === 'POST') {
      if (!(await env.LIMIT.limit({ key: 'games:' + ip })).success) return json({ error: 'Too many tries. Wait one minute.' }, 429)
      const { key } = await req.json<{ key?: unknown }>().catch(() => ({ key: null }))
      if (typeof key !== 'string' || key.length < 16 || key.length > 64) return json({ error: 'Wrong request' }, 400)
      return json(await env.GAMES.getByName('all').list(key))
    }

    return json({ error: 'Not found' }, 404)
  },
} satisfies ExportedHandler<Env>
