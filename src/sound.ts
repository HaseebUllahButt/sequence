// Small sounds made in code, so there is nothing to download.
let ctx: AudioContext | null = null
export let soundOn = localStorage.getItem('sound') !== 'off'
export function setSound(on: boolean) { soundOn = on; localStorage.setItem('sound', on ? 'on' : 'off') }
addEventListener('pointerdown', () => { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume() }, { passive: true })

function tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to = freq) {
  const t = ctx!.currentTime + at, o = ctx!.createOscillator(), g = ctx!.createGain()
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + len + 0.02)
}
function noise(at: number, len: number, vol: number, freq: number, to = freq) {
  const t = ctx!.currentTime + at, n = Math.ceil(ctx!.sampleRate * len), b = ctx!.createBuffer(1, n, ctx!.sampleRate), d = b.getChannelData(0)
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1
  const s = ctx!.createBufferSource(), f = ctx!.createBiquadFilter(), g = ctx!.createGain()
  s.buffer = b; f.type = 'bandpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(to, t + len)
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  s.connect(f).connect(g).connect(ctx!.destination); s.start(t)
}
export type SoundName = 'place' | 'line' | 'wind' | 'pick' | 'turn' | 'win' | 'chat' | 'shuffle' | 'lost'
export function play(name: SoundName) {
  if (!soundOn || !ctx || ctx.state !== 'running' || document.hidden) return
  if (name === 'place') { noise(0, 0.05, 0.5, 2400, 900); tone(420, 0, 0.09, 0.22, 'triangle', 210); noise(0.09, 0.03, 0.14, 3000) }
  if (name === 'line') { tone(587, 0, 0.35, 0.12, 'triangle'); tone(880, 0.09, 0.45, 0.1, 'triangle') }
  if (name === 'wind') noise(0, 0.7, 0.32, 500, 2600)
  if (name === 'pick') noise(0, 0.035, 0.16, 3800, 2400)
  if (name === 'turn') { tone(660, 0, 0.16, 0.09, 'sine'); tone(990, 0.1, 0.24, 0.08, 'sine') }
  if (name === 'win') [440, 554, 659, 880, 1109].forEach((f, i) => tone(f, i * 0.11, 0.7, 0.11, 'triangle'))
  if (name === 'shuffle') for (let i = 0; i < 14; i++) noise(i * 0.045, 0.03, 0.2, 2600 + (i % 3) * 500, 1800)
  if (name === 'lost') tone(300, 0, 0.32, 0.14, 'triangle', 150)
  if (name === 'chat') tone(780, 0, 0.1, 0.07, 'sine', 940)
}
