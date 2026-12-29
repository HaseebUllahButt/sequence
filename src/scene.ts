import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BOARD_H, BOARD_W, CELL_H, CELL_W, TEAMS, drawBoard, traceLeaf, traceVeins } from './art.ts'
import type { Line } from './rules.ts'
import { FOV, fit, type Rect } from './camera.ts'
import woodUrl from './wood.webp'

interface Chip { team: number; cell: number; y: number; dx: number; dz: number; spin: number; flip: number; tilt: number; size: number; gold: boolean }
interface Tween { t: number; time: number; step: (k: number) => void; end?: () => void }

const CHIP_R = 0.315, TOP = 0.001
const cellX = (c: number) => ((c % 10) - 4.5) * CELL_W, cellZ = (c: number) => (Math.floor(c / 10) - 4.5) * CELL_H
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches

export class Scene {
  onReady: () => void = () => {}
  private warm: 'cold' | 'warming' | 'ready' = 'cold'
  onLand: (kind: 'place' | 'line' | 'wind') => void = () => {}
  private r: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80)
  private chips: (Chip | null)[] = new Array(100).fill(null)
  private flying = new Set<Chip>()
  private meshes: THREE.InstancedMesh[]
  private rims: THREE.InstancedMesh
  private boardMat: THREE.MeshLambertMaterial
  private veil: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private veilTex: THREE.DataTexture
  private marks: THREE.InstancedMesh
  private lastRing: THREE.Mesh
  private tweens = new Set<Tween>()
  private frame = 0
  private then = 0
  private stage: Rect = { x: 0, y: 0, w: 1, h: 1 }
  private tilt = 0.9
  private aim: { stage: Rect; tilt: number } | null = null
  private layoutKey = ''
  private sun: THREE.DirectionalLight
  private grade = 0 // 0 is the best picture; it rises on a slow device
  private slow = 0
  private rest = 0
  private dirtyChips = true
  private set = new THREE.Group()

  constructor(canvas: HTMLCanvasElement) {
    const r = (this.r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }))
    r.setPixelRatio(Math.min(devicePixelRatio, 2))
    r.debug.checkShaderErrors = import.meta.env.DEV
    r.shadowMap.enabled = true
    r.shadowMap.type = THREE.PCFShadowMap
    r.shadowMap.autoUpdate = false
    const s = this.scene
    s.background = new THREE.Color('#2a180e')
    s.add(new THREE.HemisphereLight('#fff8ee', '#5a3b28', 1.7))
    const sun = this.sun = new THREE.DirectionalLight('#fff4e4', 1.9)
    sun.position.set(-5, 11, -5.5)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -7.5, right: 7.5, top: 7.5, bottom: -7.5, near: 2, far: 26 })
    sun.shadow.radius = 5
    sun.shadow.bias = -0.0006
    sun.shadow.normalBias = 0.02
    s.add(sun)

    const wood = new THREE.TextureLoader().load(woodUrl, () => this.invalidate())
    wood.colorSpace = THREE.SRGBColorSpace
    wood.wrapS = wood.wrapT = THREE.RepeatWrapping
    wood.repeat.set(4, 4)
    wood.anisotropy = 8
    const table = new THREE.Mesh(new THREE.PlaneGeometry(56, 56), new THREE.MeshLambertMaterial({ map: wood, color: '#e8c6a4' }))
    table.rotation.x = -Math.PI / 2
    table.position.y = -0.3
    table.receiveShadow = true
    s.add(table)

    s.add(this.set)
    // The board: a thick lacquer slab with a rounded edge, and the printed top on it.
    const shape = new THREE.Shape(), hw = BOARD_W / 2, hh = BOARD_H / 2, rad = 0.2
    shape.moveTo(-hw + rad, -hh); shape.lineTo(hw - rad, -hh); shape.quadraticCurveTo(hw, -hh, hw, -hh + rad); shape.lineTo(hw, hh - rad); shape.quadraticCurveTo(hw, hh, hw - rad, hh)
    shape.lineTo(-hw + rad, hh); shape.quadraticCurveTo(-hw, hh, -hw, hh - rad); shape.lineTo(-hw, -hh + rad); shape.quadraticCurveTo(-hw, -hh, -hw + rad, -hh)
    const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.18, bevelSize: 0.09, bevelThickness: 0.06, bevelSegments: 4, curveSegments: 8 })
    slab.rotateX(-Math.PI / 2)
    slab.translate(0, -0.241, 0)
    const body = new THREE.Mesh(slab, new THREE.MeshPhongMaterial({ color: '#8c5a2b', specular: '#3a2a1a', shininess: 40 }))
    body.castShadow = body.receiveShadow = true
    this.set.add(body)
    const top = new THREE.ShapeGeometry(shape, 8), pos = top.attributes.position, uv = top.attributes.uv
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / BOARD_W + 0.5, pos.getY(i) / BOARD_H + 0.5)
    top.rotateX(-Math.PI / 2)
    this.boardMat = new THREE.MeshLambertMaterial({ color: '#ffffff' })
    const face = new THREE.Mesh(top, this.boardMat)
    face.position.y = TOP
    face.receiveShadow = true
    this.set.add(face)

    // The veil darkens cells that the chosen card cannot use.
    this.veilTex = new THREE.DataTexture(new Uint8Array(400), 10, 10)
    this.veilTex.magFilter = THREE.NearestFilter
    this.veilTex.flipY = true
    this.veil = new THREE.Mesh(new THREE.PlaneGeometry(CELL_W * 10, CELL_H * 10), new THREE.MeshBasicMaterial({ map: this.veilTex, transparent: true, opacity: 0, depthWrite: false }))
    this.veil.rotation.x = -Math.PI / 2
    this.veil.position.y = 0.006
    this.veil.visible = false
    this.set.add(this.veil)

    const frame = new THREE.Shape(), fw = CELL_W / 2 - 0.01, fh = CELL_H / 2 - 0.01, fr = 0.1
    const ring = (p: THREE.Path, w: number, h: number, q: number) => { p.moveTo(-w + q, -h); p.lineTo(w - q, -h); p.quadraticCurveTo(w, -h, w, -h + q); p.lineTo(w, h - q); p.quadraticCurveTo(w, h, w - q, h); p.lineTo(-w + q, h); p.quadraticCurveTo(-w, h, -w, h - q); p.lineTo(-w, -h + q); p.quadraticCurveTo(-w, -h, -w + q, -h) }
    ring(frame, fw, fh, fr)
    const hole = new THREE.Path()
    ring(hole, fw - 0.055, fh - 0.055, fr * 0.7)
    frame.holes.push(hole)
    const markGeo = new THREE.ShapeGeometry(frame, 5)
    markGeo.rotateX(-Math.PI / 2)
    this.marks = new THREE.InstancedMesh(markGeo, new THREE.MeshBasicMaterial({ color: '#e8a21c' }), 100)
    this.marks.count = 0
    this.marks.frustumCulled = false
    this.set.add(this.marks)

    // Tokens: a turned disc with a raised chinar leaf.
    const profile = [[0, 0], [0.27, 0], [0.305, 0.02], [CHIP_R, 0.045], [CHIP_R, 0.085], [0.302, 0.108], [0.272, 0.115], [0.262, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y))
    const smooth = new THREE.LatheGeometry(profile, 44).toNonIndexed()
    const leafShape = new THREE.Shape()
    traceLeaf(leafShape, 0, 0, 0.232, 1)
    const leaf = new THREE.ExtrudeGeometry(leafShape, { depth: 0.014, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 2, curveSegments: 4 })
    leaf.rotateX(-Math.PI / 2)
    leaf.translate(0, 0.1, 0)
    const cuts = new THREE.ShapePath()
    traceVeins(cuts, 0, 0, 0.232, 1)
    const veins = new THREE.ShapeGeometry(cuts.toShapes()).toNonIndexed()
    veins.rotateX(-Math.PI / 2)
    veins.translate(0, 0.1275, 0)
    const chipMat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: '#363636', shininess: 55 })
    const all = [...TEAMS, { chip: '#f1e4c6', light: '#17503f' }].map((t) => {
      const paint = (g: THREE.BufferGeometry, hex: string) => { const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); const q = g.clone(); q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q }
      const m = new THREE.InstancedMesh(mergeGeometries([paint(smooth, t.chip), paint(leaf, t.light), paint(veins, t.chip)])!, chipMat, 110)
      m.count = 0
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      this.set.add(m)
      return m
    })
    // The four free corners hold ivory tokens that belong to everyone.
    const corners = all.pop()!
    this.meshes = all
    ;[0, 9, 90, 99].forEach((c, i) => corners.setMatrixAt(i, new THREE.Matrix4().makeScale(1.13, 1, 1.13).setPosition(cellX(c), 0, cellZ(c))))
    corners.count = 4
    const rim = new THREE.TorusGeometry(CHIP_R + 0.006, 0.026, 8, 44)
    rim.rotateX(Math.PI / 2)
    this.rims = new THREE.InstancedMesh(rim, new THREE.MeshPhongMaterial({ color: '#fffaf0', specular: '#5a5a5a', shininess: 55, emissive: '#4a4436' }), 100)
    this.rims.count = 0
    this.rims.frustumCulled = false
    this.set.add(this.rims)
    const lr = new THREE.RingGeometry(CHIP_R + 0.02, CHIP_R + 0.065, 44)
    lr.rotateX(-Math.PI / 2)
    this.lastRing = new THREE.Mesh(lr, new THREE.MeshBasicMaterial({ color: '#1b1b1b' }))
    this.lastRing.position.y = 0.008
    this.lastRing.visible = false
    this.set.add(this.lastRing)

    addEventListener('resize', () => this.invalidate())
    document.addEventListener('visibilitychange', () => { this.then = 0; this.invalidate() })
    this.shadows()
  }

  // ---- drawing

  invalidate() { if (!this.frame) this.frame = requestAnimationFrame(this.draw) }
  private shadows() { this.r.shadowMap.needsUpdate = true; this.invalidate() }

  private draw = (now: number) => {
    this.frame = 0
    if (this.warm !== 'ready') {
      // The graphics chip prepares its programs beside the page, so the menu never freezes.
      if (this.warm === 'cold') {
        this.warm = 'warming'
        const go = () => { this.warm = 'ready'; this.invalidate(); requestAnimationFrame(() => requestAnimationFrame(() => this.onReady())) }
        this.r.compileAsync(this.scene, this.cam).then(go, go)
      }
      return
    }
    const real = this.then ? (now - this.then) / 1000 : 0, dt = real ? Math.min(real, 0.05) : 0.016
    if (real) this.pace(real)
    this.sharpen(false)
    this.then = now
    const w = innerWidth, h = innerHeight, size = this.r.getSize(new THREE.Vector2())
    if (size.x !== w || size.y !== h) this.r.setSize(w, h, false)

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
    this.place(w, h)
    this.r.render(this.scene, this.cam)
    if (this.tweens.size || this.aim) this.invalidate()
    else { this.then = 0; if (this.grade) this.rest = window.setTimeout(() => this.sharpen(true), 120) }
  }

  /** A slow device moves with a smaller picture, then shows a sharp one when nothing moves. */
  private sharpen(still: boolean) {
    clearTimeout(this.rest)
    const best = Math.min(devicePixelRatio, 2), want = still ? (this.grade < 4 ? best : Math.min(best, 1)) : [best, Math.min(best, 1.5), Math.min(best, 1.25), 1, 0.7][this.grade]
    if (this.r.getPixelRatio() === want) return
    this.r.setPixelRatio(want)
    if (still) { this.place(innerWidth, innerHeight); this.r.render(this.scene, this.cam) }
  }

  /** Lowers the picture quality step by step until the motion is smooth. */
  private pace(real: number) {
    this.slow = real > 0.5 ? this.slow : this.slow * 0.9 + (real > 0.026 ? 0.1 : 0)
    if (this.slow < 0.7 || this.grade >= 4) return
    this.slow = 0
    this.grade++
    if (this.grade === 2) { this.sun.shadow.mapSize.set(1024, 1024); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null }
    if (this.grade === 4) this.sun.castShadow = false
    this.r.shadowMap.needsUpdate = true
  }

  /** Places the camera so that the board fills the stage rectangle. */
  private place(w: number, h: number) {
    const { stage: s, cam } = this, { d, shift } = fit(s, this.tilt)
    cam.aspect = s.w / s.h
    cam.position.set(0, Math.cos(this.tilt) * d, Math.sin(this.tilt) * d)
    cam.up.set(0, 0, -1)
    cam.lookAt(0, 0, 0)
    cam.updateMatrixWorld()
    cam.setViewOffset(s.w, s.h, -s.x, -s.y - (shift * s.h) / 2, w, h)
  }

  private writeChips() {
    this.dirtyChips = false
    const n = [0, 0, 0], m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3()
    let g = 0
    const put = (c: Chip) => {
      e.set(c.flip, c.spin, c.tilt, 'XZY')
      m.compose(p.set(cellX(c.cell) + c.dx, c.y, cellZ(c.cell) + 0.15 + c.dz), q.setFromEuler(e), sc.setScalar(c.size))
      this.meshes[c.team].setMatrixAt(n[c.team]++, m)
      if (c.gold) { m.compose(p.setY(c.y + 0.1), q, sc); this.rims.setMatrixAt(g++, m) }
    }
    for (const c of this.chips) if (c) put(c)
    for (const c of this.flying) put(c)
    this.meshes.forEach((x, i) => { x.count = n[i]; x.instanceMatrix.needsUpdate = true })
    this.rims.count = g
    this.rims.instanceMatrix.needsUpdate = true
    this.r.shadowMap.needsUpdate = true
  }

  // ---- the camera and the board

  look(stage: Rect, tilt: number, jump = false) {
    if (stage.w < 20 || stage.h < 20) return
    if (jump) { this.stage = stage; this.tilt = tilt; this.aim = null } else this.aim = { stage, tilt }
    this.invalidate()
  }

  showBoard(on: boolean) { if (this.set.visible !== on) { this.set.visible = on; this.shadows() } }

  setLayout(layout: number[]) {
    const key = layout.join()
    if (key === this.layoutKey) return
    this.layoutKey = key
    this.boardMat.map?.dispose()
    const t = new THREE.CanvasTexture(drawBoard(layout, 2048))
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    this.boardMat.map = t
    this.boardMat.needsUpdate = true
    this.invalidate()
  }

  /** The board cell under a screen point. With `allowed`, it takes the nearest allowed cell. */
  cellAt(px: number, py: number, allowed?: number[]): number {
    const ray = new THREE.Raycaster()
    ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.cam)
    const at = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3())
    if (!at) return -1
    if (allowed?.length) {
      const by = allowed.map((c) => ({ c, d: Math.hypot((at.x - cellX(c)) / CELL_W, (at.z - cellZ(c)) / CELL_H) })).sort((a, b) => a.d - b.d)[0]
      if (by.d < 0.95) return by.c
    }
    const x = Math.floor(at.x / CELL_W + 5), y = Math.floor(at.z / CELL_H + 5)
    return x < 0 || x > 9 || y < 0 || y > 9 ? -1 : y * 10 + x
  }

  highlight(cells: number[] | null, focus = -1) {
    const d = this.veilTex.image.data as Uint8Array, m = new THREE.Matrix4()
    const list = cells ? [...cells] : []
    for (let c = 0; c < 100; c++) d.set([8, 14, 12, !cells || cells.includes(c) ? 0 : 118], c * 4)
    if (focus >= 0 && !list.includes(focus)) list.push(focus)
    list.forEach((c, i) => this.marks.setMatrixAt(i, m.makeTranslation(cellX(c), 0.012, cellZ(c))))
    this.marks.count = list.length
    this.marks.instanceMatrix.needsUpdate = true
    this.veilTex.needsUpdate = true
    this.veil.visible = !!cells
    this.veil.material.opacity = 1
    this.invalidate()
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
    this.lastRing.visible = last >= 0 && board[last] >= 0
    if (last >= 0) this.lastRing.position.set(cellX(last), 0.02, cellZ(last) + 0.15)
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

  /** The winning tokens jump in a wave, twice. */
  cheer(cells: number[]) {
    for (const round of [0, 1]) cells.forEach((cell, i) => {
      const c = this.chips[cell]
      if (c) this.run(0.55, round * 1.1 + i * 0.09, (k) => { c.y = Math.sin(k * Math.PI) * 1.3; c.flip = k === 1 ? 0 : k * k * (3 - 2 * k) * Math.PI * 2 }, () => { if (i === 0) this.onLand('place') })
    })
  }

  /** Screen position of a cell, for tests and labels. */
  where(cell: number) {
    const v = new THREE.Vector3(cellX(cell), 0, cellZ(cell)).project(this.cam)
    return { x: ((v.x + 1) / 2) * innerWidth, y: ((1 - v.y) / 2) * innerHeight }
  }
}
