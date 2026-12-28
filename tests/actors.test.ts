import { describe, expect, it } from 'vitest'
import { appearanceDistance, appearanceFromSeed, assignSeeds, MIN_DISTANCE } from '../shared/appearance'
import type { OfficeModelId } from '../shared/types'
import { FloorSim, type ActorInput } from '../src/engine/actors'
import { FH, forge, FW, POSES } from '../src/engine/forge'
import { MODELS } from '../src/engine/layouts'
import { buildPlan, inside } from '../src/engine/plan'

const crew = (state: ActorInput['state']): ActorInput[] => Array.from({ length: 11 }, (_, i) => ({ id: `a${i}`, seed: i * 7717 + 3, seat: i - 1, state }))
const run = (s: FloorSim, sec: number, each?: () => void) => { for (let t = 0; t < sec; t += 1 / 30) { s.step(1 / 30); each?.() } }

describe('rotina visual', () => {
  it.each(Object.keys(MODELS) as OfficeModelId[])('%s: 4 minutos de lazer sem atravessar móveis, e ninguém trava no caminho', id => {
    const plan = buildPlan(id, 10), s = new FloorSim(plan, crew('idle')), seen = new Set<string>()
    let walking = 0, through = 0, stuck = 0
    const last = new Map<string, string>()
    run(s, 240, () => {
      for (const a of s.actors) {
        seen.add(a.visual); if (a.phase !== 'walk') continue
        walking++; if (!plan.nav.isFree(a.x, a.z)) through++
const at = `${a.x},${a.z}`; if (last.get(a.id) === at) stuck++; last.set(a.id, at)
      }
      const spots = s.actors.filter(a => a.phase === 'stay' && a.goal.spot).map(a => a.goal.spot!.id)
      expect(new Set(spots).size).toBe(spots.length)
    })
    expect(walking).toBeGreaterThan(500)
    expect(through / walking).toBeLessThan(0.002)
    expect(stuck / walking, 'parado no meio do caminho').toBeLessThan(0.002)
    for (const v of ['WALKING', 'TALKING', 'PLAYING_POOL', 'COFFEE_BREAK']) expect(seen).toContain(v)
    expect(seen.has('WATCHING_TV') || seen.has('RESTING')).toBe(true)
  })
  it('quem recebe tarefa volta à própria mesa; estados diferentes têm posturas diferentes', () => {
    const plan = buildPlan('rural-01', 10), s = new FloorSim(plan, crew('idle'))
    run(s, 20); for (const a of s.actors) s.setState(a.id, 'working'); run(s, 60)
    for (const a of s.actors) { expect(a.visual).toBe('WORKING'); expect([a.x, a.z]).toEqual([a.home.x, a.home.z]) }
    const poses = (['working', 'waiting', 'error', 'disconnected'] as const).map(st => { s.setState('a3', st); return [s.get('a3')!.visual, s.get('a3')!.pose(0)].join() })
    expect(new Set(poses).size).toBe(4)
  })
  it('dois personagens frente a frente se atravessam', () => {
    const plan = buildPlan('startup-01', 10), s = new FloorSim(plan, crew('working')), [a, b] = [s.get('a1')!, s.get('a2')!]
    const p = s.sendTo('a1', 5, 12)!, q = s.sendTo('a2', 2.2, 6.2)!; run(s, 16); s.sendTo('a1', q.x, q.z); s.sendTo('a2', p.x, p.z); run(s, 12)
    expect(a.phase).toBe('stay'); expect(b.phase).toBe('stay'); expect(Math.hypot(b.x - p.x, b.z - p.z)).toBeLessThan(1)
  })
  it('destino manual é só visual e a rotina é retomada', () => {
    const plan = buildPlan('startup-01', 10), s = new FloorSim(plan, crew('working')), a = s.get('a4')!
    const p = s.sendTo('a4', 5, 12)!; expect(p).toBeTruthy(); run(s, 15)
    expect(Math.hypot(a.x - p.x, a.z - p.z)).toBeLessThan(0.05); expect(a.state).toBe('working')
    run(s, 40); expect(a.visual).toBe('WORKING')
    expect(s.sendTo('a4', -4, 2)).toBeNull()
    const inFurniture = s.sendTo('a4', 2.2, 6.2)!; expect(plan.nav.isFree(inFurniture.x, inFurniture.z) && inside(plan.model.poly, inFurniture.x, inFurniture.z)).toBe(true)
  })
})

describe('personagens', () => {
  const seeds = [...assignSeeds(Array.from({ length: 330 }, (_, i) => `agente-${i}`)).values()]
  it('330 personagens (3 sessões cheias) são estruturalmente distintos', () => {
    expect(new Set(seeds).size).toBe(330)
    const ap = seeds.map(appearanceFromSeed); let min = 99
    for (let a = 0; a < 110; a++) for (let b = a + 1; b < 110; b++) min = Math.min(min, appearanceDistance(ap[a], ap[b]))
    expect(min).toBeGreaterThanOrEqual(MIN_DISTANCE)
  })
  it('os desenhos de 110 personagens diferem de verdade em pixels', () => {
    const f = seeds.slice(0, 110).map(s => forge(appearanceFromSeed(s), 'stand', 1)); let min = 1
    for (let a = 0; a < f.length; a++) for (let b = a + 1; b < f.length; b++) { let diff = 0, n = 0; for (let i = 0; i < f[a].length; i += 4) { if (!f[a][i + 3] && !f[b][i + 3]) continue; n++; if (Math.abs(f[a][i] - f[b][i]) + Math.abs(f[a][i + 1] - f[b][i + 1]) + Math.abs(f[a][i + 2] - f[b][i + 2]) > 60) diff++ } min = Math.min(min, diff / n) }
    expect(min).toBeGreaterThan(0.12)
  })
  it('é determinístico e nenhum quadro encosta na borda', () => {
    const a = appearanceFromSeed(seeds[5]); expect(forge(a, 'walk1', 3)).toEqual(forge(a, 'walk1', 3))
    const bad: string[] = []
    for (const s of seeds.slice(0, 24)) for (const p of POSES) for (let d = 0; d < 8; d++) { const f = forge(appearanceFromSeed(s), p, d); let hit = false; for (let x = 0; x < FW; x++) if (f[x * 4 + 3] || f[((FH - 1) * FW + x) * 4 + 3]) hit = true; for (let y = 0; y < FH; y++) if (f[y * FW * 4 + 3] || f[(y * FW + FW - 1) * 4 + 3]) hit = true; if (hit && !p.startsWith('pool')) bad.push(`${s}/${p}/${d}`) }
    expect(bad).toEqual([])
  })
})
