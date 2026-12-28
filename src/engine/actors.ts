import { rng } from '../../shared/appearance'
import type { OperationalState, VisualState } from '../../shared/types'
import type { Pose } from './forge'
import { inside, seatApproach, type FloorPlan, type Seat, type Spot, type Vec } from './plan'

/**
 * Vida visual de um andar. Recebe o estado operacional real e só o ilustra:
 * nada aqui volta para as tarefas do agente (seções 11 e 29.3).
 */
export interface ActorInput { id: string; seed: number; seat: number; state: OperationalState }
type Phase = 'stay' | 'walk' | 'settle' | 'rise'
interface Goal { kind: 'desk' | 'spot' | 'wander' | 'manual'; spot?: Spot; at: Vec; approach: Vec; yaw: number; until: number }

const SPEED = 1.25, RADIUS = 0.36
export class Actor {
  x = 0; z = 0; yaw = 0
  phase: Phase = 'stay'
  goal!: Goal
  path: Vec[] = []; step = 0
  t = 0; blocked = 0; ghost = 0
  /** Fase própria para ninguém se mexer em sincronia. */
  beat: number
  rnd: () => number
  from: Vec = { x: 0, z: 0 }
  constructor(readonly id: string, public state: OperationalState, readonly home: Seat, readonly homeApproach: Vec, seed: number, readonly index: number) { this.rnd = rng(seed ^ 0x5f3759df); this.beat = this.rnd() * 10 }
  get seated() { return this.phase === 'stay' && (this.goal.kind === 'desk' || !!this.goal.spot?.seated) }
  get visual(): VisualState {
    if (this.phase !== 'stay') return 'WALKING'
    if (this.goal.kind === 'desk') return this.state === 'working' ? 'WORKING' : this.state === 'waiting' ? 'WAITING' : this.state === 'error' ? 'ERROR' : this.state === 'disconnected' ? 'DISCONNECTED' : 'IDLE'
    const s = this.goal.spot
    if (!s) return 'IDLE'
    return s.kind === 'sofa' ? (s.tv ? 'WATCHING_TV' : 'RESTING') : s.kind === 'pool' ? 'PLAYING_POOL' : s.kind === 'talk' || s.kind === 'meet' ? 'TALKING' : 'COFFEE_BREAK'
  }
  pose(now: number): Pose {
    const t = now + this.beat
    if (this.phase !== 'stay') return (['walk0', 'walk1', 'walk2', 'walk3'] as const)[Math.floor(t * 7) % 4]
    switch (this.visual) {
      // Digita em rajadas, com pausas para ler a tela e mexer no mouse.
      case 'WORKING': { const c = t % 9; return c < 5.5 ? (Math.floor(t * 6) % 2 ? 'type0' : 'type1') : c < 7.2 ? 'type2' : c < 8.2 ? 'type0' : 'think' }
      case 'WAITING': return t % 7 < 5 ? 'think' : 'type2'
      case 'ERROR': return 'error'
      case 'DISCONNECTED': return 'sleep'
      case 'RESTING': case 'WATCHING_TV': return 'sofa'
      case 'PLAYING_POOL': { const c = t % 8; return c < 3 ? (Math.floor(t * 2) % 2 ? 'pool0' : 'pool1') : 'stand' }
      case 'TALKING': return this.goal.spot!.kind === 'meet' ? (t % 6 < 3 ? 'type2' : 'think') : t % 5 < 1 ? 'stand' : Math.floor(t * 1.4) % 2 ? 'talk0' : 'talk1'
      case 'COFFEE_BREAK': return this.goal.spot!.seated ? 'stool' : t % 5 < 1.2 ? 'coffee1' : 'coffee0'
      default: return this.goal.kind === 'desk' ? 'think' : 'stand'
    }
  }
}

export class FloorSim {
  readonly actors: Actor[] = []
  private byId = new Map<string, Actor>()
  private taken = new Map<number, Actor>()
  now = 0
  constructor(readonly plan: FloorPlan, inputs: ActorInput[]) {
    inputs.forEach((p, i) => {
      const seat = p.seat < 0 ? plan.manager : plan.seats[p.seat], a = new Actor(p.id, p.state, seat, seatApproach(plan, seat), p.seed, i)
      this.actors.push(a); this.byId.set(p.id, a)
      // Já começa no lugar certo: ninguém "chega" ao abrir o aplicativo.
      a.goal = this.choose(a, true); Object.assign(a, { x: a.goal.at.x, z: a.goal.at.z, yaw: a.goal.yaw })
      a.goal.until *= a.rnd()
    })
  }
  get(id: string) { return this.byId.get(id) }
  setState(id: string, state: OperationalState) {
    const a = this.byId.get(id); if (!a || a.state === state) return
    const wasIdle = a.state === 'idle'; a.state = state
    if (state !== 'idle') { if (a.goal.kind !== 'desk') this.go(a, this.desk(a)) } else if (!wasIdle) a.goal.until = this.now + 2 + a.rnd() * 6
  }
  /** Destino escolhido pela pessoa com o botão direito. Puramente visual; depois a rotina volta. */
  sendTo(id: string, x: number, z: number): Vec | null {
    const a = this.byId.get(id); if (!a) return null
    // Clicar num sofá, banco ou taco leva direto àquele lugar, se estiver livre.
    const spot = this.plan.spots.filter(s => !this.busy(s, a)).map(s => ({ s, d: Math.hypot(s.x - x, s.z - z) })).filter(q => q.d < 0.55).sort((p, q) => p.d - q.d)[0]?.s
    if (spot) { this.go(a, { kind: 'spot', spot, at: spot, approach: spot.approach, yaw: spot.yaw, until: 25 }); return spot }
    if (!inside(this.plan.model.poly, x, z)) return null
    const at = this.openPoint(x, z, a); if (!at) return null
    this.go(a, { kind: 'manual', at, approach: at, yaw: a.yaw, until: 20 }); return at
  }
  private openPoint(x: number, z: number, me: Actor): Vec | null {
    for (let ring = 0; ring < 8; ring++) for (let k = 0; k < Math.max(1, ring * 6); k++) { const t = (k / Math.max(1, ring * 6)) * 6.283, p = this.plan.nav.nearest(x + Math.cos(t) * ring * 0.45, z + Math.sin(t) * ring * 0.45, ring ? 0.3 : 1.6); if (p && !this.actors.some(o => o !== me && Math.hypot(o.goal.at.x - p.x, o.goal.at.z - p.z) < RADIUS * 1.6)) return p }
    return null
  }
  private busy(s: Spot, me?: Actor) { const o = this.taken.get(s.id); return !!o && o !== me }
  private desk(a: Actor): Goal { return { kind: 'desk', at: a.home, approach: a.homeApproach, yaw: a.home.yaw, until: 12 + a.rnd() * 20 } }
  private choose(a: Actor, first = false): Goal {
    if (a.state !== 'idle') return this.desk(a)
    const r = a.rnd()
    if (r < 0.14) return this.desk(a)
    if (r < 0.26 && !first) { const w = this.wander(a); if (w) return w }
    const kinds = (['sofa', 'coffee', 'pool', 'talk', 'stool', 'meet', 'sofa', 'talk', 'pool'] as const), want = kinds[Math.floor(a.rnd() * kinds.length)]
    const free = this.plan.spots.filter(s => !this.busy(s, a) && !this.crowded(s, a)), same = free.filter(s => s.kind === want)
    // Conversa e sinuca preferem quem já está lá.
    const social = same.filter(s => [...this.taken.entries()].some(([id, o]) => o !== a && this.plan.spots[id].group === s.group))
    const pool = social.length && a.rnd() < 0.75 ? social : same.length ? same : free
    if (!pool.length) return this.desk(a)
    const s = pool[Math.floor(a.rnd() * pool.length)]
    if (first) this.taken.set(s.id, a)
    return { kind: 'spot', spot: s, at: s, approach: s.approach, yaw: s.yaw, until: s.kind === 'coffee' ? 7 + a.rnd() * 8 : 14 + a.rnd() * 26 }
  }
  private crowded(s: Spot, me: Actor) { return !s.seated && this.actors.some(o => o !== me && o.goal && !o.goal.spot?.seated && o.goal.kind !== 'desk' && Math.hypot(o.goal.at.x - s.x, o.goal.at.z - s.z) < RADIUS * 1.5) }
  private wander(a: Actor): Goal | null {
    const { nav } = this.plan
    for (let k = 0; k < 12; k++) { const p = nav.center(Math.floor(a.rnd() * nav.free.length)); if (!nav.isFree(p.x, p.z) || this.actors.some(o => o !== a && o.goal && Math.hypot(o.goal.at.x - p.x, o.goal.at.z - p.z) < 0.9)) continue; return { kind: 'wander', at: p, approach: p, yaw: a.rnd() * 6.283, until: 3 + a.rnd() * 5 } }
    return null
  }
  private go(a: Actor, g: Goal) {
    const from = a.goal
    for (const [k, o] of this.taken) if (o === a) this.taken.delete(k)
    if (g.spot) this.taken.set(g.spot.id, a)
    const path = this.plan.nav.path(a.phase === 'stay' ? from.approach : a, g.approach)
    if (!path) { a.goal = this.desk(a); a.goal.until += this.now; return }
    const wasStay = a.phase === 'stay' || a.phase === 'settle'
    a.goal = g; a.path = path; a.step = 0; a.blocked = 0; a.t = 0
    // Sair de um assento é um trecho curto até o ponto de aproximação.
    if (wasStay && Math.hypot(a.x - path[0].x, a.z - path[0].z) > 0.05) { a.phase = 'rise'; a.from = { x: a.x, z: a.z } } else a.phase = 'walk'
  }

  /** Avança a simulação; devolve true se algo se moveu. */
  step(dt: number): boolean {
    this.now += dt
    let moved = false
    for (const a of this.actors) {
      if (a.phase === 'stay') {
        if (this.now < a.goal.until) continue
        if (a.state !== 'idle') { if (a.goal.kind !== 'desk') this.go(a, this.desk(a)); else a.goal.until = this.now + 30; continue }
        const g = this.choose(a); if (g.kind === 'desk' && a.goal.kind === 'desk') a.goal.until = this.now + g.until; else this.go(a, g)
        continue
      }
      moved = true
      if (a.phase === 'walk') { this.walk(a, dt); continue }
      a.t += dt / 0.45
      const to = a.phase === 'rise' ? a.path[0] : a.goal.at, t = Math.min(1, a.t), e = t * t * (3 - 2 * t)
      a.x = a.from.x + (to.x - a.from.x) * e; a.z = a.from.z + (to.z - a.from.z) * e
      if (a.phase === 'settle') a.yaw = turn(a.yaw, a.goal.yaw, dt * 9); else if (Math.hypot(to.x - a.from.x, to.z - a.from.z) > 0.1) a.yaw = turn(a.yaw, Math.atan2(to.x - a.from.x, to.z - a.from.z), dt * 9)
      if (t < 1) continue
      if (a.phase === 'rise') a.phase = 'walk'
      else { a.phase = 'stay'; a.yaw = a.goal.yaw; a.goal.until += this.now }
    }
    return moved
  }
  private walk(a: Actor, dt: number) {
    let left = SPEED * dt
    a.ghost = Math.max(0, a.ghost - dt)
    while (left > 0) {
      const p = a.path[a.step]
      if (!p) { a.phase = 'settle'; a.t = 0; a.from = { x: a.x, z: a.z }; return }
      const dx = p.x - a.x, dz = p.z - a.z, d = Math.hypot(dx, dz)
      if (d < 0.02) { a.step++; continue }
      const s = Math.min(left, d), nx = a.x + (dx / d) * s, nz = a.z + (dz / d) * s
      const o = a.ghost > 0 ? null : this.obstacle(a, dx / d, dz / d)
      if (o) {
        a.blocked += dt
        // Quem tem prioridade contorna logo; o outro cede a passagem primeiro.
        const patience = o.phase === 'stay' || o.index > a.index ? 0.25 : 0.9
        if (a.blocked > patience) {
          const others = this.actors.filter(q => q !== a && !q.seated && Math.hypot(q.x - a.x, q.z - a.z) < 3), path = this.plan.nav.path(a, a.goal.approach, others)
          if (path && a.blocked < 3) { a.path = path; a.step = 0; if (a.blocked > 1.6) a.ghost = 0.5 }
          else if (a.blocked >= 3) { a.ghost = 0.9; a.blocked = 0 } // corredor estreito: espreme e passa
        }
        a.yaw = turn(a.yaw, Math.atan2(dx, dz), dt * 6)
        return
      }
      a.blocked = Math.max(0, a.blocked - dt * 0.5)
      a.x = nx; a.z = nz; left -= s; a.yaw = turn(a.yaw, Math.atan2(dx, dz), dt * 10)
    }
  }
  private obstacle(a: Actor, dx: number, dz: number): Actor | null {
    for (const o of this.actors) {
      if (o === a || o.seated) continue
      const x = o.x - a.x, z = o.z - a.z, d = Math.hypot(x, z)
      if (d < RADIUS * 1.35 && x * dx + z * dz > d * 0.35) return o
    }
    return null
  }
}
export function turn(from: number, to: number, max: number) { const d = ((((to - from + Math.PI) % 6.28318) + 6.28318) % 6.28318) - Math.PI; return from + Math.sign(d) * Math.min(Math.abs(d), max) }
