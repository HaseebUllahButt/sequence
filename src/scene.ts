import { BOARD_H, BOARD_W, CELL_H, CELL_W, TEAMS, boardParts, drawBoard, rest, traceLeaf } from './art.ts'
import type { Line } from './rules.ts'
import { FOV, fit, type Rect } from './camera.ts'
import { circle, join, linear, loft, painted, plate, rounded, turned, type Outline, type Ring, type Solid } from './shape.ts'
import woodUrl from './wood.webp'

interface Chip { team: number; cell: number; y: number; dx: number; dz: number; spin: number; flip: number; tilt: number; size: number; gold: boolean }
interface Tween { t: number; time: number; step: (k: number) => void; end?: () => void }

const CHIP_R = 0.315, TOP = 0.001, T = Math.tan((FOV * Math.PI) / 360)
const cellX = (c: number) => ((c % 10) - 4.5) * CELL_W, cellZ = (c: number) => (Math.floor(c / 10) - 4.5) * CELL_H
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

/** A phone needs smaller pictures, and they are ready sooner. */
const SMALL = Math.min(innerWidth, innerHeight) < 600
const FINE = SMALL ? 1280 : 2048 // how many pixels wide the sharp board is

// ---- the light

const SUN = [-5, 11, -5.5], REACH = 7.5, NEAR = 2, FAR = 26
const unit = (v: number[]) => { const l = Math.hypot(...v); return v.map((x) => x / l) }
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const sunZ = unit(SUN), sunX = unit(cross([0, 1, 0], sunZ)), sunY = cross(sunZ, sunX), deep = 2 / (FAR - NEAR)
const SUN_VIEW = new Float32Array([0, 1, 2].flatMap((i) => [sunX[i] / REACH, sunY[i] / REACH, -sunZ[i] * deep, 0]).concat(0, 0, Math.hypot(...SUN) * deep - (FAR + NEAR) / (FAR - NEAR), 1))

const VERTEX = `#version 300 es
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 uv; layout(location=3) in vec3 col;
layout(location=4) in vec4 a; layout(location=5) in vec4 b; layout(location=6) in vec4 c;
uniform mat4 view, sun;
out vec3 at, dir, shade, paint; out vec2 pic;
void main() {
  vec4 q = vec4(p, 1.);
  at = vec3(dot(a, q), dot(b, q), dot(c, q));
  dir = normalize(vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n)));
  shade = (sun * vec4(at + dir * .02, 1.)).xyz * .5 + .5;
  pic = uv; paint = col;
  gl_Position = view * vec4(at, 1.);
}`
const LOOK = `#version 300 es
precision highp float; precision highp sampler2DShadow;
in vec3 at, dir, shade, paint; in vec2 pic;
uniform sampler2D map; uniform sampler2DShadow dark;
uniform vec4 tint, shine; uniform vec3 glow, eye, sunAt; uniform float lit, shadows;
out vec4 color;
const vec2 ROUND[8] = vec2[8](vec2(.35, .1), vec2(-.12, .42), vec2(-.5, -.18), vec2(.16, -.55), vec2(.74, -.42), vec2(.52, .72), vec2(-.72, .56), vec2(-.6, -.74));
void main() {
  vec4 c = texture(map, pic) * tint * vec4(paint, 1.);
  if (lit > .5) {
    vec3 n = normalize(dir);
    float d = max(dot(n, sunAt), 0.), s = 1.;
    if (shadows > .5 && d > 0. && all(lessThan(abs(shade - .5), vec3(.49)))) {
      s = 0.;
      for (int i = 0; i < 8; i++) s += texture(dark, vec3(shade.xy + ROUND[i] * .0036, shade.z - .0006));
      s /= 8.;
    }
    vec3 sun = vec3(1., .905, .776) * 1.9 * d * s;
    vec3 sky = mix(vec3(.102, .044, .021), vec3(1., .939, .855), n.y * .5 + .5) * 1.7;
    c.rgb *= (sun + sky) / 3.14159;
    if (shine.a > 0.) {
      vec3 v = normalize(eye - at), h = normalize(v + sunAt);
      vec3 f = shine.rgb + (1. - shine.rgb) * pow(1. - max(dot(v, h), 0.), 5.);
      c.rgb += sun * f * .25 * (shine.a * .5 + 1.) / 3.14159 * pow(max(dot(n, h), 0.), shine.a);
    }
    c.rgb += glow;
  }
  color = vec4(mix(c.rgb * 12.92, 1.055 * pow(max(c.rgb, vec3(.0031308)), vec3(1. / 2.4)) - .055, step(.0031308, c.rgb)), c.a);
}`
const DEPTH = '#version 300 es\nprecision mediump float;\nvoid main() {}'

// ---- things on the table

/** Three rows of numbers that say where a thing stands and how it is turned. */
type Spot = number[]
const at = (x: number, y: number, z: number): Spot => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]

interface Finish { tint?: number[]; shine?: number[]; glow?: number[]; lit?: boolean; casts?: boolean; map?: 'board' | 'wood' | 'veil' }
/** One shape, drawn at any number of spots. */
class Thing {
  vao: WebGLVertexArrayObject | null = null
  spots: WebGLBuffer | null = null
  data: Float32Array = new Float32Array(at(0, 0, 0))
  count = 1
  fresh = true
  solid: Solid
  finish: Finish
  constructor(solid: Solid, finish: Finish) { this.solid = solid; this.finish = finish }
  place(list: Spot[]) { this.count = list.length; if (list.length) this.data = new Float32Array(list.flat()); this.fresh = true }
}

export class Scene {
  onReady: () => void = () => {}
  onFail: (e: unknown) => void = () => {}
  onLand: (kind: 'place' | 'line' | 'wind') => void = () => {}
  private canvas: HTMLCanvasElement
  private first: HTMLImageElement
  private firstLayout: string
  private gl: WebGL2RenderingContext
  private state: 'waiting' | 'ready' = 'waiting'
  private told = false
  private main!: WebGLProgram
  private depth!: WebGLProgram
  private spot = new Map<string, WebGLUniformLocation | null>()
  private maps!: Record<'board' | 'wood' | 'veil' | 'white', WebGLTexture>
  private dark: WebGLTexture | null = null
  private darkFrame: WebGLFramebuffer | null = null
  private darkSize = 0
  private dirtyShade = true
  private printed = '' // what the board picture shows now
  private quick: ImageBitmap | null = null

  private table: Thing
  private set: Thing[]
  private veil: Thing
  private marks: Thing
  private ring: Thing
  private tokens: Thing[]
  private rims: Thing
  private veilData = new Uint8Array(400)

  private chips: (Chip | null)[] = new Array(100).fill(null)
  private flying = new Set<Chip>()
  private tweens = new Set<Tween>()
  private frame = 0
  private then = 0
  private stage: Rect = { x: 0, y: 0, w: 1, h: 1 }
  private tilt = 0.9
  private aim: { stage: Rect; tilt: number } | null = null
  private layout: number[] = []
  private grade = 0 // 0 is the best picture; it rises on a slow device
  private ratio = Math.min(devicePixelRatio, 2)
  private slow = 0
  private rest = 0
  private dirtyChips = true

  /** `first` is a ready picture of the board with the layout `firstLayout`. `art` ends when the fonts and card faces are here. */
  constructor(canvas: HTMLCanvasElement, first: HTMLImageElement, firstLayout: string, art: Promise<unknown>) {
    this.canvas = canvas; this.first = first; this.firstLayout = firstLayout
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: true, powerPreference: 'high-performance' })
    if (!gl) throw new Error('no WebGL2')
    this.gl = gl

    const hw = BOARD_W / 2, hh = BOARD_H / 2, edge = rounded(hw, hh, 0.2, 8)
    const flat = (w: number) => plate([[-w, -w], [w, -w], [w, w], [-w, w]], 0, (x, y) => [(x / 56 + 0.5) * 4, (y / 56 + 0.5) * 4])
    this.table = new Thing(flat(28), { map: 'wood', tint: linear('#e8c6a4') })
    this.table.place([at(0, -0.3, 0)])
    // The board: a thick lacquer slab with a rounded edge, and the printed top on it.
    const lip = [0, 1, 2, 3, 4].map((i): Ring => { const a = (i * Math.PI) / 8, s = Math.sin(a), c = Math.cos(a), l = Math.hypot(s / 0.09, c / 0.06); return [0.09 * s, -0.061 + 0.06 * c, s / 0.09 / l, c / 0.06 / l] })
    const body = new Thing(loft(edge, [...lip, [0.09, -0.3, 1, 0]]), { tint: linear('#8c5a2b'), shine: [...linear('#3a2a1a'), 40], casts: true })
    const face = new Thing(plate(edge, TOP, (x, y) => [x / BOARD_W + 0.5, 0.5 - y / BOARD_H]), { map: 'board' })
    this.set = [body, face]
    // The veil darkens cells that the chosen card cannot use.
    this.veil = new Thing(plate([[-CELL_W * 5, -CELL_H * 5], [CELL_W * 5, -CELL_H * 5], [CELL_W * 5, CELL_H * 5], [-CELL_W * 5, CELL_H * 5]], 0.006, (x, y) => [x / CELL_W / 10 + 0.5, 0.5 - y / CELL_H / 10]), { map: 'veil', tint: [0.031, 0.055, 0.047], lit: false })
    this.veil.place([])
    const frame: Outline = rounded(CELL_W / 2 - 0.065, CELL_H / 2 - 0.065, 0.07, 5)
    this.marks = new Thing(loft(frame, [[0, 0, 0, 1], [0.055, 0, 0, 1]]), { tint: linear('#e8a21c'), lit: false })
    this.marks.place([])
    this.ring = new Thing(loft(circle(44), [[CHIP_R + 0.02, 0, 0, 1], [CHIP_R + 0.065, 0, 0, 1]]), { tint: linear('#1b1b1b'), lit: false })
    this.ring.place([])

    // Tokens: a turned disc with a flat chinar leaf.
    const side: [number, number][] = [[0, 0.1], [0.262, 0.1], [0.272, 0.115], [0.302, 0.108], [CHIP_R, 0.085], [CHIP_R, 0.045], [0.305, 0.02], [0.27, 0], [0, 0]]
    const leaf: [number, number][] = []
    traceLeaf({
      moveTo: (x, y) => leaf.push([x, y]), lineTo: (x, y) => leaf.push([x, y]),
      quadraticCurveTo: (a, b, x, y) => { const [p, q] = leaf[leaf.length - 1]; for (const t of [0.34, 0.67, 1]) { const s = 1 - t; leaf.push([s * s * p + 2 * s * t * a + t * t * x, s * s * q + 2 * s * t * b + t * t * y]) } },
    }, 0, 0, 0.232, 1)
    const disc = turned(side, 44), logo = plate(leaf, 0.102)
    this.tokens = TEAMS.map((t) => new Thing(join(painted(disc, linear(t.chip)), painted(logo, linear(t.light))), { shine: [...linear('#363636'), 55], casts: true }))
    const hoop = Array.from({ length: 9 }, (_, i): Ring => { const a = Math.PI / 2 - (i * Math.PI) / 4; return [CHIP_R + 0.006 + 0.026 * Math.cos(a), 0.026 * Math.sin(a), Math.cos(a), Math.sin(a)] })
    this.rims = new Thing(loft(circle(44), hoop), { tint: linear('#fffaf0'), shine: [...linear('#5a5a5a'), 55], glow: linear('#4a4436') })

    const start = () => this.start().catch((e) => this.onFail(e))
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.state = 'waiting' })
    canvas.addEventListener('webglcontextrestored', start)
    start()
    art.then(() => { this.sharp = true; this.invalidate() })
    addEventListener('resize', () => this.invalidate())
    document.addEventListener('visibilitychange', () => { this.then = 0; this.invalidate() })
  }
  private sharp = false

  /** Sends everything to the graphics chip. It runs again if a phone took the chip away for a while. */
  private async start() {
    const gl = this.gl, wait = gl.getExtension('KHR_parallel_shader_compile')
    const make = (fragment: string) => {
      const p = gl.createProgram()!
      for (const [kind, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s) }
      gl.linkProgram(p)
      return p
    }
    this.main = make(LOOK); this.depth = make(DEPTH)
    this.dark = this.darkFrame = null; this.printed = ''; this.dirtyShade = this.dirtyChips = true
    const pixel = (r: number, g: number, b: number) => { const t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, 255])); return t }
    this.maps = { white: pixel(255, 255, 255), board: pixel(1, 10, 7), wood: pixel(18, 7, 3), veil: gl.createTexture()! }
    for (const x of this.things()) this.build(x)
    this.veilUp()
    // The browser unpacks the pictures beside the page too.
    const unpack = (url: string) => fetch(url).then((r) => r.blob()).then((b) => createImageBitmap(b)).catch(() => null)
    const pictures = [unpack(woodUrl), unpack(this.first.src)]
    // The chip prepares its programs beside the page, so the menu never freezes.
    if (wait) while (![this.main, this.depth].every((p) => gl.getProgramParameter(p, wait.COMPLETION_STATUS_KHR)) && !gl.isContextLost()) await new Promise((ok) => setTimeout(ok, 8))
    if (gl.isContextLost()) return
    for (const p of [this.main, this.depth]) if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'The table did not start')
    this.spot.clear()
    const [wood, board] = await Promise.all(pictures)
    if (gl.isContextLost()) return
    if (wood) this.picture(this.maps.wood, wood, true)
    this.quick = board
    this.state = 'ready'
    this.print()
    this.invalidate()
  }
  private things() { return [this.table, ...this.set, this.veil, this.marks, this.ring, ...this.tokens, this.rims] }

  private build(x: Thing) {
    const gl = this.gl
    x.vao = gl.createVertexArray(); gl.bindVertexArray(x.vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(x.solid.points), gl.STATIC_DRAW)
    for (const [i, size, from] of [[0, 3, 0], [1, 3, 3], [2, 2, 6], [3, 3, 8]]) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, 44, from * 4) }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(x.solid.faces), gl.STATIC_DRAW)
    x.spots = gl.createBuffer(); x.fresh = true
    gl.bindBuffer(gl.ARRAY_BUFFER, x.spots)
    for (const i of [0, 1, 2]) { gl.enableVertexAttribArray(4 + i); gl.vertexAttribPointer(4 + i, 4, gl.FLOAT, false, 48, i * 16); gl.vertexAttribDivisor(4 + i, 1) }
    gl.bindVertexArray(null)
  }

  private picture(t: WebGLTexture, from: TexImageSource, repeat = false) {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, t)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, from)
    this.smooth(repeat)
  }
  /** Makes the picture that is bound now look clean from far away and at an angle. */
  private smooth(repeat = false) {
    const gl = this.gl, far = gl.getExtension('EXT_texture_filter_anisotropic')
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
    if (far) gl.texParameterf(gl.TEXTURE_2D, far.TEXTURE_MAX_ANISOTROPY_EXT, 8)
  }

  /** Prints the board: first the ready picture, then a sharp drawing when the fonts and faces are here. */
  private print() {
    const key = this.layout.join()
    if (this.state !== 'ready' || !key || this.printed === 'sharp ' + key) return
    const quick = key === this.firstLayout && !!this.quick
    if (quick && this.printed !== 'quick ' + key) { this.printed = 'quick ' + key; this.newBoard(this.quick!) }
    if (!this.sharp) return
    if (quick) { if (this.told) void this.sharpen(key) }
    else { this.printed = 'sharp ' + key; this.newBoard(drawBoard(this.layout, FINE)) }
  }
  /** The sharp picture has a fixed size, so another picture needs its own place on the chip. */
  private newBoard(from: TexImageSource) {
    this.gl.deleteTexture(this.maps.board)
    this.maps.board = this.gl.createTexture()!
    this.picture(this.maps.board, from)
  }
  private sharpening = ''
  /** Makes the sharp drawing in small steps, and only while nothing moves, so the game never stops for it. */
  private async sharpen(key: string) {
    if (this.sharpening === key) return
    this.sharpening = key
    const going = () => key === this.sharpening && key === this.layout.join() && this.state === 'ready'
    const calmly = async () => { await rest(); while (going() && (this.tweens.size || this.aim)) await new Promise((go) => setTimeout(go, 100)); return going() }
    const parts = boardParts(this.layout, FINE), gl = this.gl
    let made: HTMLCanvasElement | null = null
    while (!made && await calmly()) {
      const till = performance.now() + 4
      while (!made && performance.now() < till) { const p = parts.next(); if (p.done) made = p.value }
    }
    if (made && going()) {
      // The picture goes to the graphics chip in thin strips.
      const t = gl.createTexture()!, w = made.width, h = made.height, from = made.getContext('2d')!, strip = 96
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, gl.SRGB8_ALPHA8, w, h)
      let y = 0
      for (; y < h && await calmly(); y += strip) {
        const n = Math.min(strip, h - y)
        gl.bindTexture(gl.TEXTURE_2D, t)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, y, w, n, gl.RGBA, gl.UNSIGNED_BYTE, from.getImageData(0, y, w, n).data)
      }
      if (y >= h && await calmly()) {
        gl.bindTexture(gl.TEXTURE_2D, t)
        this.smooth()
        gl.deleteTexture(this.maps.board)
        this.maps.board = t
        this.printed = 'sharp ' + key
        this.invalidate()
      } else gl.deleteTexture(t)
    }
    if (this.sharpening === key) this.sharpening = ''
  }

  // ---- drawing

  invalidate() { if (!this.frame) this.frame = requestAnimationFrame(this.draw) }

  private draw = (now: number) => {
    this.frame = 0
    if (this.state !== 'ready') return
    const real = this.then ? (now - this.then) / 1000 : 0, dt = real ? Math.min(real, 0.05) : 0.016
    if (real) this.pace(real)
    clearTimeout(this.rest)
    const best = Math.min(devicePixelRatio, 2)
    this.ratio = [best, Math.min(best, 1.5), Math.min(best, 1.25), 1, 0.7][this.grade]
    this.then = now

    for (const t of this.tweens) {
      t.t += dt
      if (t.t < 0) continue
      const k = Math.min(t.t / t.time, 1)
      t.step(k)
      this.dirtyChips = true
      if (k === 1) { this.tweens.delete(t); t.end?.() }
    }
    if (this.aim) {
      const a = this.aim, k = calm ? 1 : 1 - Math.exp(-dt * 7), mix = (p: number, q: number) => p + (q - p) * k
      this.stage = { x: mix(this.stage.x, a.stage.x), y: mix(this.stage.y, a.stage.y), w: mix(this.stage.w, a.stage.w), h: mix(this.stage.h, a.stage.h) }
      this.tilt = mix(this.tilt, a.tilt)
      if (Math.abs(this.tilt - a.tilt) < 0.001 && Math.abs(this.stage.x - a.stage.x) + Math.abs(this.stage.y - a.stage.y) + Math.abs(this.stage.w - a.stage.w) + Math.abs(this.stage.h - a.stage.h) < 0.6) {
        this.stage = a.stage; this.tilt = a.tilt; this.aim = null
      }
    }
    if (this.dirtyChips) this.writeChips()
    this.print()
    this.render()
    if (!this.told) { this.told = true; requestAnimationFrame(() => { this.onReady(); this.invalidate() }) }
    if (this.tweens.size || this.aim) this.invalidate()
    else {
      this.then = 0
      // A slow device moves with a smaller picture, then shows a sharp one when nothing moves.
      if (this.grade) this.rest = window.setTimeout(() => { this.ratio = this.grade < 4 ? best : Math.min(best, 1); this.render() }, 120)
    }
  }

  /** Lowers the picture quality step by step until the motion is smooth. */
  private pace(real: number) {
    this.slow = real > 0.5 ? this.slow : this.slow * 0.9 + (real > 0.026 ? 0.1 : 0)
    if (this.slow < 0.7 || this.grade >= 4) return
    this.slow = 0
    this.grade++
    this.dirtyShade = true
  }

  private uniform(name: string) {
    if (!this.spot.has(name)) this.spot.set(name, this.gl.getUniformLocation(this.main, name))
    return this.spot.get(name)!
  }

  private render() {
    const gl = this.gl, W = innerWidth, H = innerHeight, w = Math.round(W * this.ratio), h = Math.round(H * this.ratio)
    if (this.state !== 'ready' || gl.isContextLost()) return
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h }
    for (const x of this.things()) if (x.fresh && x.count) { x.fresh = false; gl.bindBuffer(gl.ARRAY_BUFFER, x.spots); gl.bufferData(gl.ARRAY_BUFFER, x.data, gl.DYNAMIC_DRAW) }
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE)
    if (this.dirtyShade && this.grade < 4) this.castShade()
    this.dirtyShade = false

    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, w, h)
    gl.clearColor(0.165, 0.094, 0.055, 1)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
    gl.cullFace(gl.BACK)
    gl.useProgram(this.main)
    gl.uniformMatrix4fv(this.uniform('view'), false, this.camera(W, H))
    gl.uniformMatrix4fv(this.uniform('sun'), false, SUN_VIEW)
    const { d } = fit(this.stage, this.tilt)
    gl.uniform3f(this.uniform('eye'), 0, Math.cos(this.tilt) * d, Math.sin(this.tilt) * d)
    gl.uniform3fv(this.uniform('sunAt'), sunZ)
    gl.uniform1f(this.uniform('shadows'), this.grade < 4 ? 1 : 0)
    gl.uniform1i(this.uniform('map'), 0); gl.uniform1i(this.uniform('dark'), 1)
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.dark); gl.activeTexture(gl.TEXTURE0)
    // The front things go first, so the chip skips what they hide. The clear veil goes last.
    for (const x of [...this.tokens, this.rims, this.ring, this.marks, ...this.set, this.table, this.veil]) {
      if (!x.count) continue
      const f = x.finish, t = f.tint ?? [1, 1, 1], s = f.shine ?? [0, 0, 0, 0], g = f.glow ?? [0, 0, 0]
      gl.bindTexture(gl.TEXTURE_2D, this.maps[f.map ?? 'white'])
      gl.uniform4f(this.uniform('tint'), t[0], t[1], t[2], 1)
      gl.uniform4f(this.uniform('shine'), s[0], s[1], s[2], s[3])
      gl.uniform3f(this.uniform('glow'), g[0], g[1], g[2])
      gl.uniform1f(this.uniform('lit'), f.lit === false ? 0 : 1)
      if (x === this.veil) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false) }
      this.stamp(x)
      if (x === this.veil) { gl.disable(gl.BLEND); gl.depthMask(true) }
    }
    gl.bindVertexArray(null)
  }
  private stamp(x: Thing) { this.gl.bindVertexArray(x.vao); this.gl.drawElementsInstanced(this.gl.TRIANGLES, x.solid.faces.length, this.gl.UNSIGNED_SHORT, 0, x.count) }

  /** Draws the table as the lamp sees it, to know what lies in shadow. */
  private castShade() {
    const gl = this.gl, size = SMALL || this.grade > 1 ? 1024 : 2048
    if (!this.dark || this.darkSize !== size) {
      gl.deleteTexture(this.dark); gl.deleteFramebuffer(this.darkFrame)
      this.dark = gl.createTexture(); this.darkFrame = gl.createFramebuffer(); this.darkSize = size
      gl.bindTexture(gl.TEXTURE_2D, this.dark)
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE)
      for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR)
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.darkFrame)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.dark, 0)
      gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE)
    }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.darkFrame)
    gl.viewport(0, 0, size, size)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.cullFace(gl.FRONT)
    gl.useProgram(this.depth)
    gl.uniformMatrix4fv(gl.getUniformLocation(this.depth, 'view'), false, SUN_VIEW)
    for (const x of this.things()) if (x.finish.casts && x.count) this.stamp(x)
  }

  /** The camera that makes the board fill the stage rectangle. */
  private camera(W: number, H: number) {
    const s = this.stage, { d, shift } = fit(s, this.tilt), c = Math.cos(this.tilt), n = Math.sin(this.tilt)
    const near = Math.max(1, d * 0.3), far = d + 70, e = (far + near) / (far - near), f = (2 * far * near) / (far - near)
    const cx = (2 * (s.x + s.w / 2)) / W - 1, cy = 1 - (2 * (s.y + (s.h / 2) * (1 + shift))) / H, kx = s.h / W / T, ky = s.h / H / T
    // The distance from the camera is d - c*Y - n*Z. Each column below is the part of X, Y, Z and the fixed part.
    return new Float32Array([kx, 0, 0, 0, -c * cx, ky * n - c * cy, -c * e, -c, -n * cx, -ky * c - n * cy, -n * e, -n, d * cx, d * cy, d * e - f, d])
  }

  private writeChips() {
    this.dirtyChips = false
    this.dirtyShade = true
    const by: Spot[][] = [[], [], []], gold: Spot[] = []
    const put = (c: Chip) => {
      const x = cellX(c.cell) + c.dx, z = cellZ(c.cell) + 0.15 + c.dz, k = c.size
      const cf = Math.cos(c.flip), sf = Math.sin(c.flip), cs = Math.cos(c.spin), ss = Math.sin(c.spin), ct = Math.cos(c.tilt), st = Math.sin(c.tilt)
      const m = (y: number): Spot => [k * ct * cs, -k * st, k * ct * ss, x, k * (cf * st * cs + sf * ss), k * cf * ct, k * (cf * st * ss - sf * cs), y, k * (sf * st * cs - cf * ss), k * sf * ct, k * (sf * st * ss + cf * cs), z]
      by[c.team].push(m(c.y))
      if (c.gold) gold.push(m(c.y + 0.1))
    }
    for (const c of this.chips) if (c) put(c)
    for (const c of this.flying) put(c)
    this.tokens.forEach((x, i) => x.place(by[i]))
    this.rims.place(gold)
  }

  // ---- the camera and the board

  look(stage: Rect, tilt: number, jump = false) {
    if (stage.w < 20 || stage.h < 20) return
    if (jump) { this.stage = stage; this.tilt = tilt; this.aim = null } else this.aim = { stage, tilt }
    this.invalidate()
  }

  setLayout(layout: number[]) {
    if (layout.join() === this.layout.join()) return
    this.layout = layout
    this.invalidate()
  }

  /** The board cell under a screen point. With `allowed`, it takes the nearest allowed cell. */
  cellAt(px: number, py: number, allowed?: number[]): number {
    const s = this.stage, { d, shift } = fit(s, this.tilt), c = Math.cos(this.tilt), n = Math.sin(this.tilt), k = (2 * T) / s.h
    const v = (s.y + (s.h / 2) * (1 + shift) - py) * k, z = (v * d) / (v * n - c), x = (px - s.x - s.w / 2) * k * (d - n * z)
    if (!Number.isFinite(x) || d - n * z <= 0) return -1
    if (allowed?.length) {
      const by = allowed.map((c) => ({ c, d: Math.hypot((x - cellX(c)) / CELL_W, (z - cellZ(c)) / CELL_H) })).sort((a, b) => a.d - b.d)[0]
      if (by.d < 0.95) return by.c
    }
    const i = Math.floor(x / CELL_W + 5), j = Math.floor(z / CELL_H + 5)
    return i < 0 || i > 9 || j < 0 || j > 9 ? -1 : j * 10 + i
  }

  /** Darkens the board, but not `cells`. A gold frame goes around `framed` and around `focus`. */
  highlight(cells: number[] | null, focus = -1, framed = cells) {
    const list = framed ? [...framed] : []
    for (let c = 0; c < 100; c++) this.veilData.set([255, 255, 255, !cells || cells.includes(c) ? 0 : 118], c * 4)
    if (focus >= 0 && !list.includes(focus)) list.push(focus)
    this.marks.place(list.map((c) => at(cellX(c), 0.012, cellZ(c))))
    this.veil.place(cells ? [at(0, 0, 0)] : [])
    if (this.maps) this.veilUp()
    this.invalidate()
  }
  private veilUp() {
    const gl = this.gl
    gl.bindTexture(gl.TEXTURE_2D, this.maps.veil)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 10, 10, 0, gl.RGBA, gl.UNSIGNED_BYTE, this.veilData)
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST)
  }

  // ---- tokens

  private run(time: number, delay: number, step: (k: number) => void, end?: () => void) {
    if (calm) { step(1); end?.(); this.dirtyChips = true; this.invalidate(); return }
    this.tweens.add({ t: -delay, time, step, end })
    this.invalidate()
  }

  /** Makes the tokens match the board. New tokens fall in, missing ones blow away. */
  sync(board: number[], lines: Line[], last: number, quiet: boolean) {
    const gold = new Set(lines.flatMap((l) => l.cells))
    let fell = false
    for (let i = 0; i < 100; i++) {
      const have = this.chips[i], want = board[i]
      if (have && have.team !== want) { this.blow(have, quiet); this.chips[i] = null }
      if (want >= 0 && !this.chips[i]) {
        const rnd = Math.sin(i * 127.1 + want * 311.7) * 43758.5453, turn = (rnd - Math.floor(rnd) - 0.5) * 0.7
        const c: Chip = { team: want, cell: i, y: 0, dx: 0, dz: 0, spin: turn, flip: 0, tilt: 0, size: 1, gold: false }
        this.chips[i] = c
        if (!quiet) {
          fell = true
          let hit = false
          c.y = 5
          this.run(0.46, 0, (k) => {
            const f = Math.min(k / 0.62, 1), b = Math.max((k - 0.62) / 0.38, 0)
            c.y = 3.6 * (1 - f * f) + Math.sin(b * Math.PI) * 0.16 * (1 - b)
            c.spin = turn + (1 - f) * 2.4
            c.tilt = (1 - f) * 0.5 + Math.sin(b * Math.PI * 2) * 0.07 * (1 - b)
            if (f === 1 && !hit) { hit = true; this.onLand('place') }
          })
        }
      }
    }
    const fresh = lines.map((l) => l.cells.filter((c) => this.chips[c] && !this.chips[c]!.gold)).filter((l) => l.length)
    for (let i = 0; i < 100; i++) if (this.chips[i]?.gold && !gold.has(i)) this.chips[i]!.gold = false
    for (const l of fresh) l.forEach((cell, i) => {
      const c = this.chips[cell]!
      if (quiet) { c.gold = true; return }
      this.run(0.5, (fell ? 0.5 : 0) + i * 0.09, (k) => {
        const e = k * k * (3 - 2 * k)
        c.y = Math.sin(k * Math.PI) * 1.1
        c.flip = e * Math.PI * 2
        if (k > 0.5) c.gold = true
        if (k === 1) c.flip = 0
      }, () => { if (i === 0 || i === l.length - 1) this.onLand('line') })
    })
    this.ring.place(last >= 0 && board[last] >= 0 ? [at(cellX(last), 0.02, cellZ(last) + 0.15)] : [])
    this.dirtyChips = true
    this.invalidate()
  }

  private blow(c: Chip, quiet: boolean) {
    if (quiet) return
    this.flying.add(c)
    c.gold = false
    this.onLand('wind')
    const side = c.cell % 10 < 5 ? -1 : 1, spin = c.spin
    this.run(0.85, 0, (k) => {
      c.y = Math.sin(Math.min(k * 1.3, 1) * 1.57) * 2.4
      c.dx = side * k * k * 11
      c.dz = -k * k * 3
      c.spin = spin + k * 9
      c.tilt = side * -k * 1.4
      c.size = 1 - k * k * 0.5
    }, () => { this.flying.delete(c); this.dirtyChips = true })
  }

  /** Screen position of a cell, for tests and labels. */
  where(cell: number) {
    const s = this.stage, { d, shift } = fit(s, this.tilt), z = cellZ(cell), k = s.h / 2 / T / (d - Math.sin(this.tilt) * z)
    return { x: s.x + s.w / 2 + cellX(cell) * k, y: s.y + (s.h / 2) * (1 + shift) + Math.cos(this.tilt) * z * k }
  }
}
