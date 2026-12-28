import { rng } from '../../shared/appearance'
import type { OfficeStyle } from '../../shared/types'
import type { Item, OfficeModel, Partition } from './layouts'
import { Mesher, type Flag } from './mesher'
import { DOOR, FOOT, inside, type FloorPlan } from './plan'
import type { Tex } from './textures'

interface Theme {
  floor: Tex; ink: number; cap: number; slab: number; skirting: number; frame: number; glass: number; glassAlpha: number; window: Tex; windowFrame: number
  wood: number; woodDark: number; leg: number; chair: number; sofa: number[]; cabinet: number; counter: number; counterTex?: Tex; divider: number; pot: number; rug: number; lampGlow: number; H: number; G: number
}
export const THEMES: Record<OfficeStyle, Theme> = {
  startup: { floor: 'concrete', ink: 0x15161c, cap: 0xe4e2de, slab: 0x77726c, skirting: 0x8f887e, frame: 0x262b34, glass: 0x9fc4d2, glassAlpha: 0.15, window: 'night', windowFrame: 0x3c5061, wood: 0xc2925f, woodDark: 0x6d4a30, leg: 0x2a2d35, chair: 0x3b414d, sofa: [0xd9803f, 0x2f8a87, 0x2f8a87], cabinet: 0x6a6660, counter: 0xd6c7ae, divider: 0xd6dade, pot: 0xe6e1d8, rug: 0x51606e, lampGlow: 0x3f9a5c, H: 2.75, G: 2.35 },
  minimalista: { floor: 'oak', ink: 0x3a332c, cap: 0xfbf8f2, slab: 0xb9a388, skirting: 0xf4efe6, frame: 0xb4b4b0, glass: 0xd4e4e6, glassAlpha: 0.2, window: 'day', windowFrame: 0xf6f2ea, wood: 0xdfbf92, woodDark: 0xb98f60, leg: 0xc9a878, chair: 0xd9d6cf, sofa: [0xefe6d6, 0xefe6d6, 0x3d8f92], cabinet: 0xf1ede5, counter: 0xfbfaf6, divider: 0xeadfce, pot: 0xf5f1ea, rug: 0xe2d6c3, lampGlow: 0xfff1cf, H: 2.7, G: 2.3 },
  empresarial: { floor: 'herringbone', ink: 0x130d0b, cap: 0xdedcd8, slab: 0x8d8a88, skirting: 0x4a2b1c, frame: 0x2a2624, glass: 0xa9b8bd, glassAlpha: 0.16, window: 'day', windowFrame: 0x4a3a30, wood: 0x7a4c30, woodDark: 0x4d2c1c, leg: 0x211d1d, chair: 0x2b2c31, sofa: [0x7a3027, 0x5b3a2c, 0x7a3027], cabinet: 0x6b3f28, counter: 0xd8cfc0, counterTex: 'marble', divider: 0xcfc8bd, pot: 0xe4dfd6, rug: 0x5f5147, lampGlow: 0xffd48a, H: 2.8, G: 2.35 },
  rural: { floor: 'rustic', ink: 0x1b110b, cap: 0x8a5c36, slab: 0xa9a298, skirting: 0x6d4527, frame: 0x24211f, glass: 0xb5c5b9, glassAlpha: 0.14, window: 'country', windowFrame: 0x7c5230, wood: 0xa06c3e, woodDark: 0x6d4527, leg: 0x7a4d2b, chair: 0x33302f, sofa: [0x8f4a28, 0x8f4a28, 0x3f6d5c], cabinet: 0x94612f, counter: 0xb98550, divider: 0x9a6a3d, pot: 0xb4623c, rug: 0xc9b38c, lampGlow: 0xffc46b, H: 2.75, G: 2.4 },
}
const GREENS = [0x4f8a4a, 0x3f7743, 0x67a058, 0x2f6a40]
type V3 = [number, number, number]

/** Textura da parede pela posição: nas referências, salas diferentes têm acabamentos diferentes. */
function wallLook(m: OfficeModel, x: number, z: number): { tex: Tex; color: number } {
  if (m.style === 'startup') return { tex: 'plaster', color: 0xb8aea1 }
  if (m.style === 'minimalista') return { tex: 'plaster', color: 0xf0e9dd }
  if (m.style === 'rural') return x < 5.2 && z > 4.9 && z < 10.6 ? { tex: 'plaster', color: 0xe9dcc3 } : { tex: 'brick', color: 0xffffff }
  if (x < 6.4 && z < 8 && x >= 2) return { tex: 'plaster', color: 0x565a64 }
  return x < 5.1 && z >= 8 ? { tex: 'plaster', color: 0xe3dac9 } : { tex: 'panel', color: 0xffffff }
}

export function buildFloor(plan: FloorPlan): Mesher {
  const { model } = plan, T = THEMES[model.style], m = new Mesher(T.ink), variant = +model.id.slice(-1) - 1, r = rng(variant * 991 + model.style.length * 37)
  shell(m, model, T)
  for (const p of model.parts) partition(m, model, T, p)
  model.items.forEach(it => item(m, model, T, it, variant, r))
  for (const p of plan.pods) pod(m, T, model.style, p, r)
  const md = plan.manager; m.at(md.x, md.z, md.yaw); chair(m, T, true)
  for (const s of plan.spots) if (s.kind === 'meet' || s.kind === 'stool') { m.at(s.x, s.z, s.yaw); s.kind === 'stool' && s.seated > 0.5 ? stool(m, T, 0.62) : s.kind === 'stool' && model.style === 'rural' ? stool(m, T, 0.45) : sideChair(m, T, model.style) }
  for (const [x, z] of model.lamps) lamp(m, T, model.style, x, z)
  return m
}

function shell(m: Mesher, model: OfficeModel, T: Theme) {
  const { poly } = model, H = T.H, W = 0.16
  const xs = [...new Set([...poly.map(p => p[0]), ...model.zones.flatMap(z => [z.x0, z.x1])])].sort((a, b) => a - b), zs = [...new Set([...poly.map(p => p[1]), ...model.zones.flatMap(z => [z.z0, z.z1])])].sort((a, b) => a - b)
  m.at(0, 0)
  for (let i = 1; i < xs.length; i++) for (let j = 1; j < zs.length; j++) {
    const [a, b, c, d] = [xs[i - 1], xs[i], zs[j - 1], zs[j]], x = (a + b) / 2, z = (c + d) / 2
    if (!inside(poly, x, z)) continue
    const zone = model.zones.find(q => x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1), tex = zone?.tex ?? T.floor
    // UV em coordenadas do mundo para o padrão continuar entre os retalhos.
    m.quad([[a, 0, d], [b, 0, d], [b, 0, c], [a, 0, c]], [0, 1, 0], 0xffffff, { tex, size: [b - a, d - c] })
    const uv = m.solid.uvl, s = { concrete: 4, oak: 2.4, herringbone: 1.6, rustic: 2.6, tile: 1.8 }[tex as 'oak'] ?? 1
    ;[[a, d], [b, d], [b, c], [a, c]].forEach(([px, pz], k) => { const o = uv.length - 12 + k * 3; uv[o] = px / s; uv[o + 1] = -pz / s })
  }
  const n = poly.length
  poly.forEach(([x0, z0], e) => {
    const [x1, z1] = poly[(e + 1) % n], ax = x0 === x1, x = (x0 + x1) / 2, z = (z0 + z1) / 2, len = Math.abs(x1 - x0) + Math.abs(z1 - z0)
    const out = ax ? (inside(poly, x + 0.1, z) ? -1 : 1) : inside(poly, x, z + 0.1) ? -1 : 1, back = out < 0 && !model.openEdges?.includes(e)
    m.at(x, z, ax ? Math.PI / 2 : 0) // z local aponta para dentro nas arestas de fundo
    m.flag = 0
    m.box(0, -0.34, (out * W) / 2, len + W * 2, 0.34 + (back ? 0 : 0.07), W, back ? T.slab : T.cap)
    if (!back) return m.box(0, -0.34, out * (W + 0.005), len + W * 2, 0.28, 0.01, T.slab, { line: false })
    const flag: Flag = ax ? 1 : 2, look = wallLook(model, x + (ax ? 0.05 : 0), z + (ax ? 0 : 0.05))
    m.flag = flag
    m.box(0, 0, -W / 2, len + W, H, W, T.cap, { faces: 'xXz' })
    m.quad([[-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, H, 0], [-len / 2, H, 0]], [0, 0, 1], look.color, { tex: look.tex, size: [len, H] })
    m.box(0, H, -W / 2, len + W, 0.05, W + 0.02, T.cap)
    m.box(0, 0, 0.015, len, 0.12, 0.03, model.style === 'empresarial' && look.tex === 'plaster' ? 0x4a2b1c : T.skirting)
    if (model.style === 'rural') { m.box(0, H - 0.18, 0.05, len, 0.18, 0.12, T.wood); for (let q = -len / 2 + 0.08; q < len / 2; q += Math.max(2.2, len / Math.ceil(len / 3) - 0.05)) {
      const px = ax ? x0 : x + q, pz = ax ? z - q : z0
      if (!model.items.some(i => ['tv', 'wallTv', 'chalk'].includes(i.k) && Math.hypot(i.x - px, i.z - pz) < 0.95)) m.box(q, 0, 0.05, 0.14, H, 0.11, T.wood)
    } }
    if (model.style === 'empresarial' && look.tex === 'plaster') m.box(0, H - 0.12, 0.03, len, 0.12, 0.06, T.wood)
    if (model.style === 'startup') {
      // Treliça e neon aparentes no topo, marca do estilo.
      m.box(0, H - 0.1, 0.24, len, 0.04, 0.04, 0x3a3f49); m.box(0, H - 0.34, 0.24, len, 0.04, 0.04, 0x3a3f49)
      for (let q = -len / 2 + 0.2; q < len / 2 - 0.2; q += 0.4) { m.line([q, H - 0.32, 0.24], [q + 0.2, H - 0.08, 0.24]); m.line([q + 0.2, H - 0.08, 0.24], [q + 0.4, H - 0.32, 0.24]); m.box(q, H - 0.3, 0.24, 0.025, 0.2, 0.025, 0x3a3f49, { line: false }) }
      for (let q = -len / 2 + 1.6, k = 0; q < len / 2 - 0.8; q += 2.7, k++) { const c = k % 2 ? 0xe46bff : 0x7fe9ff; m.box(q, H - 0.46, 0.2, 1.25, 0.06, 0.06, c, { glow: true, line: false }); m.pane([[q - 1, H - 1.2, 0.015], [q + 1, H - 1.2, 0.015], [q + 1, H - 0.05, 0.015], [q - 1, H - 0.05, 0.015]], c, 0.22, { tex: 'soft', uv: 'fit' }) }
    }
    m.flag = 0
    m.quad([[len / 2, 0.011, 0], [-len / 2, 0.011, 0], [-len / 2, 0.011, 0.8], [len / 2, 0.011, 0.8]], [0, 1, 0], 0x0d0a10, { tex: 'edge', uv: 'fit', alpha: 0.32 }, m.clear)
  })
  for (const w of model.windows) {
    const y0 = 0.85, y1 = 2.25, mid = (w.from + w.to) / 2, len = w.to - w.from, at = w.axis === 'x' ? wallAt(model, 'x', mid, w.at) : wallAt(model, 'z', mid, w.at)
    m.flag = w.axis === 'x' ? 1 : 2
    if (w.axis === 'x') m.at(at, mid, Math.PI / 2); else m.at(mid, at, 0)
    m.quad([[-len / 2, y0, 0.02], [len / 2, y0, 0.02], [len / 2, y1, 0.02], [-len / 2, y1, 0.02]], [0, 0, 1], 0xffffff, { tex: T.window, glow: true, size: [len / 2.2, 1] })
    const f = T.windowFrame
    m.box(0, y0 - 0.08, 0.06, len + 0.16, 0.08, 0.14, f); m.box(0, y1, 0.04, len + 0.16, 0.08, 0.1, f)
    const cols = Math.max(2, Math.round(len / 0.8)); for (let k = 0; k <= cols; k++) m.box(-len / 2 + (len * k) / cols, y0, 0.04, k % cols ? 0.05 : 0.09, y1 - y0, 0.07, f)
    if (model.style !== 'minimalista') m.box(0, (y0 + y1) / 2, 0.035, len, 0.04, 0.05, f, { line: false })
    if (model.style === 'empresarial') for (const s of [-1, 1]) for (let k = 0; k < 3; k++) m.box(s * (len / 2 + 0.12 + k * 0.1), 0.15, 0.09 + (k % 2) * 0.03, 0.1, 2.35, 0.08, k % 2 ? 0x5d5450 : 0x6d635e, { line: false })
    if (model.style === 'rural') for (const s of [-1, 1]) m.box(s * (len / 2 + 0.24), y0, 0.04, 0.3, y1 - y0, 0.05, 0x7a4d2b)
    m.flag = 0
    if (model.style !== 'startup') m.quad([[-len / 2, 0.014, 2.6], [len / 2, 0.014, 2.6], [len / 2, 0.014, 0.4], [-len / 2, 0.014, 0.4]], [0, 1, 0], 0xfff3d6, { tex: 'soft', uv: 'fit', alpha: model.style === 'minimalista' ? 0.4 : 0.14 }, m.clear)
  }
  if (model.style === 'rural') { m.flag = 0; const g = rng(77); poly.forEach(([x0, z0], e) => { const [x1, z1] = poly[(e + 1) % n], ax = x0 === x1; if (model.openEdges?.includes(e) || !(ax ? inside(poly, x0 + 0.1, (z0 + z1) / 2) : inside(poly, (x0 + x1) / 2, z0 + 0.1))) return; m.at(0, 0); m.flag = ax ? 1 : 2; for (let k = 0; k < 26; k++) { const t = g() < 0.6 ? g() * 0.3 : 0.7 + g() * 0.3, y = T.H - 0.05 - g() * g() * 0.7; m.leaf((ax ? x0 + 0.13 : x0 + (x1 - x0) * t), y, ax ? z0 + (z1 - z0) * t : z0 + 0.13, (ax ? 1.57 : 0) + g() * 1.6 - 0.8, 0.16, -0.06, 0.06, GREENS[k % 4]) } }) ; m.flag = 0 }
}
/** Encontra a parede de fundo que contém aquela janela: há mais de uma coordenada possível por eixo. */
function wallAt(model: OfficeModel, axis: 'x' | 'z', along: number, at: number) {
  let best = at, d = Infinity
  model.poly.forEach(([x0, z0], e) => { const [x1, z1] = model.poly[(e + 1) % model.poly.length]; if (axis === 'x' ? x0 !== x1 : z0 !== z1) return; const lo = axis === 'x' ? Math.min(z0, z1) : Math.min(x0, x1), hi = axis === 'x' ? Math.max(z0, z1) : Math.max(x0, x1), c = axis === 'x' ? x0 : z0; if (along > lo && along < hi && Math.abs(c - at) < d) { d = Math.abs(c - at); best = c } })
  return best
}

function partition(m: Mesher, model: OfficeModel, T: Theme, p: Partition) {
  const ax = p.x0 === p.x1, a0 = ax ? p.z0 : p.x0, a1 = ax ? p.z1 : p.x1, runs: [number, number][] = p.door === undefined ? [[a0, a1]] : [[a0, p.door - DOOR / 2], [p.door + DOOR / 2, a1]]
  const place = (c: number) => (ax ? m.at(p.x0, c, -Math.PI / 2) : m.at(c, p.z0, 0))
  const G = T.G
  if (p.kind === 'wall') {
    const len = a1 - a0, look = wallLook(model, (p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2 + 0.02); place((a0 + a1) / 2)
    m.box(0, 0, 0, len, T.H - 0.1, 0.12, look.color, { tex: look.tex }); m.box(0, T.H - 0.1, 0, len + 0.02, 0.06, 0.16, T.cap); m.box(0, 0, 0.07, len, 0.12, 0.02, T.skirting); m.shadow(0, 0.3, len + 0.2, 0.9, 0.3); return
  }
  if (p.kind === 'slat') { const len = a1 - a0; place((a0 + a1) / 2); m.box(0, 0, 0, len, 0.08, 0.1, T.woodDark); m.box(0, 2.1, 0, len, 0.08, 0.1, T.woodDark); for (let q = -len / 2 + 0.05; q < len / 2; q += 0.2) m.box(q, 0.08, 0, 0.07, 2.02, 0.07, T.wood); m.shadow(0, 0, len + 0.3, 0.6, 0.3); return }
  if (p.kind === 'low') { const len = a1 - a0; place((a0 + a1) / 2); m.box(0, 0, 0, len, 0.5, 0.1, T.wood); m.box(0, 1.15, 0, len, 0.04, 0.05, T.frame); for (let k = 0; k <= 3; k++) m.box(-len / 2 + (len * k) / 3, 0.5, 0, 0.04, 0.66, 0.05, T.frame); m.pane([[-len / 2, 0.5, 0], [len / 2, 0.5, 0], [len / 2, 1.15, 0], [-len / 2, 1.15, 0]], T.glass, 0.2); m.shadow(0, 0, len + 0.2, 0.5, 0.25); return }
  const base = model.style === 'empresarial' ? 0.75 : 0, fr = model.style === 'rural' ? 0.05 : 0.06
  for (const [s, e] of runs) {
    const len = e - s; if (len < 0.05) continue
    place((s + e) / 2)
    if (base) m.box(0, 0, 0, len, base, 0.1, T.cabinet, { tex: 'panel', uv: 'fit' })
    m.box(0, base, 0, len, 0.07, 0.08, T.frame); m.box(0, G - 0.07, 0, len, 0.07, 0.08, model.style === 'rural' ? T.wood : T.frame)
    const n = Math.max(1, Math.round(len / (model.style === 'rural' ? 0.7 : 1.3)))
    for (let k = 0; k <= n; k++) m.box(-len / 2 + (len * k) / n, base, 0, k % n ? fr * 0.8 : fr * 1.3, G - base, 0.08, model.style === 'rural' && !(k % n) ? T.wood : T.frame)
    if (model.style === 'rural') for (const y of [0.8, 1.6]) m.box(0, y, 0, len, 0.035, 0.04, T.frame, { line: false })
    m.pane([[-len / 2, base + 0.07, 0], [len / 2, base + 0.07, 0], [len / 2, G - 0.07, 0], [-len / 2, G - 0.07, 0]], T.glass, T.glassAlpha)
    for (let k = 0; k < n; k++) { const c = -len / 2 + (len * (k + 0.3)) / n; m.pane([[c, base + 0.1, 0.002], [c + 0.16, base + 0.1, 0.002], [c + 0.5, G - 0.1, 0.002], [c + 0.3, G - 0.1, 0.002]].map(q => [Math.min(len / 2, q[0]), q[1], q[2]] as V3), 0xffffff, 0.1) }
    m.shadow(0, 0, len + 0.1, 0.35, 0.22)
  }
  if (p.door !== undefined) {
    // A folha e a placa ficam do lado com mais divisória, na face visível.
    const dir = p.door - a0 > a1 - p.door ? -1 : 1, q = ax ? -dir : dir
    if (ax) m.at(p.x0, p.door, Math.PI / 2); else m.at(p.door, p.z0, 0)
    m.box(0, G - 0.07, 0, DOOR, 0.07, 0.08, model.style === 'rural' ? T.wood : T.frame)
    if (model.style === 'rural') { m.box(q * 0.45, 2.12, 0.1, 2, 0.05, 0.04, 0x24211f); m.box(q * 1.02, 0.04, 0.1, 0.92, 2.05, 0.05, T.wood); for (let k = 1; k < 5; k++) m.line([q * 1.02 - 0.46 + k * 0.184, 0.04, 0.127], [q * 1.02 - 0.46 + k * 0.184, 2.09, 0.127]); m.box(q * 1.02, 0.7, 0.13, 0.92, 0.1, 0.02, T.woodDark); m.box(q * 1.02, 1.3, 0.135, 0.5, 0.24, 0.02, 0xe0c998) }
    else if (model.style === 'empresarial') { m.box(q * 1.05, 0.03, 0.09, 0.95, 2.12, 0.06, 0xffffff, { tex: 'panel', uv: 'fit' }); m.box(q * 1.05, 1.45, 0.13, 0.42, 0.18, 0.02, 0xd9b35a) }
    else { m.box(q * 0.95, 1.5, 0.05, 0.46, 0.18, 0.02, 0xf4f1ea); m.box(q * 0.95 - 0.02, 1.57, 0.062, 0.3, 0.03, 0.003, 0x4a4f5a, { line: false }) }
  }
}

export function chair(m: Mesher, T: Theme, boss = false) {
  // Origem no assento; a pessoa olha para +z local.
  const c = boss && T.floor !== 'oak' ? 0x4a2a20 : T.chair, d = 0x24262c, y = 0.46
  m.shadow(0, 0, 0.85, 0.85, 0.35)
  for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.2832, X = Math.sin(a) * 0.15, Z = Math.cos(a) * 0.15; m.line([0, 0.09, 0], [X * 1.8, 0.05, Z * 1.8]); m.box(X * 1.7, 0, Z * 1.7, 0.06, 0.07, 0.06, d, { line: false }); m.box(X, 0.06, Z, 0.07, 0.03, 0.07, 0x4b4f59, { line: false }) }
  m.box(0, 0.06, 0, 0.06, 0.34, 0.06, 0x4b4f59, { line: false }); m.box(0, y - 0.08, 0, 0.48, 0.09, 0.46, c)
  m.box(0, y + 0.02, -0.24, boss ? 0.52 : 0.44, boss ? 0.72 : 0.5, 0.08, c); if (boss) m.box(0, y + 0.08, -0.19, 0.4, 0.56, 0.03, c, { tex: 'leather', uv: 'fit', line: false })
  for (const s of [-1, 1]) { m.box(s * 0.26, y, -0.02, 0.04, 0.2, 0.04, d, { line: false }); m.box(s * 0.26, y + 0.19, 0, 0.06, 0.04, 0.26, d) }
}
function sideChair(m: Mesher, T: Theme, st: OfficeStyle) {
  const c = st === 'rural' ? T.wood : st === 'empresarial' ? 0x5a2a22 : st === 'minimalista' ? 0xe9dcc6 : 0x4a505c, l = st === 'rural' || st === 'minimalista' ? T.woodDark : 0x2a2c33
  m.shadow(0, 0, 0.7, 0.7, 0.28)
  for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) m.box(a, 0, b, 0.04, 0.42, 0.04, l, { line: false })
  m.box(0, 0.41, 0, 0.42, 0.06, 0.42, c)
  if (st === 'rural') { for (const a of [-0.17, 0, 0.17]) m.box(a, 0.47, -0.19, 0.04, 0.46, 0.03, c, { line: false }); m.box(0, 0.88, -0.19, 0.42, 0.08, 0.04, c) } else m.box(0, 0.5, -0.19, 0.42, 0.42, 0.05, c)
}
function stool(m: Mesher, T: Theme, h: number) { m.shadow(0, 0, 0.5, 0.5, 0.28); for (const a of [-0.12, 0.12]) for (const b of [-0.12, 0.12]) m.box(a, 0, b, 0.035, h - 0.05, 0.035, T.woodDark, { line: false }); m.box(0, h * 0.4, 0, 0.28, 0.03, 0.28, T.woodDark, { line: false }); m.cyl(0, h - 0.06, 0, 0.17, 0.06, T.wood) }

function monitor(m: Mesher, x: number, y: number, z: number, yaw: number, T: Theme) {
  // Frente do monitor em +z local; a tela viva é desenhada por instâncias (Engine).
  const s = Math.sin(yaw), c = Math.cos(yaw), g = T.floor === 'concrete' || T.floor === 'herringbone' ? 0x2a2d35 : 0xc3c6c9, w = Math.abs(c) * 0.62 + Math.abs(s) * 0.05, d = Math.abs(s) * 0.62 + Math.abs(c) * 0.05
  m.box(x - s * 0.04, y, z - c * 0.04, 0.22, 0.02, 0.22, g); m.box(x - s * 0.05, y, z - c * 0.05, 0.05, 0.16, 0.05, g, { line: false }); m.box(x - s * 0.028, y + 0.1, z - c * 0.028, w, 0.4, d, g)
}
function pod(m: Mesher, T: Theme, st: OfficeStyle, p: { x: number; z: number; seats: number }, r: () => number) {
  const top = st === 'empresarial' ? 0x7d5135 : T.wood, y = 0.74
  for (let k = 0; k < p.seats; k++) {
    const s = k ? 1 : -1
    m.at(p.x, p.z, (s * Math.PI) / 2) // +z local = lado da pessoa; −z = centro da ilha
    m.shadow(0, 0.36, 1.75, 1.05, 0.42)
    m.box(0, y - 0.05, 0.375, 1.5, 0.05, 0.75, top, { tex: st === 'startup' || st === 'minimalista' ? undefined : 'plaster' })
    for (const e of [-0.71, 0.71]) if (st === 'minimalista') m.box(e, 0, 0.375, 0.05, y - 0.05, 0.7, T.wood); else { m.box(e, 0, 0.68, 0.06, y - 0.05, 0.06, T.leg); m.box(e, 0, 0.08, 0.06, y - 0.05, 0.06, T.leg); m.box(e, 0.02, 0.38, 0.05, 0.05, 0.6, T.leg, { line: false }) }
    const dx = st === 'minimalista' ? 0.45 : 0.5; m.box(dx, 0.04, 0.4, 0.38, 0.62, 0.55, st === 'minimalista' || st === 'rural' ? T.wood : 0x4a4f5a); for (let q = 1; q < 3; q++) m.line([dx - 0.19, 0.04 + q * 0.2, 0.676], [dx + 0.19, 0.04 + q * 0.2, 0.676])
    monitor(m, 0, y, 0.24, 0, T)
    m.box(0, y, 0.55, 0.42, 0.02, 0.14, st === 'minimalista' ? 0xf4f4f2 : 0x34373f); m.box(0.32, y, 0.56, 0.06, 0.025, 0.09, 0x3b3f47)
    // Objetos pessoais variam por mesa.
    const o = Math.floor(r() * 5), side = -0.55
    if (o === 0) { m.cyl(side, y, 0.3, 0.05, 0.1, 0xe8e2d6, { seg: 8 }) } else if (o === 1) { m.cyl(side, y, 0.25, 0.06, 0.09, T.pot, { seg: 8 }); for (let q = 0; q < 6; q++) m.leaf(side, y + 0.09, 0.25, q * 1.05, 0.13, 0.12, 0.035, GREENS[q % 4]) } else if (o === 2) { for (let q = 0; q < 3; q++) m.box(side + q * 0.01, y + q * 0.035, 0.3, 0.2, 0.035, 0.27, [0xb5523f, 0x3f6f8c, 0xd0a552][q]) } else if (o === 3) { m.box(side, y, 0.35, 0.22, 0.012, 0.3, 0xf3f0e8); m.cyl(side + 0.02, y, 0.12, 0.035, 0.12, 0x51606e, { seg: 6 }) } else m.box(side, y, 0.25, 0.14, 0.2, 0.2, 0x3a3f4a)
    if (r() < 0.45) m.cyl(0.5, y, 0.5, 0.04, 0.09, [0xd9684a, 0xf0ece2, 0x4f8a8c][Math.floor(r() * 3)], { seg: 8 })
    if (r() < 0.3) m.box(-0.62, 0, 0.95, 0.26, 0.36, 0.16, [0x8c4f3a, 0x465a6b, 0x6f6a3f][Math.floor(r() * 3)])
    if (st === 'empresarial') { m.box(0.62, y, 0.12, 0.1, 0.02, 0.1, 0x9a7a3a); m.box(0.62, y, 0.12, 0.02, 0.24, 0.02, 0x9a7a3a, { line: false }); m.cyl(0.62, y + 0.22, 0.12, 0.09, 0.11, 0xffe2a8, { top: 0.05, seg: 8, glow: true }) }
    m.at(p.x + s * 1.02, p.z, (-s * Math.PI) / 2); chair(m, T)
  }
  m.at(p.x, p.z, Math.PI / 2)
  if (p.seats === 2) { m.box(0, y - 0.1, 0, 1.46, 0.42, 0.035, T.divider); if (st === 'empresarial') m.box(-0.74, y, 0, 0.03, 0.34, 1.3, T.divider) }
}

function plant(m: Mesher, T: Theme, palm: boolean, tree = false) {
  m.shadow(0, 0, 0.9, 0.9, 0.35); m.cyl(0, 0, 0, 0.15, 0.34, T.pot, { top: 0.21 }); m.cyl(0, 0.3, 0, 0.18, 0.03, 0x4a3425, { line: false })
  if (tree) { m.box(0, 0.3, 0, 0.05, 0.6, 0.05, 0x7a5636, { line: false }); for (const [x, y, z, q] of [[0, 1.15, 0, 0.36], [0.2, 0.98, 0.1, 0.24], [-0.2, 1, 0.08, 0.25], [0, 1.4, 0.03, 0.25]]) m.ball(x, y, z, q, GREENS[(y * 10) & 3]); return }
  const n = palm ? 11 : 13
  for (let k = 0; k < n; k++) { const a = k * 2.4, t = k / n, len = (palm ? 0.62 : 0.4) * (1 - t * 0.35), up = (palm ? 0.55 : 0.35) + t * (palm ? 0.65 : 0.55); m.leaf(0, 0.33, 0, a, len, up, palm ? 0.07 : 0.1, GREENS[k % 4]) }
}
function lamp(m: Mesher, T: Theme, st: OfficeStyle, x: number, z: number) {
  m.at(x, z); const top = T.H, y = 1.95
  m.box(0, y + 0.2, 0, 0.02, top - y - 0.2, 0.02, 0x2a2624, { line: false })
  if (st === 'minimalista') m.ball(0, y + 0.08, 0, 0.13, 0xfff6de, { glow: true })
  else if (st === 'rural') { m.box(0, y, 0, 0.15, 0.2, 0.15, 0xffce78, { glow: true }); m.box(0, y + 0.2, 0, 0.19, 0.05, 0.19, 0x2a2624); m.box(0, y - 0.03, 0, 0.19, 0.03, 0.19, 0x2a2624) }
  else m.cyl(0, y + 0.05, 0, 0.2, 0.17, T.lampGlow, { top: 0.06 })
  m.shadow(0, 0, 3, 3, st === 'minimalista' ? 0.16 : 0.2, 0.016, st === 'startup' ? 0xd9ffe0 : 0xffdf9e)
}

function item(m: Mesher, model: OfficeModel, T: Theme, it: Item, variant: number, r: () => number) {
  const st = model.style, f = FOOT[it.k], w = it.w ?? f?.[0] ?? 1, d = it.d ?? f?.[1] ?? 0.5, yaw = (it.r * Math.PI) / 2, metal = 0x9aa0a8
  m.at(it.x, it.z, yaw)
  const flat = (x: number, y: number, W: number, H: number, tex: Tex, frame: number, glow = false) => { m.box(x, y - 0.03, 0.03, W + 0.07, H + 0.07, 0.05, frame); m.quad([[x - W / 2, y, 0.058], [x + W / 2, y, 0.058], [x + W / 2, y + H, 0.058], [x - W / 2, y + H, 0.058]], [0, 0, 1], 0xffffff, { tex, uv: 'fit', glow }) }
  const mount = () => { m.flag = it.r === 1 ? 1 : 2; if (model.parts.some(p => p.kind === 'wall' && (it.r === 1 ? p.x0 === p.x1 && p.x0 === it.x : p.z0 === p.z1 && p.z0 === it.z && it.x > p.x0 && it.x < p.x1))) { m.flag = 0; m.at(it.x + (it.r === 1 ? 0.07 : 0), it.z + (it.r === 0 ? 0.07 : 0), yaw) } }
  switch (it.k) {
    case 'tv': {
      m.shadow(0, 0, w + 0.4, d + 0.5, 0.4); m.box(0, 0.08, 0, w, 0.4, d, T.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.12), 0, 0, 0.08, 0.08, d * 0.8, T.woodDark, { line: false })
      for (const q of [-0.36, 0.36]) m.box(q * w * 0.8, 0.14, d / 2 + 0.005, w * 0.34, 0.28, 0.01, T.woodDark)
      m.box(0, 0.48, 0.08, 0.36, 0.06, 0.24, 0x20232a); m.box(0.6, 0.48, 0.06, 0.12, 0.2, 0.12, 0xe8e8e6); m.box(-0.7, 0.48, 0.05, 0.16, 0.12, 0.14, 0x2a2d35)
      const z = it.v ? 0 : -d / 2 + 0.02; if (it.v) m.box(0, 0.48, 0, 0.3, 0.22, 0.08, 0x20232a); else { mount(); m.at(it.x, it.z, yaw) }
      m.box(0, it.v ? 0.68 : 1.02, z + 0.04, 1.6, 0.92, 0.07, 0x101218); m.quad([[-0.76, (it.v ? 0.68 : 1.02) + 0.04, z + 0.078], [0.76, (it.v ? 0.68 : 1.02) + 0.04, z + 0.078], [0.76, (it.v ? 0.68 : 1.02) + 0.88, z + 0.078], [-0.76, (it.v ? 0.68 : 1.02) + 0.88, z + 0.078]], [0, 0, 1], 0xffffff, { tex: 'tv', uv: 'fit', glow: true }); m.flag = 0; break
    }
    case 'sofa': case 'armchair': {
      const c = T.sofa[variant], tex: Tex | undefined = st === 'empresarial' ? 'leather' : undefined, o = { tex, size: 1 }
      m.shadow(0, 0.02, w + 0.35, d + 0.35, 0.42); for (const s of [-1, 1]) for (const q of [-1, 1]) m.box(s * (w / 2 - 0.1), 0, q * (d / 2 - 0.1), 0.07, 0.1, 0.07, T.woodDark, { line: false })
      m.box(0, 0.1, 0, w, 0.2, d, c, o); m.box(0, 0.28, -d / 2 + 0.13, w, 0.52, 0.26, c, o); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.11), 0.28, 0.02, 0.22, 0.3, d - 0.04, c, o)
      const n = it.k === 'sofa' ? 2 : 1, cw = (w - 0.46) / n; for (let k = 0; k < n; k++) { const x = -((n - 1) * cw) / 2 + k * cw; m.box(x, 0.3, 0.12, cw - 0.02, 0.13, d - 0.32, c); m.box(x, 0.43, -d / 2 + 0.31, cw - 0.05, 0.32, 0.12, c) }
      if (it.k === 'sofa' && st !== 'empresarial') m.box(-w / 2 + 0.38, 0.43, -0.02, 0.3, 0.28, 0.1, st === 'rural' ? 0xd9b77a : 0xf0e6d2); break
    }
    case 'coffee': m.shadow(0, 0, w + 0.3, d + 0.35, 0.36); m.box(0, 0.36, 0, w, 0.05, d, T.wood); m.box(0, 0.12, 0, w - 0.14, 0.03, d - 0.12, T.woodDark); for (const s of [-1, 1]) for (const q of [-1, 1]) m.box(s * (w / 2 - 0.05), 0, q * (d / 2 - 0.05), 0.06, 0.36, 0.06, T.woodDark, { line: false }); m.box(-0.2, 0.41, 0.03, 0.26, 0.03, 0.19, 0xe9e2d2); m.box(0.22, 0.41, -0.08, 0.14, 0.03, 0.09, 0x2a2d35); m.cyl(0.38, 0.41, 0.12, 0.04, 0.08, 0xffffff, { seg: 8 }); break
    case 'rug': m.box(0, 0.002, 0, w, 0.012, d, T.rug, { tex: 'rug' }); m.box(0, 0.014, 0, w - 0.3, 0.002, d - 0.3, T.rug, { tex: 'rug', line: true }); m.box(0, 0.016, 0, w - 0.4, 0.002, d - 0.4, st === 'empresarial' ? 0x75665a : T.rug, { tex: 'rug', line: false }); break
    case 'pool': {
      const fr = st === 'startup' || st === 'minimalista' ? 0x8a5433 : 0x6f3d24
      m.shadow(0, 0, w + 0.5, d + 0.5, 0.5); for (const s of [-1, 1]) for (const q of [-1, 1]) { m.box(s * (w / 2 - 0.2), 0, q * (d / 2 - 0.18), 0.18, 0.5, 0.18, fr); m.box(s * (w / 2 - 0.2), 0, q * (d / 2 - 0.18), 0.22, 0.08, 0.22, 0x4a2a1a) }
      m.box(0, 0.48, 0, w - 0.1, 0.26, d - 0.1, fr); m.box(0, 0.74, 0, w, 0.08, d, 0x9a6038); m.box(0, 0.815, 0, w - 0.26, 0.012, d - 0.26, 0x2f8a52)
      for (const x of [-1, 0, 1]) for (const z of [-1, 1]) m.cyl(x * (w / 2 - 0.13), 0.82, z * (d / 2 - 0.13), 0.065, 0.012, 0x14100e, { seg: 8, line: false })
      const bc = [0xe8c33a, 0x2f55a8, 0xc8402f, 0x5b3a8a, 0xe0782f, 0x2f7a4a]; let q = 0; for (let a = 0; a < 3; a++) for (let b = 0; b <= a; b++) m.ball(0.5 + a * 0.075, 0.86, (b - a / 2) * 0.085, 0.035, bc[q++]); m.ball(-0.6, 0.86, 0.1, 0.035, 0xffffff)
      m.line([-0.9, 0.84, -0.3], [0.2, 0.86, 0.32]); m.box(0.05, 0.832, -0.34, 1.1, 0.02, 0.02, 0xd9b06a, { line: false }); break
    }
    case 'meet': {
      const c = st === 'startup' ? T.wood : st === 'minimalista' && !it.v ? 0xf5f2ec : st === 'empresarial' ? 0x6d3d26 : T.wood
      m.shadow(0, 0, w + 0.5, d + 0.7, 0.4)
      if (it.v && st === 'empresarial') { m.box(0, 0.7, 0, w - 0.5, 0.05, d, c); for (const s of [-1, 1]) m.cyl(s * (w / 2 - 0.55), 0.7, 0, d / 2, 0.05, c, { seg: 16 }); m.box(0, 0, 0, w * 0.5, 0.7, 0.3, T.woodDark) } else { m.box(0, 0.7, 0, w, 0.05, d, c); for (const s of [-1, 1]) for (const q of [-1, 1]) m.box(s * (w / 2 - 0.1), 0, q * (d / 2 - 0.1), 0.07, 0.7, 0.07, st === 'startup' ? T.leg : T.woodDark) }
      m.box(0, 0.75, 0, 0.2, 0.04, 0.2, 0x2a2d35); for (const [x, z] of [[-0.6, 0.22], [0.55, -0.2]]) { m.box(x, 0.75, z, 0.3, 0.015, 0.21, 0xc7cbd0); m.box(x, 0.75, z - Math.sign(z) * 0.1, 0.3, 0.2, 0.015, 0x8a9098) } m.box(0.1, 0.75, 0.3, 0.2, 0.01, 0.28, 0xf6f3ea); break
    }
    case 'counter': {
      const c = T.cabinet, top = T.counter, H = 0.88; m.shadow(0, 0.1, w + 0.2, 0.95, 0.4); m.box(0, 0.08, 0, w, H - 0.08, 0.58, c); m.box(0, 0, -0.03, w, 0.08, 0.5, 0x2a2624, { line: false }); m.box(0, H, 0.01, w + 0.03, 0.05, 0.62, top, { tex: T.counterTex })
      const n = Math.round(w / 0.5); for (let k = 0; k < n; k++) { const x = -w / 2 + (w * (k + 0.5)) / n; m.box(x, 0.13, 0.292, w / n - 0.05, H - 0.2, 0.012, c); m.box(x + w / n / 2 - 0.09, 0.55, 0.305, 0.02, 0.12, 0.015, metal, { line: false }) }
      const sx = w * 0.12; m.box(sx, H + 0.045, 0.02, 0.5, 0.012, 0.36, 0x7f868e); m.box(sx, H + 0.05, -0.2, 0.03, 0.24, 0.03, 0xc9ced4); m.box(sx, H + 0.27, -0.12, 0.03, 0.03, 0.18, 0xc9ced4)
      const cx = -w / 4; m.box(cx, H + 0.05, 0, 0.34, 0.36, 0.34, st === 'minimalista' ? 0xd5d8da : 0x5b616b); m.box(cx, H + 0.13, 0.18, 0.24, 0.16, 0.02, 0x20232a); m.cyl(cx, H + 0.13, 0.2, 0.035, 0.07, 0xffffff, { seg: 8 }); m.box(cx + 0.36, H + 0.05, -0.05, 0.18, 0.24, 0.16, 0xb5493a); m.cyl(cx - 0.3, H + 0.05, 0.05, 0.05, 0.1, 0xf0ece2, { seg: 8 })
      if (w > 2.6) { m.box(w / 2 - 0.35, H + 0.05, -0.03, 0.46, 0.28, 0.32, 0x3a3f47); m.box(w / 2 - 0.4, H + 0.09, 0.135, 0.3, 0.19, 0.01, 0x15171c) }
      if (it.v) { m.flag = it.r === 1 ? 1 : 2; const back = -0.31; if (it.v === 1) { const uw = w * 0.72; m.box(-w * 0.1, 1.55, back + 0.17, uw, 0.62, 0.34, c); for (let k = 1; k < 4; k++) m.line([-w * 0.1 - uw / 2 + (uw * k) / 4, 1.55, back + 0.345], [-w * 0.1 - uw / 2 + (uw * k) / 4, 2.17, back + 0.345]); m.pane([[-w / 2, 0.93, back + 0.02], [w / 2, 0.93, back + 0.02], [w / 2, 1.7, back + 0.02], [-w / 2, 1.7, back + 0.02]], 0xffd98f, 0.3, { tex: 'soft', uv: 'fit' }) } else for (const y of [1.45, 1.85]) { const L = Math.min(1.6, w * 0.6); m.box(0.1, y, back + 0.12, L, 0.04, 0.22, T.wood); for (let k = 0; k < 5; k++) m.cyl(0.1 - L / 2 + 0.16 + (k * (L - 0.3)) / 4, y + 0.04, back + 0.13, 0.05, 0.12, [0xf4efe4, 0xc9793f, 0x6f8a78][(k + (y > 1.5 ? 1 : 0)) % 3], { seg: 8 }) } m.flag = 0 }
      break
    }
    case 'wallshelf': mount(); for (const y of [1.3, 1.7]) { m.box(0, y, 0.12, 1.5, 0.04, 0.22, T.wood); for (let k = 0; k < 5; k++) m.cyl(-0.6 + k * 0.3, y + 0.04, 0.12, 0.05, 0.12, [0xf4efe4, 0xc9793f, 0x6f8a78][k % 3], { seg: 8 }) } m.flag = 0; break
    case 'island': m.shadow(0, 0, w + 0.4, d + 0.4, 0.4); m.box(0, 0, -0.06, w - 0.1, 0.86, d - 0.2, st === 'minimalista' ? 0xd9b98a : T.cabinet, { tex: st === 'empresarial' ? 'panel' : undefined, uv: 'fit' }); m.box(0, 0.86, 0, w, 0.06, d, st === 'startup' ? 0xeee8dc : T.counter, { tex: T.counterTex }); m.cyl(-w / 4, 0.92, 0, 0.14, 0.06, 0xb5803f, { top: 0.17 }); for (let k = 0; k < 4; k++) m.ball(-w / 4 + Math.cos(k * 1.6) * 0.07, 1.0, Math.sin(k * 1.6) * 0.07, 0.05, [0xc8402f, 0xe0982f, 0x7fa548][k % 3]); m.cyl(w / 4, 0.92, 0.1, 0.04, 0.09, 0xffffff, { seg: 8 }); break
    case 'dining': m.shadow(0, 0, w + 0.5, d + 0.7, 0.36); m.box(0, 0.7, 0, w, 0.06, d, T.wood); for (const s of [-1, 1]) for (const q of [-1, 1]) m.box(s * (w / 2 - 0.09), 0, q * (d / 2 - 0.09), 0.08, 0.7, 0.08, T.woodDark); m.cyl(0, 0.76, 0, 0.13, 0.05, 0xb5803f, { top: 0.16 }); m.ball(0.03, 0.83, 0.02, 0.05, 0xc8402f); m.ball(-0.05, 0.83, -0.02, 0.05, 0xe0982f); m.cyl(-w / 4, 0.76, 0.16, 0.04, 0.09, 0xffffff, { seg: 8 }); break
    case 'shelf': { const H = st === 'startup' ? 1.35 : 1.95, c = st === 'startup' || st === 'minimalista' ? T.wood : T.woodDark; m.shadow(0, 0.05, w + 0.2, 0.75, 0.4); m.box(0, 0, 0, w, H, d, c); const n = st === 'startup' ? 3 : 4, hh = (H - 0.1) / n; for (let k = 0; k < n; k++) { const y = 0.05 + k * hh; m.quad([[-w / 2 + 0.05, y + 0.02, d / 2 + 0.004], [w / 2 - 0.05, y + 0.02, d / 2 + 0.004], [w / 2 - 0.05, y + hh - 0.03, d / 2 + 0.004], [-w / 2 + 0.05, y + hh - 0.03, d / 2 + 0.004]], [0, 0, 1], 0xffffff, { tex: 'books', uv: 'world', size: [1, 0.25] }); const uv = m.solid.uvl, L = uv.length; for (let q = 0; q < 4; q++) uv[L - 12 + q * 3 + 1] += (k % 4) * 0.25 } m.cyl(w / 3, H, 0, 0.08, 0.14, T.pot, { seg: 8 }); for (let q = 0; q < 7; q++) m.leaf(w / 3, H + 0.12, 0, q * 0.9, 0.2, 0.16, 0.05, GREENS[q % 4]); break }
    case 'side': m.shadow(0, 0.03, w + 0.2, d + 0.3, 0.38); m.box(0, 0.1, 0, w, 0.65, d, T.wood); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.1), 0, 0, 0.06, 0.1, d * 0.8, T.woodDark, { line: false }); for (let k = 0; k < 3; k++) m.box(-w / 3 + (k * w) / 3, 0.16, d / 2 + 0.004, w / 3 - 0.05, 0.53, 0.01, T.wood); m.box(-0.45, 0.75, 0, 0.3, 0.22, 0.2, 0xb5803f); m.cyl(0.45, 0.75, 0, 0.07, 0.12, T.pot, { seg: 8 }); for (let q = 0; q < 6; q++) m.leaf(0.45, 0.86, 0, q, 0.18, 0.16, 0.05, GREENS[q % 4]); break
    case 'cooler': m.shadow(0, 0, 0.7, 0.7, 0.35); m.box(0, 0, 0, 0.36, 1, 0.36, 0xeef0f1); m.box(0, 0.62, 0.17, 0.24, 0.24, 0.03, 0x3f4752); m.cyl(0, 1, 0, 0.09, 0.05, 0x9fd0ea, { seg: 10 }); m.cyl(0, 1.05, 0, 0.16, 0.36, 0x7fc0e8, { seg: 12 }); break
    case 'fridge': m.shadow(0, 0, 1.05, 1, 0.38); m.box(0, 0, 0, 0.72, 1.85, 0.68, st === 'rural' ? 0xe9dfc9 : 0xb9bec4); m.line([-0.36, 1.2, 0.342], [0.36, 1.2, 0.342]); m.box(-0.28, 0.7, 0.36, 0.03, 0.4, 0.03, 0x5b616b); m.box(-0.28, 1.3, 0.36, 0.03, 0.3, 0.03, 0x5b616b); break
    case 'plant': plant(m, T, false, it.v === 1); break
    case 'palm': plant(m, T, true); break
    case 'mdesk': {
      const c = st === 'empresarial' ? 0x6d3d26 : T.wood; m.shadow(0, 0, w + 0.4, d + 0.5, 0.45); m.box(0, 0.71, 0, w, 0.06, d, c); m.box(0, 0.12, d / 2 - 0.1, w - 0.14, 0.59, 0.05, c, { tex: st === 'empresarial' ? 'panel' : undefined, uv: 'fit' }); for (const s of [-1, 1]) m.box(s * (w / 2 - 0.22), 0, -0.03, 0.4, 0.71, d - 0.14, c)
      monitor(m, 0.1, 0.77, -0.02, Math.PI, T); m.box(0.1, 0.77, -0.3, 0.42, 0.02, 0.14, 0x34373f); m.box(-0.5, 0.77, 0.05, 0.24, 0.012, 0.32, 0xf6f3ea); m.box(0.62, 0.77, 0.1, 0.26, 0.05, 0.2, 0x8c3b33); if (st === 'empresarial') { m.cyl(-0.75, 0.77, 0.2, 0.06, 0.02, 0xc79a4b); m.box(-0.75, 0.77, 0.2, 0.02, 0.28, 0.02, 0xc79a4b, { line: false }); m.cyl(-0.75, 1.02, 0.2, 0.11, 0.12, 0xffe2a8, { top: 0.06, glow: true }) } else { m.cyl(-0.72, 0.77, 0.2, 0.06, 0.1, T.pot, { seg: 8 }); for (let q = 0; q < 6; q++) m.leaf(-0.72, 0.86, 0.2, q, 0.15, 0.14, 0.04, GREENS[q % 4]) } break
    }
    case 'visitor': sideChair(m, T, st === 'rural' ? 'empresarial' : st); break
    case 'flip': m.shadow(0, 0, 0.9, 0.7, 0.28); for (const s of [-1, 1]) m.box(s * 0.28, 0, 0, 0.035, 1.75, 0.035, st === 'startup' ? 0x3a3f49 : T.wood); m.box(0, 0.8, 0.03, 0.72, 0.95, 0.03, 0xf4f4f1); m.quad([[-0.33, 0.83, 0.048], [0.33, 0.83, 0.048], [0.33, 1.72, 0.048], [-0.33, 1.72, 0.048]], [0, 0, 1], 0xffffff, { tex: 'board', uv: 'fit' }); break
    case 'speaker': m.shadow(0, 0, 0.6, 0.6, 0.3); m.box(0, 0, 0, 0.3, 0.95, 0.3, 0x24272e); for (const y of [0.2, 0.55]) m.box(0, y, 0.152, 0.2, 0.22, 0.01, 0x3f444e); break
    case 'pouf': m.shadow(0, 0, 0.85, 0.85, 0.36); m.ball(0, 0.2, 0, 0.32, st === 'rural' ? 0x9a5a34 : 0xb5803f, { ry: 0.21 }); break
    case 'planter': m.shadow(0, 0, w + 0.3, 0.9, 0.4); m.box(0, 0, 0, w, 0.62, 0.42, 0x6b3f28, { tex: 'panel', uv: 'fit' }); m.box(0, 0.62, 0, w, 0.04, 0.46, 0x4d2c1c); for (let k = 0; k <= 4; k++) m.box(-w / 2 + 0.03 + (k * (w - 0.06)) / 4, 0.66, 0, 0.04, 0.5, 0.04, T.frame); m.pane([[-w / 2, 0.66, 0.19], [w / 2, 0.66, 0.19], [w / 2, 1.14, 0.19], [-w / 2, 1.14, 0.19]], T.glass, 0.26); for (let k = 0; k < 4; k++) for (let q = 0; q < 8; q++) m.leaf(-w / 2 + w * ((k + 0.5) / 4), 0.64, 0, q * 0.8, 0.26, 0.3, 0.06, GREENS[(q + k) % 4]); break
    case 'poster': mount(); flat(0, 1.05, 0.62, 0.9, (['poster0', 'poster1', 'poster2'] as const)[it.v ?? 0], 0x20232a); m.flag = 0; break
    case 'frames': mount(); for (let k = 0; k < (it.n ?? 1); k++) flat((k - ((it.n ?? 1) - 1) / 2) * 0.78, 1.3 + (k % 2) * 0.08, it.n === 1 ? 0.8 : 0.5, 0.6, 'frame', st === 'minimalista' ? 0xc09a6a : T.woodDark); m.flag = 0; break
    case 'wallTv': mount(); m.box(0, 1.05, 0.05, 1.5, 0.88, 0.07, 0x101218); m.quad([[-0.7, 1.09, 0.09], [0.7, 1.09, 0.09], [0.7, 1.89, 0.09], [-0.7, 1.89, 0.09]], [0, 0, 1], st === 'empresarial' ? 0xffffff : 0xffffff, { tex: st === 'empresarial' ? 'board' : 'tv', uv: 'fit', glow: true }); m.flag = 0; break
    case 'whiteboard': mount(); flat(0, 1, w, 0.95, 'board', 0xb9bec4); m.flag = 0; break
    case 'chalk': mount(); flat(0, 1.05, 1.3, 0.9, 'chalk', T.woodDark); m.flag = 0; break
    case 'cues': mount(); m.box(0, 0.55, 0.05, 0.6, 0.08, 0.1, T.woodDark); m.box(0, 1.35, 0.05, 0.6, 0.08, 0.1, T.woodDark); for (let k = 0; k < 4; k++) m.box(-0.21 + k * 0.14, 0.5, 0.1, 0.025, 1.3, 0.025, 0xd9b06a); m.flag = 0; break
    case 'clock': mount(); m.box(0, 1.8, 0.03, 0.36, 0.36, 0.05, 0xf6f3ea); m.line([0, 1.98, 0.06], [0, 2.1, 0.06]); m.line([0, 1.98, 0.06], [0.09, 1.94, 0.06]); m.flag = 0; break
    case 'sconce': mount(); m.box(0, 1.6, 0.05, 0.05, 0.2, 0.06, 0xb98d3f); m.cyl(0, 1.72, 0.12, 0.07, 0.16, 0xffe0a0, { top: 0.05, glow: true, seg: 8 }); m.pane([[-0.7, 1, 0.02], [0.7, 1, 0.02], [0.7, 2.5, 0.02], [-0.7, 2.5, 0.02]], 0xffc97a, 0.3, { tex: 'soft', uv: 'fit' }); m.flag = 0; break
  }
  void r
}
