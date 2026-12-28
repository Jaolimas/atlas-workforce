import { describe, expect, it } from 'vitest'
import type { OfficeModelId } from '../shared/types'
import { MODELS } from '../src/engine/layouts'
import { buildPlan, footprint, inside, seatApproach } from '../src/engine/plan'

const ids = Object.keys(MODELS) as OfficeModelId[]
describe.each(ids)('%s', id => {
  const p = buildPlan(id, 10)
  it('tem dez posições, gerente e lazer completo', () => {
    expect(p.seats).toHaveLength(10)
    const kinds = new Set(p.spots.map(s => s.kind))
    for (const k of ['sofa', 'pool', 'coffee', 'stool', 'talk', ...(id === 'minimalista-02' ? [] : ['meet'])]) // a referência não tem sala de reunião
      expect(kinds, k).toContain(k)
    expect(p.spots.some(s => s.tv)).toBe(true)
  })
  it('mantém os móveis dentro do andar e sem sobreposição', () => {
    const rects = MODELS[id].items.filter(i => i.k !== 'visitor').map(i => ({ k: `${i.k}@${i.x},${i.z}`, r: footprint(i)! })).filter(x => x.r)
    MODELS[id].pods.forEach(([x, z]) => rects.push({ k: `mesa@${x},${z}`, r: { x0: x - 1.3, x1: x + 1.3, z0: z - 0.75, z1: z + 0.75 } }))
    const bad: string[] = []
    for (const { k, r } of rects) for (const [x, z] of [[r.x0 + 0.05, r.z0 + 0.05], [r.x1 - 0.05, r.z1 - 0.05], [r.x0 + 0.05, r.z1 - 0.05], [r.x1 - 0.05, r.z0 + 0.05]]) if (!inside(MODELS[id].poly, x, z)) { bad.push(`${k} fora`); break }
    for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) { const A = rects[a].r, B = rects[b].r; if (A.x0 < B.x1 - 0.02 && B.x0 < A.x1 - 0.02 && A.z0 < B.z1 - 0.02 && B.z0 < A.z1 - 0.02) bad.push(`${rects[a].k} x ${rects[b].k}`) }
    expect(bad).toEqual([])
  })
  it('todo destino é alcançável de qualquer mesa sem atravessar obstáculos', () => {
    const goals = [...p.seats.map(s => seatApproach(p, s)), seatApproach(p, p.manager), ...p.spots.map(s => s.approach)]
    const start = p.door
    goals.forEach((g, i) => {
      expect(g, `destino ${i}`).toBeTruthy()
      const path = p.nav.path(start, g)
      expect(path, `destino ${i} em ${g.x},${g.z}`).toBeTruthy()
      for (let k = 1; k < path!.length; k++) expect(p.nav.clear(path![k - 1], path![k])).toBe(true)
    })
  })
  it('ninguém atravessa divisória ao sentar', () => {
    const walls = buildPlan(id, 0).solids.slice(0, MODELS[id].parts.reduce((n, w) => n + (w.door === undefined ? 1 : 2), 0))
    const pairs = [...p.seats, p.manager].map(s => [seatApproach(p, s), s]).concat(p.spots.map(s => [s.approach, s]))
    for (const [a, b] of pairs) for (let t = 0; t <= 1; t += 0.05) { const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; expect(walls.some(r => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1), `${b.x},${b.z}`).toBe(false) }
  })
  it.each([0, 1, 5, 7])('com %i agentes cria exatamente essas mesas', n => {
    const q = buildPlan(id, n)
    expect(q.seats).toHaveLength(n)
    expect(q.pods.reduce((a, b) => a + b.seats, 0)).toBe(n)
  })
})
