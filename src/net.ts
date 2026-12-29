import { type FromServer, type ToServer } from './proto.ts'

export const myKey = (() => {
  let k = localStorage.getItem('key')
  if (!k) localStorage.setItem('key', (k = crypto.randomUUID()))
  return k
})()

/** One room connection. It reconnects by itself until the room says goodbye. */
export class Net {
  private ws: WebSocket | null = null
  private tries = 0
  private beat = 0
  private heard = 0
  private over = false
  private retry = 0
  private code: string
  private name: () => string
  private on: { message: (m: FromServer) => void; link: (up: boolean) => void; end: (why: string) => void }

  constructor(code: string, name: () => string, on: Net['on']) {
    this.code = code; this.name = name; this.on = on
    this.open()
    addEventListener('online', this.wake)
    document.addEventListener('visibilitychange', this.wake)
  }
  private wake = () => { if (!document.hidden && !this.over && this.ws?.readyState !== WebSocket.OPEN) { this.tries = 0; this.open() } }
  private open() {
    clearTimeout(this.retry)
    if (this.over || this.ws?.readyState === WebSocket.CONNECTING) return
    const ws = (this.ws = new WebSocket(`${location.origin.replace('http', 'ws')}/api/room/${this.code}`))
    ws.onopen = () => {
      this.tries = 0
      this.heard = Date.now()
      this.send({ t: 'hi', key: myKey, name: this.name() })
      this.on.link(true)
      clearInterval(this.beat)
      this.beat = window.setInterval(() => {
        if (Date.now() - this.heard > 45_000) return ws.close()
        ws.send('p')
      }, 15_000)
    }
    ws.onmessage = (e) => { this.heard = Date.now(); if (e.data !== 'P') this.on.message(JSON.parse(e.data)) }
    ws.onclose = (e) => {
      if (this.ws !== ws) return
      clearInterval(this.beat)
      if (this.over) return
      if (e.code >= 4400) { this.stop(); this.on.end(e.reason); return }
      this.on.link(false)
      if (this.tries > 12) { this.stop(); this.on.end('Could not reach the room'); return }
      this.retry = window.setTimeout(() => this.open(), Math.min(400 * 1.7 ** this.tries++, 8000))
    }
  }
  send(m: ToServer): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false
    this.ws.send(JSON.stringify(m))
    return true
  }
  private stop() {
    this.over = true
    clearTimeout(this.retry); clearInterval(this.beat)
    removeEventListener('online', this.wake)
    document.removeEventListener('visibilitychange', this.wake)
  }
  leave() { this.send({ t: 'leave' }); this.stop(); this.ws?.close() }
}
