import { Room } from './room.ts'
export { Room }

export interface Env {
  ROOM: DurableObjectNamespace<Room>
  ASSETS: Fetcher
  LIMIT: RateLimit
}

const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
const newCode = () => Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => LETTERS[n % LETTERS.length]).join('')
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } })

export default {
  async fetch(req, env) {
    const url = new URL(req.url), ip = req.headers.get('cf-connecting-ip') ?? 'local'
    const origin = req.headers.get('origin')
    if (origin && new URL(origin).host !== url.host) return json({ error: 'Wrong site' }, 403)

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
      if (!(await env.LIMIT.limit({ key: 'ws:' + ip })).success) return json({ error: 'Too many tries. Wait one minute.' }, 429)
      return env.ROOM.getByName(ws[1]).fetch(req)
    }

    return json({ error: 'Not found' }, 404)
  },
} satisfies ExportedHandler<Env>
