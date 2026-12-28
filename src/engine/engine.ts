import * as THREE from 'three'
import { appearanceFromSeed } from '../../shared/appearance'
import type { CharacterAppearance, OperationalState, Quality, Snapshot } from '../../shared/types'
import { FloorSim, type Actor } from './actors'
import { FH, FOOT_X, FOOT_Y, forge, FW, POSES, PPM } from './forge'
import { buildFloor } from './furniture'
import { Mesher } from './mesher'
import { buildPlan, inside, type FloorPlan } from './plan'
import { buildTextures, LAYERS, TEX } from './textures'

export type ViewMode = 'building' | 'floor' | 'global'
export type Tier = 'baixa' | 'media' | 'alta'
export interface Hover { agentId: string; x: number; y: number }
export interface Insets { left: number; right: number; top: number; bottom: number }
export interface Diagnostics { fps: number; frameMs: number; drawCalls: number; triangles: number; geometries: number; textures: number; sprites: number; tier: Tier; heapMb: number | null }

const AW = 4080, AH = 2068, COLS = AW / FW, SLOTS = COLS * (AH / FH)
const ELEV_FLOOR = Math.PI / 6, ELEV_BUILDING = 0.36, AZ = Math.PI / 4, PITCH = 4.5, MAX_FLOORS = 10, MAX_CHARS = 128
const TIERS: Record<Tier, { dpr: number; fps: number; lines: boolean }> = { baixa: { dpr: 1, fps: 30, lines: false }, media: { dpr: 1.25, fps: 60, lines: true }, alta: { dpr: 2, fps: 60, lines: true } }
const STATE_CODE: Record<OperationalState, number> = { idle: 0, working: 1, waiting: 2, error: 3, disconnected: 4 }

const VERT = /* glsl */ `
in vec4 color; in vec3 uvl;
uniform vec2 uHide; uniform float uDim;
out vec4 vC; out vec2 vUv; flat out float vLayer; flat out float vGlow;
void main() {
  float code = floor(uvl.z + .5); vGlow = step(128., code); code -= vGlow * 128.;
  float flag = floor(code / 32.); vLayer = code - flag * 32.;
  vC = color; vUv = uvl.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  if ((flag == 1. && uHide.x > .5) || (flag == 2. && uHide.y > .5)) gl_Position = vec4(2., 2., 2., 1.);
}`
const FRAG = /* glsl */ `
precision highp float; precision highp sampler2DArray;
uniform sampler2DArray uTex; uniform float uDim, uFade;
in vec4 vC; in vec2 vUv; flat in float vLayer; flat in float vGlow;
out vec4 o;
void main() {
  vec4 t = texture(uTex, vec3(vUv, vLayer));
  vec3 c = vC.rgb * t.rgb;
  c = mix(c, c * vec3(.30, .34, .42), uDim * (1. - vGlow * .6));
  o = vec4(c, vC.a * t.a * uFade);
  if (o.a < .004) discard;
}`

interface Floor { id: string; index: number; plan: FloorPlan; sim: FloorSim; group: THREE.Group; goal: THREE.Vector3; dim: number; dimGoal: number; shown: boolean; idle: number; name: string }
interface CamState { az: number; el: number; zoom: number; x: number; y: number; z: number }

export class Engine {
  onHover: (h: Hover | null) => void = () => {}
  onPick: (agentId: string | null) => void = () => {}
  onFloor: (departmentId: string) => void = () => {}
  onCamera: (s: { moved: boolean; following: string | null }) => void = () => {}
  onDiagnostics: (d: Diagnostics) => void = () => {}

  private gl: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 800)
  private now: CamState = { az: AZ, el: ELEV_FLOOR, zoom: 40, x: 7, y: 0, z: 7 }
  private want: CamState = { ...this.now }
  private home: CamState = { ...this.now }
  private floors: Floor[] = []
  private actors: { a: Actor; f: Floor; look: CharacterAppearance; n: number; slot: number }[] = []
  private byAgent = new Map<string, number>()
  private mode: ViewMode = 'building'
  private focus = 0
  private follow: string | null = null
  private selected: string | null = null
  private hovered: string | null = null
  private marker: { floor: number; x: number; z: number; t: number } | null = null
  private insets: Insets = { left: 0, right: 0, top: 0, bottom: 0 }
  private mats: { solid: THREE.ShaderMaterial; lines: THREE.ShaderMaterial; clear: THREE.ShaderMaterial }
  private chars!: THREE.Mesh; private blobs!: THREE.Mesh; private icons!: THREE.Mesh; private screens: THREE.Mesh | null = null
  private atlas: THREE.DataTexture; private cell: THREE.DataTexture
  private slots = new Map<number, number>(); private slotKey = new Int32Array(SLOTS).fill(-1); private slotUse = new Uint32Array(SLOTS); private frame = 0; private hand = 0
  private labels = new Map<string, HTMLElement>(); private labelW = new Map<string, number>(); private stale = 0
  private quality: Quality = 'auto'; private tier: Tier = 'alta'
  private raf = 0; private last = 0; private acc = 0; private dirty = true; private calm = false; private disposed = false; private tick = 0
  private stat = { frames: 0, ms: 0, since: 0, slow: 0, good: 0, rendered: 0, raf: 0 }
  private ro: ResizeObserver; private w = 1; private h = 1
  private cleanups: (() => void)[] = []

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace // as cores já saem prontas dos shaders
    this.gl.setClearColor(0, 0)
    this.gl.info.autoReset = true
    const tex = new THREE.DataArrayTexture(buildTextures(), TEX, TEX, LAYERS.length)
    Object.assign(tex, { format: THREE.RGBAFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.NearestFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: Math.min(8, this.gl.capabilities.getMaxAnisotropy()), needsUpdate: true })
    const make = (extra: THREE.ShaderMaterialParameters) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTex: { value: tex }, uHide: { value: new THREE.Vector2() }, uDim: { value: 0 }, uFade: { value: 1 } }, ...extra })
    this.mats = { solid: make({ polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }), lines: make({ transparent: true }), clear: make({ transparent: true, depthWrite: false, side: THREE.DoubleSide }) }
    this.atlas = new THREE.DataTexture(new Uint8Array(AW * AH * 4), AW, AH); this.atlas.magFilter = this.atlas.minFilter = THREE.LinearFilter; this.atlas.needsUpdate = true
    this.cell = new THREE.DataTexture(new Uint8Array(FW * FH * 4), FW, FH); this.cell.needsUpdate = true
    this.buildInstanced()
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(canvas.parentElement ?? canvas); this.resize()
    this.bindInput()
    const vis = () => { if (document.hidden) { cancelAnimationFrame(this.raf); this.raf = 0 } else this.start() }
    document.addEventListener('visibilitychange', vis); this.cleanups.push(() => document.removeEventListener('visibilitychange', vis))
    const lost = (e: Event) => { e.preventDefault(); cancelAnimationFrame(this.raf); this.raf = 0 }, back = () => { this.slots.clear(); this.slotKey.fill(-1); this.start() }
    canvas.addEventListener('webglcontextlost', lost); canvas.addEventListener('webglcontextrestored', back)
    this.start()
  }

  // Empresa ----------------------------------------------------------------------------------
  load(s: Snapshot) {
    this.clear()
    const status = new Map(s.status.map(x => [x.agentId, x.state]))
    const cache = new Map<string, THREE.BufferGeometry[]>()
    for (const d of [...s.departments].sort((a, b) => a.floor - b.floor)) {
      const team = s.agents.filter(a => a.departmentId === d.id), staff = team.filter(a => !a.isManager).sort((a, b) => a.seat - b.seat)
      const plan = buildPlan(d.officeModel, staff.length), key = `${d.officeModel}/${staff.length}`
      let geo = cache.get(key); if (!geo) cache.set(key, (geo = toGeometry(buildFloor(plan))))
      const group = new THREE.Group(), index = this.floors.length
      const sim = new FloorSim(plan, team.map(a => ({ id: a.id, seed: a.appearanceSeed, seat: a.isManager ? -1 : staff.indexOf(a), state: status.get(a.id) ?? 'disconnected' })))
      const floor: Floor = { id: d.id, index, plan, sim, group, goal: new THREE.Vector3(), dim: 0, dimGoal: 0, shown: true, idle: 0, name: d.name }
      const parts: [THREE.Object3D, THREE.ShaderMaterial, number][] = [[new THREE.Mesh(geo[0], this.mats.solid), this.mats.solid, 0], [new THREE.LineSegments(geo[1], this.mats.lines), this.mats.lines, 1], [new THREE.Mesh(geo[2], this.mats.clear), this.mats.clear, 5]]
      for (const [o, m, order] of parts) { o.renderOrder = order; o.onBeforeRender = () => { m.uniforms.uDim.value = floor.dim; m.uniformsNeedUpdate = true }; group.add(o) }
      this.scene.add(group); this.floors.push(floor)
      for (const a of sim.actors) { const seed = team.find(t => t.id === a.id)!.appearanceSeed; this.byAgent.set(a.id, this.actors.length); this.actors.push({ a, f: floor, look: appearanceFromSeed(seed), n: this.actors.length, slot: -1 }) }
    }
    this.focus = Math.min(this.focus, this.floors.length - 1)
    this.buildScreens()
    this.layout(true)
  }
  setStatus(list: { agentId: string; state: OperationalState }[]) {
    for (const s of list) { const n = this.byAgent.get(s.agentId); if (n !== undefined) this.actors[n].f.sim.setState(s.agentId, s.state) }
    this.syncScreens(); this.dirty = true
  }
  private clear() {
    const seen = new Set<THREE.BufferGeometry>()
    for (const f of this.floors) { this.scene.remove(f.group); f.group.traverse(o => { const g = (o as THREE.Mesh).geometry; if (g) seen.add(g) }) }
    seen.forEach(g => g.dispose())
    if (this.screens) { this.scene.remove(this.screens); this.screens.geometry.dispose(); (this.screens.material as THREE.Material).dispose(); this.screens = null }
    this.floors = []; this.actors = []; this.byAgent.clear(); this.slots.clear(); this.slotKey.fill(-1); this.selected = this.hovered = this.follow = null; this.marker = null
  }

  // Visões -----------------------------------------------------------------------------------
  setView(mode: ViewMode, departmentId?: string | null) {
    const i = departmentId ? this.floors.findIndex(f => f.id === departmentId) : this.focus
    if (i >= 0) this.focus = i
    this.mode = mode; this.follow = null; this.stale = 2; this.layout(false)
  }
  get freeArea() { return { left: this.insets.left, right: this.w - this.insets.right } }
  setInsets(i: Insets) { if (JSON.stringify(i) === JSON.stringify(this.insets)) return; this.insets = i; this.layout(false, true) }
  setQuality(q: Quality) { this.quality = q; if (q !== 'auto') this.applyTier(q); else this.applyTier('alta') }
  setCalm(on: boolean) { this.calm = on; if (on) Object.assign(this.now, this.want); this.dirty = true }
  setLabel(id: string, el: HTMLElement | null) { if (el) { this.labels.set(id, el); this.stale = 2 } else this.labels.delete(id); this.dirty = true }
  select(agentId: string | null) { this.selected = agentId; this.dirty = true }
  followAgent(agentId: string | null) { this.follow = agentId; if (agentId) { this.want.zoom = Math.max(this.want.zoom, 74) } this.emitCamera() }
  resetCamera() { this.follow = null; Object.assign(this.want, this.home); this.now.az = wrapNear(this.now.az, this.want.az); this.emitCamera(); this.dirty = true }
  rotate(steps: number) { this.want.az += (steps * Math.PI) / 2; if (this.mode === 'global') this.placeGlobal(false); this.emitCamera(); this.dirty = true }
  zoomBy(k: number) { this.want.zoom = clamp(this.want.zoom * k, 6, 220); this.emitCamera(); this.dirty = true }
  panBy(dx: number, dy: number) { this.pan(dx, dy, this.want); this.follow = null; this.emitCamera(); this.dirty = true }
  screenOf(agentId: string): { x: number; y: number } | null { const n = this.byAgent.get(agentId); if (n === undefined) return null; const { a, f } = this.actors[n]; return f.shown ? this.project(f.group.position.x + a.x, f.group.position.y + 1.7, f.group.position.z + a.z) : null }
  visualOf(agentId: string) { const n = this.byAgent.get(agentId); return n === undefined ? null : this.actors[n].a.visual }
  /** Usado pelos testes de ponta a ponta. */
  debug() { return { mode: this.mode, focus: this.focus, tier: this.tier, floors: this.floors.length, actors: this.actors.map(({ a, f }) => ({ id: a.id, x: a.x, z: a.z, floor: f.index, visual: a.visual })), cam: { ...this.now }, info: { ...this.gl.info.memory, calls: this.gl.info.render.calls } } }

  private layout(snap: boolean, keepCamera = false) {
    if (!this.floors.length) { this.dirty = true; return }
    const n = this.floors.length, foc = this.floors[this.focus]
    this.floors.forEach((f, i) => {
      f.goal.set(0, i * PITCH, 0); f.dimGoal = 0; f.shown = true
      if (this.mode === 'floor') { if (i > this.focus) f.goal.y += 26; f.dimGoal = i < this.focus ? 0.72 : 0 }
    })
    const v: CamState = { az: AZ, el: ELEV_FLOOR, zoom: 40, x: 0, y: 0, z: 0 }
    const box = { w: Math.max(200, this.w - this.insets.left - this.insets.right), h: Math.max(200, this.h - this.insets.top - this.insets.bottom) }
    if (this.mode === 'global') { this.home = { ...v, ...this.placeGlobal(true, box) } }
    else {
      const fit = (list: Floor[], el: number) => {
        const c = Math.cos(AZ), s = Math.sin(AZ); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
        for (const f of list) for (const [px, pz] of f.plan.model.poly) for (const y of [f.goal.y - 0.4, f.goal.y + 2.9]) { const sx = px * c - pz * s, sy = y * Math.cos(el) - (px * s + pz * c) * Math.sin(el); x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy) }
        return { x0, x1, y0, y1 }
      }
      v.el = this.mode === 'building' ? ELEV_BUILDING : ELEV_FLOOR
      const b = fit(this.mode === 'building' ? this.floors : [foc], v.el)
      v.zoom = Math.min(box.w / (b.x1 - b.x0), box.h / (b.y1 - b.y0)) * 0.95
      // Alvo: ponto cuja projeção cai no centro da caixa.
      const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; v.y = cy / Math.cos(v.el); v.x = cx * Math.cos(AZ); v.z = -cx * Math.sin(AZ)
      this.home = v
    }
    void n
    if (!keepCamera || !this.moved()) { this.want = { ...this.home, az: snap ? AZ : nearestTurn(this.want.az) }; if (!snap && this.mode !== 'global') this.recenter() }
    if (snap || this.calm) { Object.assign(this.now, this.want); for (const f of this.floors) { f.group.position.copy(f.goal); f.dim = f.dimGoal } }
    this.emitCamera(); this.dirty = true
  }
  private moved() { return Math.abs(this.want.zoom - this.lastHome.zoom) > 0.01 || Math.abs(this.want.x - this.lastHome.x) + Math.abs(this.want.y - this.lastHome.y) + Math.abs(this.want.z - this.lastHome.z) > 0.01 }
  private lastHome: CamState = { ...this.now }
  /** Ao trocar de vista girada, mantém o ângulo e centraliza pelo meio do andar. */
  private recenter() {
    if (Math.abs(Math.cos(this.want.az - AZ) - 1) < 1e-6) return
    const p = this.floors[this.focus].plan.model.poly, cx = (Math.min(...p.map(q => q[0])) + Math.max(...p.map(q => q[0]))) / 2, cz = (Math.min(...p.map(q => q[1])) + Math.max(...p.map(q => q[1]))) / 2
    this.want.x = cx; this.want.z = cz; this.want.y = this.mode === 'building' ? ((this.floors.length - 1) * PITCH) / 2 + 1 : this.focus * PITCH + 1
  }
  /** Visão global: os andares se espalham no plano da tela para nenhum cobrir o outro. */
  private placeGlobal(_fit: boolean, box = { w: Math.max(200, this.w - this.insets.left - this.insets.right), h: Math.max(200, this.h - this.insets.top - this.insets.bottom) }) {
    const n = this.floors.length, W = 25, H = 16.5
    let best = { cols: 1, zoom: 0 }
    for (let c = 1; c <= n; c++) { const r = Math.ceil(n / c), z = Math.min(box.w / (c * W), box.h / (r * H)); if (z > best.zoom) best = { cols: c, zoom: z } }
    const rows = Math.ceil(n / best.cols), az = this.want.az, R = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), U = new THREE.Vector3(-Math.sin(ELEV_FLOOR) * Math.sin(az), Math.cos(ELEV_FLOOR), -Math.sin(ELEV_FLOOR) * Math.cos(az))
    this.floors.forEach((f, i) => {
      const r = Math.floor(i / best.cols), inRow = Math.min(best.cols, n - r * best.cols), c = (i % best.cols) - (inRow - 1) / 2, p = f.plan.model.poly
      const mx = (Math.min(...p.map(q => q[0])) + Math.max(...p.map(q => q[0]))) / 2, mz = (Math.min(...p.map(q => q[1])) + Math.max(...p.map(q => q[1]))) / 2
      f.goal.set(-mx, 0, -mz).addScaledVector(R, c * W).addScaledVector(U, ((rows - 1) / 2 - r) * H - 1.1); f.dimGoal = 0
    })
    return { zoom: best.zoom * 0.98, x: 0, y: 0, z: 0 }
  }
  private emitCamera() { const m = Math.abs(this.want.zoom - this.home.zoom) > 0.5 || Math.hypot(this.want.x - this.home.x, this.want.y - this.home.y, this.want.z - this.home.z) > 0.2 || Math.abs(Math.cos(this.want.az - this.home.az) - 1) > 1e-3; this.lastHome = m ? this.lastHome : { ...this.want }; this.onCamera({ moved: m, following: this.follow }) }

  // Laço -------------------------------------------------------------------------------------
  private start() { if (this.raf || this.disposed) return; this.last = performance.now(); this.stat.since = this.last; this.stat.raf = this.stat.rendered = this.stat.ms = 0; this.raf = requestAnimationFrame(this.loop); this.dirty = true }
  private loop = (t: number) => {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t; this.acc += dt; this.stat.raf++
    if (this.acc < 1 / TIERS[this.tier].fps - 0.004) return
    const step = Math.min(0.1, this.acc); this.acc = 0
    const t0 = performance.now()
    if (this.advance(step)) { this.draw(); this.stat.rendered++ }
    this.stat.ms += performance.now() - t0
    if (t - this.stat.since > 1000) this.measure(t)
  }
  private advance(dt: number): boolean {
    let live = this.dirty; this.dirty = false
    // Quadros de pose mudam no máximo 8 vezes por segundo; parado, nada é redesenhado.
    this.tick += dt; if (Math.floor(this.tick * 8) !== Math.floor((this.tick - dt) * 8)) live = true
    for (const f of this.floors) {
      f.shown = this.onScreen(f)
      // Andares fora da tela simulam em passos largos.
      f.idle += dt; if (!f.shown && f.idle < 0.25) continue
      if (f.sim.step(f.shown ? Math.min(f.idle, 0.1) : f.idle) && f.shown) live = true
      f.idle = 0
      const k = this.calm ? 1 : 1 - Math.exp(-dt * 6.5); if (f.group.position.distanceToSquared(f.goal) > 1e-6 || Math.abs(f.dim - f.dimGoal) > 1e-3) { f.group.position.lerp(f.goal, k); f.dim += (f.dimGoal - f.dim) * k; live = true }
    }
    if (this.follow) { const q = this.actors[this.byAgent.get(this.follow)!]; if (q) { this.want.x = q.f.goal.x + q.a.x; this.want.y = q.f.goal.y + 0.8; this.want.z = q.f.goal.z + q.a.z } }
    if (this.marker) { this.marker.t += dt; live = true; if (this.marker.t > 1.6) this.marker = null }
    const k = this.calm ? 1 : 1 - Math.exp(-dt * 8)
    for (const p of ['az', 'el', 'zoom', 'x', 'y', 'z'] as const) { const d = this.want[p] - this.now[p]; if (Math.abs(d) > 1e-4) { this.now[p] += p === 'zoom' ? this.now[p] * (Math.pow(this.want.zoom / this.now.zoom, k) - 1) : d * k; live = true } }
    return live
  }
  private onScreen(f: Floor) {
    if (this.mode === 'floor' && f.index > this.focus && f.group.position.distanceToSquared(f.goal) < 60) return false
    const p = this.project(f.group.position.x + 7, f.group.position.y + 1.4, f.group.position.z + 7), r = this.now.zoom * 13
    return p.x > -r && p.x < this.w + r && p.y > -r && p.y < this.h + r
  }
  private updateCamera() {
    const { az, el, zoom, x, y, z } = this.now, cx = (this.insets.left - this.insets.right) / 2, cy = (this.insets.top - this.insets.bottom) / 2
    this.cam.left = (-this.w / 2 - cx) / zoom; this.cam.right = (this.w / 2 - cx) / zoom; this.cam.top = (this.h / 2 + cy) / zoom; this.cam.bottom = (-this.h / 2 + cy) / zoom
    this.cam.position.set(x + Math.sin(az) * Math.cos(el) * 200, y + Math.sin(el) * 200, z + Math.cos(az) * Math.cos(el) * 200); this.cam.lookAt(x, y, z); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld()
  }
  private project(x: number, y: number, z: number) {
    const { az, el, zoom } = this.now, dx = x - this.now.x, dy = y - this.now.y, dz = z - this.now.z, sx = dx * Math.cos(az) - dz * Math.sin(az), sy = dy * Math.cos(el) - (dx * Math.sin(az) + dz * Math.cos(az)) * Math.sin(el)
    return { x: this.w / 2 + (this.insets.left - this.insets.right) / 2 + sx * zoom, y: this.h / 2 + (this.insets.top - this.insets.bottom) / 2 - sy * zoom }
  }
  private draw() {
    this.frame++
    this.updateCamera()
    const sx = Math.sin(this.now.az), cz = Math.cos(this.now.az), hide = [sx < -0.05 ? 1 : 0, cz < -0.05 ? 1 : 0]
    for (const m of Object.values(this.mats)) m.uniforms.uHide.value.set(hide[0], hide[1])
    // De longe o contorno de 1 px pesaria mais que o desenho: ele some aos poucos.
    this.mats.lines.uniforms.uFade.value = clamp((this.now.zoom - 6) / 26, 0.16, 1)
    for (const f of this.floors) f.group.visible = f.shown
    this.updateChars()
    if (this.screens) { const u = (this.screens.material as THREE.ShaderMaterial).uniforms; u.uTime.value = Math.floor(this.tick * 8) / 8; this.floors.forEach((f, i) => { u.uFloor.value[i].set(f.group.position.x, f.shown ? f.group.position.y : -9999, f.group.position.z, f.dim) }) }
    this.gl.render(this.scene, this.cam)
    if (this.stale && this.stale-- === 1) for (const [id, el] of this.labels) this.labelW.set(id, el.offsetWidth + 4)
    this.floors.forEach(f => {
      const el = this.labels.get(f.id); if (!el) return
      const p = f.plan.model.poly, side = this.mode === 'global' ? this.top(f, p) : this.edge(f, p)
      const vis = f.shown && !(this.mode === 'floor' && f.index > this.focus)
      el.style.opacity = vis ? '1' : '0'; el.style.pointerEvents = vis ? 'auto' : 'none'; if (vis) el.style.transform = `translate3d(${Math.round(this.mode === 'global' ? side.x : Math.max(side.x, this.insets.left + (this.labelW.get(f.id) ?? 0) + 10))}px,${Math.round(side.y)}px,0)`
    })
  }
  /** Extremo esquerdo do andar na tela: onde a etiqueta se apoia. */
  private edge(f: Floor, poly: [number, number][]) { let best = { x: 1e9, y: 0 }; for (const [x, z] of poly) { const p = this.project(f.group.position.x + x, f.group.position.y + 1.2, f.group.position.z + z); if (p.x < best.x) best = p } return best }

  /** Centro do topo do andar na tela, para a etiqueta da visão global. */
  private top(f: Floor, poly: [number, number][]) { let x0 = 1e9, x1 = -1e9, y = 1e9; for (const [x, z] of poly) { const p = this.project(f.group.position.x + x, f.group.position.y + 2.8, f.group.position.z + z); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y = Math.min(y, p.y) } return { x: (x0 + x1) / 2, y: y - 12 } }

  // Personagens ------------------------------------------------------------------------------
  private buildInstanced() {
    const quad = () => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = 0; return g }
    const attr = (g: THREE.InstancedBufferGeometry, name: string, size: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX_CHARS * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a) }
    const add = (g: THREE.InstancedBufferGeometry, m: THREE.ShaderMaterialParameters, order: number) => { const o = new THREE.Mesh(g, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...m })); o.frustumCulled = false; o.renderOrder = order; this.scene.add(o); return o }
    const gc = quad(); attr(gc, 'iPos', 4); attr(gc, 'iTint', 4); attr(gc, 'iSlot', 1)
    this.chars = add(gc, {
      uniforms: { uAtlas: { value: this.atlas }, uAz: { value: 0 }, uCe: { value: 1 }, uView: { value: new THREE.Vector3() } }, side: THREE.DoubleSide, alphaToCoverage: true,
      vertexShader: /* glsl */ `in vec4 iPos; in vec4 iTint; in float iSlot; uniform float uAz, uCe; uniform vec3 uView; out vec2 vUv; out vec4 vT; flat out vec2 vO;
        void main() { vec2 px = position.xy * vec2(${FW}., ${FH}.); vUv = vec2(px.x, ${FH}. - px.y); vT = iTint;
          float c = mod(iSlot, ${COLS}.); vO = vec2(c * ${FW}., floor(iSlot / ${COLS}.) * ${FH}.);
          vec2 m = (px - vec2(${FOOT_X}., ${FH - FOOT_Y}.)) / ${PPM}.;
          vec3 w = iPos.xyz + vec3(cos(uAz), 0., -sin(uAz)) * m.x + vec3(0., m.y / uCe, 0.) + uView * iPos.w;
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); if (iSlot < 0.) gl_Position = vec4(2., 2., 2., 1.); }`,
      // Amostragem "nítida bilinear": pixels duros quando perto, médias suaves quando longe.
      fragmentShader: /* glsl */ `precision highp float; uniform sampler2D uAtlas; in vec2 vUv; in vec4 vT; flat in vec2 vO; out vec4 o;
        vec4 at(vec2 p) { p = clamp(p, vec2(.5), vec2(${FW - 0.5}, ${FH - 0.5})); return texture(uAtlas, (vO + p) / vec2(${AW}., ${AH}.)); }
        void main() { vec2 fw = max(fwidth(vUv), vec2(1e-4)); vec4 t;
          if (fw.x > 1.3) { vec2 d = fw * .25; t = (at(vUv + d) + at(vUv - d) + at(vUv + vec2(d.x, -d.y)) + at(vUv + vec2(-d.x, d.y))) * .25; }
          else { vec2 s = floor(vUv + .5); t = at(s + clamp((vUv - s) / fw, -.5, .5)); }
          if (t.a < .35) discard; vec3 c = t.rgb / t.a; float g = dot(c, vec3(.3, .59, .11));
          c = mix(c, vec3(g) * .8 + vec3(.05, .06, .08), vT.x); c = mix(c, c * vec3(.30, .34, .42), vT.y); c += vT.z * vec3(.16, .11, .05); o = vec4(c, min(1., t.a * 1.4)); }`,
    }, 2)
    const gb = quad(); attr(gb, 'iPos', 3); attr(gb, 'iRing', 3)
    this.blobs = add(gb, {
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `in vec3 iPos; in vec3 iRing; out vec2 vP; out vec3 vR; void main() { vP = position.xy * 2. - 1.; vR = iRing; vec3 w = iPos + vec3(vP.x, 0., vP.y) * iRing.z; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: /* glsl */ `precision highp float; in vec2 vP; in vec3 vR; out vec4 o; void main() { float d = length(vP); float f = fwidth(d);
        if (vR.x < .5) { o = vec4(.05, .04, .06, .42 * (1. - smoothstep(.35, 1., d)) * vR.y); }
        else { float r = smoothstep(.80 - f, .80, d) * (1. - smoothstep(.95, .95 + f, d)); o = vec4(vR.x > 1.5 ? vec3(.93, .59, .36) : vec3(.95, .93, .88), (r + .12 * (1. - step(.8, d))) * vR.y); } if (o.a < .01) discard; }`,
    }, 3)
    const gi = quad(); attr(gi, 'iPos', 4); attr(gi, 'iKind', 2)
    this.icons = add(gi, {
      uniforms: { uZoom: { value: 40 }, uAz: this.chars.material instanceof THREE.ShaderMaterial ? this.chars.material.uniforms.uAz : { value: 0 }, uTime: { value: 0 }, uCe: { value: 1 }, uTex: { value: iconTexture() } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: /* glsl */ `in vec4 iPos; in vec2 iKind; uniform float uAz, uCe, uZoom; out vec2 vP; flat out float vK; void main() { vP = position.xy; vK = iKind.x; vec2 m = (position.xy - vec2(.5, 0.)) * iPos.w / uZoom; vec3 w = iPos.xyz + vec3(cos(uAz), 0., -sin(uAz)) * m.x + vec3(0., (m.y) / uCe, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: /* glsl */ `precision highp float; uniform sampler2D uTex; in vec2 vP; flat in float vK; out vec4 o; void main() { o = texture(uTex, vec2((vK + vP.x) / 5., vP.y)); if (o.a < .02) discard; }`,
    }, 9)
  }
  /** Reserva um espaço no atlas para o quadro; devolve −1 se o orçamento deste frame acabou. */
  private sprite(n: number, look: CharacterAppearance, pose: number, dir: number, budget: { ms: number }): number {
    const key = (n * POSES.length + pose) * 8 + dir, have = this.slots.get(key)
    if (have !== undefined) { this.slotUse[have] = this.frame; return have }
    if (budget.ms <= 0) return -1
    const t = performance.now()
    let s = -1
    for (let k = 0; k < SLOTS; k++) { this.hand = (this.hand + 1) % SLOTS; if (this.slotKey[this.hand] < 0 || this.slotUse[this.hand] + 240 < this.frame) { s = this.hand; break } }
    if (s < 0) return -1
    if (this.slotKey[s] >= 0) this.slots.delete(this.slotKey[s])
    const px = this.cell.image.data as Uint8Array<ArrayBuffer>; forge(look, POSES[pose], dir, px); premultiply(px); this.cell.needsUpdate = true
    this.gl.copyTextureToTexture(this.cell, this.atlas, null, new THREE.Vector2((s % COLS) * FW, Math.floor(s / COLS) * FH))
    this.slots.set(key, s); this.slotKey[s] = key; this.slotUse[s] = this.frame
    budget.ms -= performance.now() - t
    return s
  }
  private updateChars() {
    const u = (this.chars.material as THREE.ShaderMaterial).uniforms, ui = (this.icons.material as THREE.ShaderMaterial).uniforms, { az, el, zoom } = this.now
    u.uAz.value = az; u.uCe.value = ui.uCe.value = Math.cos(el); u.uView.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)); ui.uZoom.value = zoom; ui.uTime.value = this.tick
    const g = this.chars.geometry as THREE.InstancedBufferGeometry, b = this.blobs.geometry as THREE.InstancedBufferGeometry, q = this.icons.geometry as THREE.InstancedBufferGeometry
    const P = g.attributes.iPos.array as Float32Array, T = g.attributes.iTint.array as Float32Array, S = g.attributes.iSlot.array as Float32Array, BP = b.attributes.iPos.array as Float32Array, BR = b.attributes.iRing.array as Float32Array, IP = q.attributes.iPos.array as Float32Array, IK = q.attributes.iKind.array as Float32Array
    const budget = { ms: 7 }; let c = 0, m = 0, k = 0
    const blob = (x: number, y: number, z: number, kind: number, a: number, r: number) => { if (m >= MAX_CHARS) return; BP.set([x, y, z], m * 3); BR.set([kind, a, r], m * 3); m++ }
    const small = zoom < 13
    for (const e of this.actors) {
      const { a, f } = e; if (!f.shown) continue
      const pose = POSES.indexOf(a.pose(this.tick)), dir = ((Math.round((a.yaw - az) / (Math.PI / 4)) % 8) + 8) % 8, s = this.sprite(e.n, e.look, pose, dir, budget)
      if (s >= 0) e.slot = s; else { this.dirty = true; if (e.slot >= 0 && Math.floor(this.slotKey[e.slot] / 8 / POSES.length) !== e.n) e.slot = -1; else if (e.slot >= 0) this.slotUse[e.slot] = this.frame }
      const o = f.group.position, face = Math.cos(a.yaw - az), spot = a.goal.spot
      // Quem está de frente num assento vem um pouco à frente dele; de costas, o encosto cobre a pessoa.
      const bias = !a.seated ? 0.2 : a.goal.kind === 'desk' ? (face > 0 ? 0.1 : 0.02) : spot!.kind === 'sofa' ? (face > 0 ? 0.62 : 0) : spot!.kind === 'stool' ? 0.3 : face > 0 ? 0.12 : 0.02
      P.set([o.x + a.x, o.y, o.z + a.z, bias], c * 4); T.set([a.state === 'disconnected' ? 1 : 0, f.dim, a.id === this.hovered ? 1 : 0, 0], c * 4); S[c] = e.slot; c++
      if (!a.seated) blob(o.x + a.x, o.y + 0.02, o.z + a.z, 0, 1 - f.dim * 0.6, 0.34)
      if (a.id === this.selected) blob(o.x + a.x, o.y + 0.03, o.z + a.z, 2, 1, 0.5); else if (a.id === this.hovered) blob(o.x + a.x, o.y + 0.03, o.z + a.z, 1, 0.8, 0.46)
      const code = STATE_CODE[a.state]
      if (code && f.dim < 0.5 && k < MAX_CHARS && !(small && code === 1)) { IP.set([o.x + a.x, o.y + (a.seated ? 1.52 : 1.75) + (a.seated && spot?.kind === 'stool' ? 0.2 : 0), o.z + a.z, code === 1 || code === 4 ? clamp(zoom * 0.36, 9, 20) : clamp(zoom * 0.5, 13, 26)], k * 4); IK.set([this.approvals.has(a.id) ? 4 : code - 1, 0], k * 2); k++ }
    }
    if (this.marker) { const f = this.floors[this.marker.floor], t = this.marker.t; if (f) blob(f.group.position.x + this.marker.x, f.group.position.y + 0.03, f.group.position.z + this.marker.z, 2, 1 - t / 1.6, 0.22 + ((t * 1.4) % 1) * 0.3) }
    g.instanceCount = c; b.instanceCount = m; q.instanceCount = k
    for (const [G, names] of [[g, ['iPos', 'iTint', 'iSlot']], [b, ['iPos', 'iRing']], [q, ['iPos', 'iKind']]] as const) for (const n of names) G.attributes[n].needsUpdate = true
  }
  private approvals = new Set<string>()
  setApprovals(ids: Iterable<string>) { this.approvals = new Set(ids); this.dirty = true }

  // Monitores vivos ---------------------------------------------------------------------------
  private screenOwner: (string | null)[] = []
  private buildScreens() {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3])
    const pos: number[] = [], st: number[] = []; this.screenOwner = []
    this.floors.forEach((f, i) => { for (const s of f.plan.screens) { pos.push(s.x, s.y, s.z, s.yaw); const seat = s.seat < 0 ? f.plan.manager : f.plan.seats[s.seat]; this.screenOwner.push(f.sim.actors.find(a => a.home === seat)?.id ?? null); st.push(i, 0, this.screenOwner.length * 1.7) } })
    g.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(pos), 4)); g.setAttribute('iState', new THREE.InstancedBufferAttribute(new Float32Array(st), 3)); g.instanceCount = pos.length / 4
    this.screens = new THREE.Mesh(g, new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, uniforms: { uTime: { value: 0 }, uFloor: { value: Array.from({ length: MAX_FLOORS }, () => new THREE.Vector4()) } },
      vertexShader: /* glsl */ `in vec4 iPos; in vec3 iState; uniform vec4 uFloor[${MAX_FLOORS}]; out vec2 vP; flat out vec2 vS; out float vD; void main() { vP = position.xy + .5; vS = iState.yz; vec4 f = uFloor[int(iState.x + .5)]; vD = f.w; float c = cos(iPos.w), s = sin(iPos.w); vec2 q = position.xy * vec2(.56, .33); vec3 w = vec3(q.x * c + .004 * s, q.y + .01, -q.x * s + .004 * c) + iPos.xyz + f.xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: /* glsl */ `precision highp float; uniform float uTime; in vec2 vP; flat in vec2 vS; in float vD; out vec4 o;
        float h(float n) { return fract(sin(n * 91.7 + vS.y * 13.1) * 43758.5); }
        void main() { float st = vS.x; vec3 c = vec3(.09, .11, .15); vec2 p = floor(vP * vec2(28., 16.)) / vec2(28., 16.);
          if (st > .5 && st < 2.5) { float sp = st < 1.5 ? 2.2 : 0.; float row = floor(p.y * 8. - uTime * sp + 100.), len = .25 + h(row) * .6, ind = floor(h(row + 7.) * 3.) * .08; bool ink = fract(p.y * 8. - uTime * sp) > .45 && p.x > .06 + ind && p.x < ind + len; float k = h(row + 3.); vec3 t = k < .4 ? vec3(.55, .85, .72) : k < .7 ? vec3(.6, .72, .98) : vec3(.95, .72, .5); c = mix(vec3(.10, .15, .22), t, ink ? 1. : 0.); if (st > 1.5) c = mix(c, vec3(.35, .55, .95), .35); if (h(floor(uTime / 9.)) > .6 && st < 1.5) { c = vec3(.88, .91, .95); if (p.y > .85) c = vec3(.45, .6, .9); else if (p.x < .3) c = vec3(.75, .8, .88); else if (fract(p.y * 6.) > .5 && p.x < .4 + h(floor(p.y * 6.)) * .5) c = vec3(.5, .55, .65); } }
          else if (st > 2.5 && st < 3.5) { c = vec3(.45, .10, .10); if (abs(p.x - .5) < .05 && p.y > .4 && p.y < .8) c = vec3(1., .8, .75); if (abs(p.x - .5) < .05 && p.y > .2 && p.y < .3) c = vec3(1., .8, .75); }
          else if (st < .5) { float d = length((vP - .5 - vec2(sin(uTime * .3 + vS.y), cos(uTime * .23 + vS.y)) * .25) * vec2(1.7, 1.)); c = mix(vec3(.30, .38, .55), vec3(.12, .15, .22), smoothstep(.05, .4, d)); }
          else c = vec3(.05); o = vec4(mix(c, c * .4, vD), 1.); }`,
    }))
    this.screens.frustumCulled = false; this.scene.add(this.screens); this.syncScreens()
  }
  private syncScreens() {
    if (!this.screens) return
    const a = this.screens.geometry.attributes.iState as THREE.InstancedBufferAttribute
    this.screenOwner.forEach((id, i) => { const n = id ? this.byAgent.get(id) : undefined; a.setY(i, n === undefined ? 4 : STATE_CODE[this.actors[n].a.state]) }); a.needsUpdate = true
  }

  // Entrada ----------------------------------------------------------------------------------
  private pan(dx: number, dy: number, s: CamState) { const { az, el, zoom } = this.now, a = -dx / zoom, b = dy / zoom; s.x += Math.cos(az) * a - Math.sin(az) * Math.sin(el) * b; s.z += -Math.sin(az) * a - Math.cos(az) * Math.sin(el) * b; s.y += Math.cos(el) * b }
  private pickActor(px: number, py: number): string | null {
    let best: string | null = null, depth = -1e9
    const tall = 1.62 * Math.cos(this.now.el) * this.now.zoom, half = Math.max(7, 0.3 * this.now.zoom)
    for (const { a, f } of this.actors) {
      if (!f.shown || f.dim > 0.4) continue
      const p = this.project(f.group.position.x + a.x, f.group.position.y, f.group.position.z + a.z); if (Math.abs(px - p.x) > half || py > p.y + 5 || py < p.y - Math.max(16, tall)) continue
      const d = (f.group.position.x + a.x) * Math.sin(this.now.az) + (f.group.position.z + a.z) * Math.cos(this.now.az) + f.group.position.y * 0.4; if (d > depth) { depth = d; best = a.id }
    }
    return best
  }
  /** Lança um raio da câmera contra o piso dos andares visíveis, do mais alto para o mais baixo. */
  pickFloor(px: number, py: number): { floor: Floor; x: number; z: number } | null {
    this.updateCamera()
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2((px / this.w) * 2 - 1, 1 - (py / this.h) * 2), this.cam)
    const hit = new THREE.Vector3()
    for (const f of [...this.floors].reverse()) {
      if (!f.shown || (this.mode === 'floor' && f.index !== this.focus)) continue
      if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -f.group.position.y), hit)) continue
      const x = hit.x - f.group.position.x, z = hit.z - f.group.position.z; if (inside(f.plan.model.poly, x, z)) return { floor: f, x, z }
    }
    return null
  }
  private bindInput() {
    const c = this.canvas; let drag: { x: number; y: number; b: number; far: boolean } | null = null
    const on = <K extends keyof HTMLElementEventMap>(k: K, fn: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => { c.addEventListener(k, fn, o); this.cleanups.push(() => c.removeEventListener(k, fn)) }
    const at = (e: MouseEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    on('contextmenu', e => e.preventDefault())
    on('pointerdown', e => { c.focus({ preventScroll: true }); c.setPointerCapture(e.pointerId); drag = { ...at(e), b: e.button === 0 && e.shiftKey ? 1 : e.button, far: false }; if (e.button === 1) e.preventDefault() })
    on('pointermove', e => {
      const p = at(e)
      if (drag) {
        const dx = p.x - drag.x, dy = p.y - drag.y; if (!drag.far && Math.hypot(dx, dy) < 4) return
        drag.far = true; drag.x = p.x; drag.y = p.y; this.setHover(null, 0, 0)
        if (drag.b === 0) { this.follow = null; this.pan(dx, dy, this.want); this.pan(dx, dy, this.now) } else if (drag.b === 1) { this.want.az = this.now.az = this.now.az - dx * 0.008; if (this.mode === 'global') { this.placeGlobal(false); for (const f of this.floors) f.group.position.copy(f.goal) } }
        this.emitCamera(); this.dirty = true; return
      }
      this.setHover(this.pickActor(p.x, p.y), p.x, p.y)
    })
    on('pointerup', e => {
      const d = drag; drag = null; if (!d || d.far) return
      const p = at(e), who = this.pickActor(p.x, p.y)
      if (d.b === 0) { if (who) this.onPick(who); else { const f = this.pickFloor(p.x, p.y); if (f && this.mode !== 'floor') this.onFloor(f.floor.id); else this.onPick(null) } }
      if (d.b === 2 && this.selected) { const f = this.pickFloor(p.x, p.y), q = this.actors[this.byAgent.get(this.selected) ?? -1]; if (f && q && q.f === f.floor) { const g = f.floor.sim.sendTo(this.selected, f.x, f.z); if (g) { this.marker = { floor: f.floor.index, x: g.x, z: g.z, t: 0 }; this.dirty = true } } }
    })
    on('pointercancel', () => { drag = null }); on('pointerleave', () => this.setHover(null, 0, 0))
    on('wheel', e => {
      e.preventDefault(); const p = at(e), k = Math.exp(-e.deltaY * 0.0013), z = clamp(this.want.zoom * k, 6, 220), q = 1 - this.want.zoom / z
      // Aproxima em direção ao cursor.
      if (!this.follow) { const cx = this.w / 2 + (this.insets.left - this.insets.right) / 2, cy = this.h / 2 + (this.insets.top - this.insets.bottom) / 2, { zoom } = this.now; this.now.zoom = this.want.zoom; this.pan((cx - p.x) * q, (cy - p.y) * q, this.want); this.now.zoom = zoom }
      this.want.zoom = z; this.emitCamera(); this.dirty = true
    }, { passive: false })
  }
  private setHover(id: string | null, x: number, y: number) { if (id !== this.hovered) { this.hovered = id; this.canvas.style.cursor = id ? 'pointer' : ''; this.dirty = true } else if (!id) return; this.onHover(id ? { agentId: id, x, y } : null) }

  // Qualidade --------------------------------------------------------------------------------
  private applyTier(t: Tier) { this.tier = t; this.mats.lines.visible = TIERS[t].lines; this.stat.slow = this.stat.good = 0; this.resize() }
  private resize() { const e = this.canvas.parentElement ?? this.canvas; this.w = Math.max(1, e.clientWidth); this.h = Math.max(1, e.clientHeight); this.gl.setPixelRatio(Math.min(TIERS[this.tier].dpr, Math.max(1, window.devicePixelRatio))); this.gl.setSize(this.w, this.h, false); this.layout(false, true); this.dirty = true }
  private measure(t: number) {
    const s = this.stat, sec = (t - s.since) / 1000, fps = Math.round(s.raf / sec), ms = s.ms / Math.max(1, s.rendered)
    const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory
    this.onDiagnostics({ fps: Math.min(fps, TIERS[this.tier].fps), frameMs: +ms.toFixed(2), drawCalls: this.gl.info.render.calls, triangles: this.gl.info.render.triangles, geometries: this.gl.info.memory.geometries, textures: this.gl.info.memory.textures, sprites: this.slots.size, tier: this.tier, heapMb: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null })
    if (this.quality === 'auto') {
      // Três segundos ruins descem um nível; meio minuto folgado sobe de novo.
      if (fps < 42 || ms > 14) { s.slow++; s.good = 0 } else { s.slow = Math.max(0, s.slow - 1); s.good++ }
      const order: Tier[] = ['baixa', 'media', 'alta'], i = order.indexOf(this.tier)
      if (s.slow >= 3 && i > 0) this.applyTier(order[i - 1]); else if (s.good >= 30 && i < 2 && ms < 7) this.applyTier(order[i + 1])
    }
    Object.assign(s, { since: t, raf: 0, ms: 0, rendered: 0 })
  }
  dispose() {
    this.disposed = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.cleanups.forEach(f => f()); this.clear()
    for (const m of [this.chars, this.blobs, this.icons]) { m.geometry.dispose(); (m.material as THREE.Material).dispose() }
    for (const m of Object.values(this.mats)) m.dispose(); this.mats.solid.uniforms.uTex.value.dispose(); this.atlas.dispose(); this.cell.dispose(); this.gl.dispose()
  }
}

function toGeometry(m: Mesher): THREE.BufferGeometry[] {
  return [m.solid, m.lines, m.clear].map((b, i) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(b.col), 4, true)); g.setAttribute('uvl', new THREE.BufferAttribute(new Float32Array(b.uvl), 3))
    if (i !== 1) g.setIndex(b.pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1))
    g.computeBoundingSphere(); return g
  })
}
/** Cinco símbolos em pixel art: trabalhando, aguardando, erro, desconectado, aprovação. */
function iconTexture() {
  const N = 16, art = [
    ['................', '................', '................', '................', '.....######.....', '....########....', '...##########...', '...#..#..#..#...', '...#..#..#..#...', '...##########...', '....########....', '.....######.....'],
    ['................', '..############..', '.##############.', '.####......####.', '.#####....#####.', '.######..######.', '.######..######.', '.#####....#####.', '.####......####.', '.##############.', '..############..', '......####......', '.......##.......'],
    ['................', '..############..', '.##############.', '.######..######.', '.######..######.', '.######..######.', '.######..######.', '.##############.', '.######..######.', '.##############.', '..############..', '......####......', '.......##.......'],
    ['................', '................', '................', '.....######.....', '....########....', '...##......##...', '...######.###...', '...####.#####...', '...##......##...', '....########....', '.....######.....'],
    ['................', '..############..', '.##############.', '.####......####.', '.####.####.####.', '.#########.####.', '.######...#####.', '.######..######.', '.##############.', '.######..######.', '..############..', '......####......', '.......##.......'],
  ], col = [[79, 184, 120], [92, 150, 240], [226, 86, 74], [128, 134, 146], [240, 190, 70]]
  const d = new Uint8Array(N * N * 5 * 4)
  art.forEach((rows, k) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const c = rows[y]?.[x] === '#', l = rows[y]?.indexOf('#') ?? -1, r = rows[y]?.lastIndexOf('#') ?? -1, o = ((N - 1 - y) * N * 5 + k * N + x) * 4, near = [[0, 1], [1, 0], [0, -1], [-1, 0]].some(([a, b]) => rows[y + b]?.[x + a] === '#'); if (c) d.set([...col[k], 255], o); else if (l >= 0 && x > l && x < r) d.set([255, 252, 245, 255], o); else if (near) d.set([26, 22, 28, 255], o) } })
  const t = new THREE.DataTexture(d, N * 5, N); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t
}
const premultiply = (d: Uint8Array) => { for (let i = 0; i < d.length; i += 4) if (!d[i + 3]) d[i] = d[i + 1] = d[i + 2] = 0 }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const nearestTurn = (az: number) => AZ + Math.round((az - AZ) / (Math.PI / 2)) * (Math.PI / 2)
const wrapNear = (az: number, ref: number) => ref + ((((az - ref + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI
