import type { OfficeModelId } from '../../shared/types'
import { MODELS, type Item, type ItemKind, type OfficeModel } from './layouts'

/** Ocupação no piso [largura, profundidade]. Itens de parede e tapetes não ocupam. */
export const FOOT: Partial<Record<ItemKind, [number, number]>> = {
  tv: [2.2, 0.5], sofa: [2.1, 0.95], armchair: [1, 0.95], coffee: [1.15, 0.6], pool: [2.5, 1.4], meet: [2.4, 1], counter: [2.4, 0.62], island: [1.8, 0.7], dining: [1.6, 0.9], shelf: [1.6, 0.4], side: [1.5, 0.46],
  cooler: [0.4, 0.42], fridge: [0.75, 0.72], plant: [0.5, 0.5], palm: [0.55, 0.55], mdesk: [1.8, 0.85], flip: [0.7, 0.45], speaker: [0.35, 0.35], pouf: [0.6, 0.6], planter: [4, 0.5], visitor: [0.5, 0.5],
}
export interface Rect { x0: number; z0: number; x1: number; z1: number }
export interface Vec { x: number; z: number }
/** yaw em radianos: 0 olha para +z, π/2 para +x. */
export interface Seat extends Vec { yaw: number; h: number }
export type SpotKind = 'sofa' | 'pool' | 'coffee' | 'stool' | 'meet' | 'talk'
export interface Spot extends Vec { id: number; kind: SpotKind; yaw: number; approach: Vec; group: number; seated: number; tv: boolean }
export interface FloorPlan { model: OfficeModel; seats: Seat[]; manager: Seat; screens: { x: number; y: number; z: number; yaw: number; seat: number }[]; spots: Spot[]; solids: Rect[]; nav: Nav; pods: { x: number; z: number; seats: number }[]; door: Vec }

const HALF_PI = Math.PI / 2
export const local = (it: { x: number; z: number; r: number }, lx: number, lz: number): Vec => {
  const c = [1, 0, -1, 0][it.r], s = [0, 1, 0, -1][it.r]
  return { x: it.x + lx * c + lz * s, z: it.z - lx * s + lz * c }
}
export const footprint = (it: Item): Rect | null => {
  const f = FOOT[it.k]; if (!f) return null
  const w = it.w ?? f[0], d = it.k === 'counter' || it.k === 'island' || it.k === 'planter' ? f[1] : it.d ?? f[1]
  const [hx, hz] = it.r % 2 ? [d / 2, w / 2] : [w / 2, d / 2]
  return { x0: it.x - hx, z0: it.z - hz, x1: it.x + hx, z1: it.z + hz }
}
export function inside(poly: [number, number][], x: number, z: number) {
  let c = false
  for (let a = 0, b = poly.length - 1; a < poly.length; b = a++) { const [xa, za] = poly[a], [xb, zb] = poly[b]; if (za > z !== zb > z && x < ((xb - xa) * (z - za)) / (zb - za) + xa) c = !c }
  return c
}

export const CELL = 0.25
/** Raio do corpo usado para folga contra paredes e móveis. */
export const BODY = 0.22
export class Nav {
  readonly w: number; readonly h: number
  readonly free: Uint8Array
  private g: Float32Array; private from: Int32Array; private mark: Uint32Array; private run = 0
  constructor(poly: [number, number][], solids: Rect[]) {
    this.w = Math.ceil(Math.max(...poly.map(p => p[0])) / CELL); this.h = Math.ceil(Math.max(...poly.map(p => p[1])) / CELL)
    const n = this.w * this.h
    this.free = new Uint8Array(n); this.g = new Float32Array(n); this.from = new Int32Array(n); this.mark = new Uint32Array(n)
    for (let k = 0; k < n; k++) {
      const { x, z } = this.center(k)
      const roomy = [[-BODY, 0], [BODY, 0], [0, -BODY], [0, BODY]].every(([a, b]) => inside(poly, x + a, z + b))
      if (roomy && !solids.some(r => x > r.x0 - BODY && x < r.x1 + BODY && z > r.z0 - BODY && z < r.z1 + BODY)) this.free[k] = 1
    }
    this.keepLargest()
  }
  center(k: number): Vec { return { x: ((k % this.w) + 0.5) * CELL, z: (Math.floor(k / this.w) + 0.5) * CELL } }
  cell(x: number, z: number) { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i }
  isFree(x: number, z: number) { const k = this.cell(x, z); return k >= 0 && this.free[k] === 1 }
  /** Bolsões isolados viram obstáculo: assim todo destino livre é alcançável. */
  private keepLargest() {
    const seen = new Int32Array(this.free.length); let id = 0, best = 0, bestId = 0
    for (let s = 0; s < this.free.length; s++) {
      if (!this.free[s] || seen[s]) continue
      const stack = [s]; let count = 0; seen[s] = ++id
      while (stack.length) { const k = stack.pop()!; count++; for (const m of [k - 1, k + 1, k - this.w, k + this.w]) if (m >= 0 && m < this.free.length && Math.abs((m % this.w) - (k % this.w)) <= 1 && this.free[m] && !seen[m]) { seen[m] = id; stack.push(m) } }
      if (count > best) { best = count; bestId = id }
    }
    for (let k = 0; k < this.free.length; k++) if (seen[k] !== bestId) this.free[k] = 0
  }
  nearest(x: number, z: number, max = 2): Vec | null {
    let best: Vec | null = null, bd = max * max
    const r = Math.ceil(max / CELL), ci = Math.floor(x / CELL), cj = Math.floor(z / CELL)
    for (let j = Math.max(0, cj - r); j <= Math.min(this.h - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(this.w - 1, ci + r); i++) {
      const k = j * this.w + i; if (!this.free[k]) continue
      const c = this.center(k), d = (c.x - x) ** 2 + (c.z - z) ** 2
      if (d < bd) { bd = d; best = c }
    }
    return best
  }
  /** Linha reta livre, amostrada a meia célula. */
  clear(a: Vec, b: Vec) {
    const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d / (CELL / 2))
    for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; if (!this.isFree(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false }
    return true
  }
  /** A* em 8 direções, sem cortar quinas, com atalhos em linha reta no final. `blocked` desvia de gente parada. */
  path(from: Vec, to: Vec, blocked?: Vec[]): Vec[] | null {
    const a = this.nearest(from.x, from.z), b = this.nearest(to.x, to.z)
    if (!a || !b) return null
    const s = this.cell(a.x, a.z), t = this.cell(b.x, b.z), { w, g, mark, free } = this, run = ++this.run
    const avoid = new Set<number>()
    for (const p of blocked ?? []) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) avoid.add(this.cell(p.x + di * CELL, p.z + dj * CELL))
    avoid.delete(s); avoid.delete(t)
    const tx = t % w, tz = Math.floor(t / w), est = (k: number) => { const dx = Math.abs((k % w) - tx), dz = Math.abs(Math.floor(k / w) - tz); return Math.max(dx, dz) + 0.414 * Math.min(dx, dz) }
    const heap: [number, number][] = [[est(s), s]], closed = new Set<number>()
    const push = (e: [number, number]) => { heap.push(e); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p } }
    const pop = () => { const top = heap[0], last = heap.pop()!; if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m } } return top }
    g[s] = 0; mark[s] = run; this.from[s] = -1
    while (heap.length) {
      const [, k] = pop(); if (closed.has(k)) continue
      if (k === t) break
      closed.add(k)
      const x = k % w
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue
        const nx = x + di, m = k + dj * w + di
        if (nx < 0 || nx >= w || m < 0 || m >= free.length || !free[m] || avoid.has(m)) continue
        if (di && dj && (!free[k + di] || !free[k + dj * w])) continue
        const c = g[k] + (di && dj ? 1.414 : 1)
        if (mark[m] !== run || c < g[m]) { mark[m] = run; g[m] = c; this.from[m] = k; push([c + est(m), m]) }
      }
    }
    if (mark[t] !== run) return null
    const cells: Vec[] = []
    for (let k = t; k !== -1; k = this.from[k]) cells.push(this.center(k))
    cells.reverse()
    const out = [cells[0]]
    for (let i = 0; i < cells.length - 1;) { let j = cells.length - 1; while (j > i + 1 && (!this.clear(cells[i], cells[j]) || (blocked?.length && j > i + 6))) j--; out.push(cells[j]); i = j }
    return out
  }
}

const SEAT_X = 1.02
/** Planta de um andar. `seats` é o número real de agentes: nenhuma mesa sobra sem dono (seção 6.3). */
export function buildPlan(id: OfficeModelId, seats: number): FloorPlan {
  const model = MODELS[id], solids: Rect[] = []
  for (const p of model.parts) {
    const t = 0.06, ax = p.x0 === p.x1
    if (p.door === undefined) { solids.push({ x0: p.x0 - t, z0: p.z0 - t, x1: p.x1 + t, z1: p.z1 + t }); continue }
    const a = p.door - DOOR / 2, b = p.door + DOOR / 2
    solids.push(ax ? { x0: p.x0 - t, x1: p.x0 + t, z0: p.z0 - t, z1: a } : { z0: p.z0 - t, z1: p.z0 + t, x0: p.x0 - t, x1: a }, ax ? { x0: p.x0 - t, x1: p.x0 + t, z0: b, z1: p.z1 + t } : { z0: p.z0 - t, z1: p.z0 + t, x0: b, x1: p.x1 + t })
  }
  for (const it of model.items) { const f = footprint(it); if (f) solids.push(f) }

  const list: Seat[] = [], pods: FloorPlan['pods'] = [], screens: FloorPlan['screens'] = []
  for (const [x, z] of model.pods) {
    const n = Math.min(2, seats - list.length); if (n <= 0) break
    pods.push({ x, z, seats: n })
    solids.push({ x0: x - 0.75, x1: n === 2 ? x + 0.75 : x, z0: z - 0.75, z1: z + 0.75 })
    for (let k = 0; k < n; k++) {
      const s = k ? 1 : -1
      screens.push({ x: x + s * 0.24, y: 1.03, z, yaw: s * HALF_PI, seat: list.length })
      list.push({ x: x + s * SEAT_X, z, yaw: -s * HALF_PI, h: 0.46 })
      solids.push({ x0: x + s * SEAT_X - 0.24, x1: x + s * SEAT_X + 0.24, z0: z - 0.24, z1: z + 0.24 })
    }
  }
  const md = model.items.find(i => i.k === 'mdesk')!, mp = local(md, 0, -0.78), ms = local(md, 0.1, -0.02)
  const manager: Seat = { ...mp, yaw: md.r * HALF_PI, h: 0.48 }
  solids.push({ x0: mp.x - 0.26, x1: mp.x + 0.26, z0: mp.z - 0.26, z1: mp.z + 0.26 })
  screens.push({ x: ms.x, y: 1.05, z: ms.z, yaw: manager.yaw + Math.PI, seat: -1 })

  // Cadeiras e bancos em volta das mesas, também sólidos.
  const spots: Spot[] = [], raw: Omit<Spot, 'id' | 'approach'>[] = []
  const tvs = model.items.filter(i => i.k === 'tv')
  model.items.forEach((it, group) => {
    const yaw = it.r * HALF_PI, w = it.w ?? FOOT[it.k]?.[0] ?? 1, d = it.d ?? FOOT[it.k]?.[1] ?? 1
    const add = (kind: SpotKind, lx: number, lz: number, y: number, seated = 0, tv = false) => raw.push({ kind, ...local(it, lx, lz), yaw: yaw + y, group, seated, tv })
    const sees = tvs.some(t => Math.hypot(t.x - it.x, t.z - it.z) < 3.6)
    if (it.k === 'sofa') for (const o of [-0.55, 0.55]) add('sofa', o, 0.1, 0, 0.42, sees)
    if (it.k === 'armchair') add('sofa', 0, 0.1, 0, 0.42, sees)
    if (it.k === 'pool') { add('pool', 0.45, 1.02, Math.PI); add('pool', -0.45, -1.02, 0); add('pool', 1.6, 0, -HALF_PI); add('pool', -1.6, 0, HALF_PI) }
    if (it.k === 'counter') { add('coffee', -w / 4, 0.72, Math.PI); if (w > 2.4) add('coffee', w / 4, 0.72, Math.PI) }
    if (it.k === 'cooler') add('coffee', 0, 0.68, Math.PI)
    if (it.k === 'island') for (let k = 0; k < (it.n ?? 2); k++) add('stool', ((k + 0.5) / (it.n ?? 2) - 0.5) * w, 0.66, Math.PI, 0.62)
    if (it.k === 'dining') for (const s of [1, -1]) for (let k = 0; k < (it.n ?? 2); k++) add('stool', ((k + 0.5) / (it.n ?? 2) - 0.5) * w, s * (d / 2 + 0.32), s > 0 ? Math.PI : 0, 0.46)
    if (it.k === 'meet') for (const s of [1, -1]) for (let k = 0; k < (it.n ?? 2); k++) add('meet', ((k + 0.5) / (it.n ?? 2) - 0.5) * w, s * (d / 2 + 0.34), s > 0 ? Math.PI : 0, 0.46)
  })
  for (const s of raw) if (s.kind === 'stool' || s.kind === 'meet') solids.push({ x0: s.x - 0.2, x1: s.x + 0.2, z0: s.z - 0.2, z1: s.z + 0.2 })

  const nav = new Nav(model.poly, solids)
  for (const s of raw) {
    const front = { x: s.x + Math.sin(s.yaw) * 0.7, z: s.z + Math.cos(s.yaw) * 0.7 }
    const approach = s.seated ? nav.nearest(s.kind === 'sofa' ? front.x : s.x, s.kind === 'sofa' ? front.z : s.z, 1.3) : nav.nearest(s.x, s.z, 0.45)
    if (approach) spots.push({ ...s, ...(s.seated ? {} : approach), approach, id: spots.length })
  }
  // Pontos de conversa: áreas abertas, longe de tudo e umas das outras.
  const open: Vec[] = []
  for (let tries = 0; tries < 4; tries++) {
    let best: Vec | null = null, score = 0.9
    for (let k = 0; k < nav.free.length; k += 3) {
      if (!nav.free[k]) continue
      const c = nav.center(k)
      let q = Infinity
      for (const r of solids) q = Math.min(q, Math.hypot(Math.max(r.x0 - c.x, 0, c.x - r.x1), Math.max(r.z0 - c.z, 0, c.z - r.z1)))
      for (const o of open) q = Math.min(q, Math.hypot(o.x - c.x, o.z - c.z) / 3)
      if (q > score && inside(model.poly, c.x + 0.8, c.z) && inside(model.poly, c.x, c.z + 0.8)) { score = q; best = c }
    }
    if (!best) break
    open.push(best)
  }
  open.forEach((o, k) => { for (const s of [-1, 1]) spots.push({ id: spots.length, kind: 'talk', x: o.x + s * 0.42, z: o.z, yaw: -s * HALF_PI, approach: { x: o.x + s * 0.42, z: o.z }, group: 1000 + k, seated: 0, tv: false }) })

  return { model, seats: list, manager, screens, spots, solids, nav, pods, door: open[0] ?? nav.nearest(md.x, md.z, 20)! }
}
export const DOOR = 1.1
/** Célula livre mais próxima da cadeira, de onde o personagem chega e se senta. */
export const seatApproach = (plan: FloorPlan, s: Seat): Vec => plan.nav.nearest(s.x - Math.sin(s.yaw) * 0.3, s.z - Math.cos(s.yaw) * 0.3, 1.3)!
