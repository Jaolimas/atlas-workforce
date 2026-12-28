import type { CharacterAppearance } from '../../shared/types'

/**
 * Forja de personagens: cada quadro é um boneco 3D minúsculo, feito de elipsoides, cápsulas e caixas,
 * traçado por raios em projeção ortogonal e reduzido a pixel art (tons quantizados e contorno).
 * TypeScript puro: roda no navegador, nos testes e nos avatares da interface.
 */
export const FW = 60, FH = 94, PPM = 42
/** Pixel onde ficam os pés. */
export const FOOT_X = 30, FOOT_Y = 78
export const ELEV = Math.PI / 6
export const POSES = ['stand', 'walk0', 'walk1', 'walk2', 'walk3', 'type0', 'type1', 'type2', 'think', 'sofa', 'coffee0', 'coffee1', 'pool0', 'pool1', 'talk0', 'talk1', 'error', 'sleep', 'stool'] as const
export type Pose = (typeof POSES)[number]

const SKIN = [0xffdcc0, 0xf5c9a2, 0xe8b088, 0xd39a6d, 0xb87a4e, 0x96603c, 0x77482c, 0x57331f]
const HAIR = [0x2a211f, 0x4a3022, 0x6f4526, 0x9a6233, 0xd9a852, 0xf0d58c, 0xb8482a, 0x9aa0a8, 0xe8e6e2, 0x7a4fa0]
export const CLOTH = [0xe0604a, 0x3f78b8, 0x4f9a68, 0xf0b440, 0x7d5fb2, 0xe58ab0, 0x3fa3a3, 0xf2efe8, 0x343a47, 0xb5713f, 0x8fb04a, 0xd98a4a, 0x5a7fd0, 0xa33f55, 0x8c98a6, 0x2f5a52]
const PANTS = [0x2f3a52, 0x3b3b44, 0x6b553f, 0x4a5a72, 0x8a7a62, 0x24262e]
const SHOES = [0x2a2422, 0xf0eee8, 0x7a4a2c, 0xc8503f, 0x3f5f8a]

type V = [number, number, number]
type M3 = [number, number, number, number, number, number, number, number, number]
/** kind 0 elipsoide, 1 caixa, 2 cápsula entre a e b. */
interface Prim { k: 0 | 1 | 2; c: V; s: V; b?: V; m?: M3; col: number; part: number; keep?: (x: number, y: number, z: number) => boolean; flat?: boolean }

const rotX = (a: number): M3 => [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)]
const mul = (m: M3, v: V): V => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

interface Rig { hip: number; lean: number; tilt: number; hands: [V, V]; feet: [V, V]; knees?: [V, V]; bob?: number; prop?: 'cup' | 'cue'; closed?: boolean; sad?: boolean; mouth?: boolean; twist?: number }
/** x direita, y cima, z frente. Mãos relativas aos ombros já inclinados são simplificadas para coordenadas absolutas. */
function rig(p: Pose): Rig {
  const sit = (o: Partial<Rig>, h = 0.5): Rig => ({ hip: h, lean: 0.06, tilt: 0, hands: [[-0.15, h + 0.25, 0.36], [0.15, h + 0.25, 0.36]], feet: [[-0.1, 0.03, 0.4], [0.1, 0.03, 0.4]], knees: [[-0.11, h, 0.36], [0.11, h, 0.36]], ...o })
  switch (p) {
    case 'stand': return { hip: 0.5, lean: 0, tilt: 0, hands: [[-0.27, 0.52, 0.03], [0.27, 0.52, 0.03]], feet: [[-0.09, 0.03, 0], [0.09, 0.03, 0]] }
    case 'walk0': return { hip: 0.5, lean: 0.05, tilt: 0, hands: [[-0.26, 0.56, 0.2], [0.26, 0.56, -0.16]], feet: [[-0.09, 0.07, -0.2], [0.09, 0.03, 0.22]] }
    case 'walk1': return { hip: 0.52, lean: 0.05, tilt: 0, hands: [[-0.27, 0.53, 0.05], [0.27, 0.53, 0]], feet: [[-0.09, 0.13, 0], [0.09, 0.03, 0.02]], bob: 0.02 }
    case 'walk2': return { hip: 0.5, lean: 0.05, tilt: 0, hands: [[-0.26, 0.56, -0.16], [0.26, 0.56, 0.2]], feet: [[-0.09, 0.03, 0.22], [0.09, 0.07, -0.2]] }
    case 'walk3': return { hip: 0.52, lean: 0.05, tilt: 0, hands: [[-0.27, 0.53, 0], [0.27, 0.53, 0.05]], feet: [[-0.09, 0.03, 0.02], [0.09, 0.13, 0]], bob: 0.02 }
    case 'type0': return sit({ hands: [[-0.13, 0.8, 0.42], [0.13, 0.77, 0.4]], lean: 0.1, tilt: 0.04 })
    case 'type1': return sit({ hands: [[-0.1, 0.77, 0.4], [0.15, 0.81, 0.43]], lean: 0.1, tilt: 0.06 })
    case 'type2': return sit({ hands: [[-0.13, 0.78, 0.4], [0.27, 0.78, 0.44]], lean: 0.04, tilt: -0.04 })
    case 'think': return sit({ hands: [[-0.16, 0.72, 0.32], [0.08, 0.98, 0.25]], lean: -0.04, tilt: 0.02 })
    case 'sofa': return sit({ hands: [[-0.27, 0.6, 0.22], [0.27, 0.6, 0.22]], lean: -0.14, tilt: 0.05 }, 0.46)
    case 'stool': return sit({ hands: [[-0.14, 0.92, 0.32], [0.16, 0.9, 0.34]], feet: [[-0.1, 0.24, 0.26], [0.1, 0.24, 0.26]], prop: 'cup' }, 0.64)
    case 'coffee0': return { hip: 0.5, lean: 0, tilt: 0, hands: [[-0.27, 0.54, 0.04], [0.13, 0.84, 0.24]], feet: [[-0.09, 0.03, 0], [0.1, 0.03, 0.05]], prop: 'cup' }
    case 'coffee1': return { hip: 0.5, lean: -0.04, tilt: -0.08, hands: [[-0.27, 0.54, 0.04], [0.07, 1.02, 0.25]], feet: [[-0.09, 0.03, 0], [0.1, 0.03, 0.05]], prop: 'cup' }
    case 'pool0': return { hip: 0.5, lean: 0.42, tilt: -0.3, hands: [[-0.1, 0.72, 0.52], [0.2, 0.78, 0]], feet: [[-0.12, 0.03, 0.12], [0.14, 0.03, -0.14]], prop: 'cue' }
    case 'pool1': return { hip: 0.5, lean: 0.42, tilt: -0.3, hands: [[-0.1, 0.72, 0.52], [0.18, 0.76, 0.14]], feet: [[-0.12, 0.03, 0.12], [0.14, 0.03, -0.14]], prop: 'cue' }
    case 'talk0': return { hip: 0.5, lean: 0, tilt: 0, hands: [[-0.22, 0.78, 0.22], [0.27, 0.54, 0.05]], feet: [[-0.09, 0.03, 0.02], [0.11, 0.03, 0]], mouth: true }
    case 'talk1': return { hip: 0.5, lean: 0.03, tilt: 0.04, hands: [[-0.26, 0.6, 0.12], [0.26, 0.86, 0.24]], feet: [[-0.09, 0.03, 0.02], [0.11, 0.03, 0]] }
    case 'error': return sit({ hands: [[-0.2, 1.12, 0.22], [0.2, 1.12, 0.22]], lean: 0.16, tilt: 0.22, sad: true })
    case 'sleep': return sit({ hands: [[-0.17, 0.74, 0.34], [0.17, 0.74, 0.34]], lean: 0.12, tilt: 0.34, closed: true })
  }
}

function build(a: CharacterAppearance, pose: Pose): { prims: Prim[]; rig: Rig; head: { c: V; m: M3 } } {
  const R = rig(pose), P: Prim[] = [], skin = SKIN[a.skin], hair = HAIR[a.hairColor], top = CLOTH[a.topColor], acc = CLOTH[a.topAccent], pants = PANTS[a.bottomColor], shoe = SHOES[a.shoes], cloth2 = CLOTH[a.accessoryColor], hatC = CLOTH[a.hatColor]
  const hip: V = [0, R.hip, 0], M = rotX(R.lean), T = (x: number, y: number, z: number): V => add(hip, mul(M, [x, y, z]))
  const cap = (p: V, q: V, r: number, col: number, part: number) => P.push({ k: 2, c: p, b: q, s: [r, r, r], col, part })
  const ell = (c: V, s: V, col: number, part: number, m = M, keep?: Prim['keep']) => P.push({ k: 0, c, s, col, part, m, keep })
  const box = (c: V, s: V, col: number, part: number, m = M, keep?: Prim['keep']) => P.push({ k: 1, c, s, col, part, m, keep })

  // Pernas
  const skirt = a.bottom === 1, shorts = a.bottom === 2, legCol = skirt || shorts ? skin : pants
  R.feet.forEach((f, i) => {
    const s = i ? 1 : -1, h: V = [s * 0.085, R.hip + 0.02, 0], ankle: V = [f[0], f[1] + 0.05, f[2]]
    const knee: V = R.knees?.[i] ?? [(h[0] + f[0]) / 2, (h[1] + f[1]) / 2 + 0.03, (h[2] + f[2]) / 2 + 0.05]
    cap(h, knee, 0.077, shorts ? pants : legCol, 1 + i); cap(knee, ankle, a.bottom === 3 ? 0.058 : 0.068, legCol, 1 + i)
    if (a.bottom === 3) cap([ankle[0], ankle[1] + 0.03, ankle[2]], [ankle[0], ankle[1] + 0.05, ankle[2]], 0.07, 0xb9c4d4, 1 + i)
    P.push({ k: 0, c: [f[0], f[1] + 0.025, f[2] + 0.045], s: [0.072, 0.055, 0.12], col: shoe, part: 3 + i })
  })
  if (skirt) R.knees ? ell([0, R.hip + 0.03, 0.17], [0.2, 0.1, 0.25], pants, 5, rotX(0)) : ell([0, R.hip - 0.02, 0], [0.2, 0.2, 0.16], pants, 5, rotX(0), (_x, y) => y > -0.12)
  // Tronco. As dez peças de cima mudam a silhueta, não só a cor.
  const suit = a.top === 3, vest = a.top === 5, open = a.top === 8, over = a.top === 9, tunic = a.top === 6, hood = a.top === 2, stripes = a.top === 4
  const inner = suit || vest ? 0xf4f1ea : open ? acc : over ? acc : top, fat = hood || a.top === 8 ? 0.018 : 0
  ell(T(0, 0.2, 0), [0.175 + fat, 0.25, 0.125 + fat], inner, 6); ell(T(0, 0.31, 0), [0.19 + fat, 0.13, 0.12 + fat], inner, 6)
  const shell = (keep: Prim['keep'], col: number) => { ell(T(0, 0.2, 0), [0.186 + fat, 0.262, 0.137 + fat], col, 7, M, keep); ell(T(0, 0.31, 0), [0.201 + fat, 0.141, 0.131 + fat], col, 7, M, keep) }
  if (suit) { shell((x, y, z) => z < 0 || Math.abs(x) > 0.025 + Math.max(0, y + 0.06) * 0.42, top); box(T(0, 0.27, 0.125), [0.022, 0.11, 0.022], acc, 8) }
  if (vest) shell((x, y, z) => z < 0 || Math.abs(x) > Math.max(0, y) * 0.5, top)
  if (open) shell((x, _y, z) => z < 0 || Math.abs(x) > 0.07, top)
  if (over) { shell((x, y, z) => y < 0.02 || (Math.abs(Math.abs(x) - 0.09) < 0.028) || (z > 0 && Math.abs(x) < 0.09 && y < 0.1), top) }
  if (stripes) for (const y of [0.1, 0.2, 0.3]) ell(T(0, y, 0), [0.192, 0.026, 0.142], acc, 6)
  if (a.top === 7) { ell(T(0, 0.33, 0), [0.2, 0.09, 0.133], acc, 6); box(T(0, 0.3, 0.115), [0.018, 0.09, 0.02], 0xf4f1ea, 6) }
  if (a.top === 1) { box(T(0, 0.23, 0.118), [0.012, 0.17, 0.02], 0xffffff, 6); for (const s of [-1, 1]) box(T(s * 0.05, 0.42, 0.085), [0.045, 0.022, 0.03], 0xffffff, 6) }
  if (hood) { ell(T(0, 0.4, -0.08), [0.16, 0.075, 0.11], top, 7); box(T(0, 0.12, 0.125), [0.1, 0.05, 0.025], acc, 7) }
  if (tunic) R.knees ? ell([0, R.hip + 0.05, 0.14], [0.21, 0.11, 0.23], top, 6, rotX(0)) : ell([0, R.hip - 0.02, 0], [0.215, 0.24, 0.17], top, 6, rotX(0), (_x, y) => y > -0.16)

  // Braços
  const sleeve = a.top === 0 || a.top === 7 || a.top === 9 ? 0.45 : a.top === 5 ? 0 : 1, armCol = vest ? 0xf4f1ea : over ? acc : top
  R.hands.forEach((h, i) => {
    const s = i ? 1 : -1, sh = T(s * 0.2, 0.34, 0), mid: V = [(sh[0] + h[0]) / 2 + s * 0.045, (sh[1] + h[1]) / 2 - 0.05, (sh[2] + h[2]) / 2 - 0.02], part = 9 + i
    cap(sh, mid, 0.062 + fat, armCol, part)
    if (sleeve === 0.45) cap(mid, h, 0.045, skin, part); else cap(mid, [mid[0] + (h[0] - mid[0]) * 0.82, mid[1] + (h[1] - mid[1]) * 0.82, mid[2] + (h[2] - mid[2]) * 0.82], 0.054 + fat, armCol, part)
    P.push({ k: 0, c: h, s: [0.055, 0.055, 0.055], col: skin, part: 11 + i })
  })
  const rh = R.hands[1], lh = R.hands[0]
  if (R.prop === 'cup') { P.push({ k: 1, c: [rh[0], rh[1] + 0.045, rh[2] + 0.05], s: [0.036, 0.05, 0.036], col: 0xfaf8f3, part: 20 }) }
  if (R.prop === 'cue') { const d: V = [lh[0] - rh[0], lh[1] - rh[1], lh[2] - rh[2]], n = Math.hypot(...d); P.push({ k: 2, c: [rh[0] - (d[0] / n) * 0.25, rh[1] - (d[1] / n) * 0.25, rh[2] - (d[2] / n) * 0.25], b: [lh[0] + (d[0] / n) * 0.4, lh[1] + (d[1] / n) * 0.4, lh[2] + (d[2] / n) * 0.4], s: [0.014, 0.014, 0.014], col: 0xe0b76c, part: 20 }) }

  // Acessórios de corpo
  if (a.accessory === 1) { ell(T(0, 0.22, -0.2), [0.15, 0.19, 0.1], cloth2, 13); ell(T(0, 0.14, -0.28), [0.1, 0.09, 0.05], cloth2, 14); for (const s of [-1, 1]) box(T(s * 0.12, 0.28, 0.1), [0.022, 0.13, 0.05], cloth2, 13) }
  if (a.accessory === 2) { ell(T(0, 0.42, 0.01), [0.14, 0.06, 0.13], cloth2, 13); box(T(0.07, 0.29, 0.135), [0.035, 0.12, 0.022], cloth2, 13) }
  if (a.accessory === 3) { box(T(-0.045, 0.33, 0.115), [0.01, 0.1, 0.022], cloth2, 13); box(T(0.045, 0.33, 0.115), [0.01, 0.1, 0.022], cloth2, 13); box(T(0, 0.19, 0.14), [0.04, 0.05, 0.015], 0xfafafa, 14) }
  if (a.accessory === 4) { shell((x, y) => Math.abs(x * 0.86 + y * 0.6 + 0.02) < 0.024, cloth2); ell(T(0.22, 0.05, 0.02), [0.05, 0.09, 0.11], cloth2, 13) }
  if (a.accessory === 6) shell((x, y) => Math.abs(Math.abs(x) - 0.095) < 0.017 && y < 0.16, cloth2)

  // Cabeça
  const H: M3 = rotX(R.lean * 0.5 + R.tilt), neck = T(0, 0.44, 0), hc: V = add(neck, mul(H, [0, 0.2, 0.015])), hd = (x: number, y: number, z: number): V => add(hc, mul(H, [x, y, z]))
  cap(T(0, 0.38, 0), neck, 0.06, skin, 15)
  ell(hc, [0.2, 0.2, 0.19], skin, 15, H); ell(hd(0, -0.075, 0.015), [0.168, 0.135, 0.165], skin, 15, H)
  for (const s of [-1, 1]) ell(hd(s * 0.198, -0.02, -0.01), [0.032, 0.048, 0.036], skin, 15, H)
  const shellH = (r: number, keep: Prim['keep'], col = hair, dy = 0.012) => ell(hd(0, dy, -0.012), [0.2 + r, 0.2 + r, 0.195 + r], col, 16, H, keep)
  const line = (h: number) => (x: number, y: number, z: number) => z < 0.02 ? y > -0.1 : y > h - Math.abs(x) * 0.1
  // Com chapéu, só ficam as partes do cabelo que aparecem por baixo dele.
  const covered = a.hat > 0 && a.hat !== 3, big = !covered
  switch (a.hairStyle) {
    case 0: break
    case 1: shellH(0.01, line(0.09)); break
    case 2: shellH(0.024, (x, y, z) => z < 0.02 ? y > -0.1 : y > 0.075 + x * 0.32); if (big) ell(hd(0.07, 0.17, 0.09), [0.13, 0.06, 0.1], hair, 16, H); break
    case 3: shellH(0.018, line(0.1)); if (big) { ell(hd(0, 0.2, 0.09), [0.13, 0.075, 0.1], hair, 16, H); ell(hd(0.03, 0.25, 0.12), [0.08, 0.05, 0.06], hair, 16, H) } break
    case 4: shellH(0.018, line(0.1)); if (big) for (const [x, y, z] of [[-0.12, 0.2, 0.06], [0, 0.25, 0.08], [0.12, 0.2, 0.06], [-0.07, 0.23, -0.07], [0.07, 0.23, -0.07], [0, 0.2, -0.15]] as V[]) cap(hd(x * 0.7, y * 0.7, z * 0.7), hd(x * 1.25, y * 1.2, z * 1.3), 0.034, hair, 16); break
    case 5: shellH(0.034, (x, y, z) => (z < 0.05 || Math.abs(x) > 0.165 ? y > -0.17 : y > 0.075)); ell(hd(0, -0.06, -0.05), [0.235, 0.15, 0.17], hair, 16, H, (x, _y, z) => z < 0.06 || Math.abs(x) > 0.18); break
    case 6: shellH(0.028, (x, y, z) => (z < 0.03 ? y > -0.2 : y > 0.09 - Math.abs(x) * 0.25)); ell(hd(0, -0.16, -0.12), [0.19, 0.26, 0.09], hair, 16, H); for (const s of [-1, 1]) cap(hd(s * 0.185, 0, 0.03), hd(s * 0.175, -0.27, 0.05), 0.04, hair, 16); break
    case 7: shellH(0.02, line(0.085)); ell(hd(0, 0.1, -0.23), [0.05, 0.05, 0.05], cloth2, 17, H); cap(hd(0, 0.09, -0.27), hd(0, -0.18, -0.3), 0.062, hair, 16); break
    case 8: shellH(0.02, line(0.085)); if (big) ell(hd(0, 0.25, -0.06), [0.095, 0.085, 0.095], hair, 16, H); else ell(hd(0, -0.04, -0.23), [0.08, 0.08, 0.07], hair, 16, H); break
    case 9: big ? ell(hd(0, 0.08, -0.03), [0.29, 0.26, 0.26], hair, 16, H, (x, y, z) => z < 0.1 || y > 0.03 || Math.abs(x) > 0.2) : ell(hd(0, -0.03, -0.04), [0.27, 0.16, 0.22], hair, 16, H, (x, _y, z) => z < 0.06 || Math.abs(x) > 0.2); break
    case 10: shellH(0.022, line(0.09)); for (let k = 0; k < 11; k++) { const t = k * 2.4, y = big ? 0.2 - (k % 3) * 0.07 : 0.02 - (k % 3) * 0.05; ell(hd(Math.cos(t) * 0.17, y, Math.sin(t) * 0.14 - 0.03), [0.062, 0.058, 0.062], hair, 16, H) } break
    case 11: shellH(0.022, line(0.075)); for (const s of [-1, 1]) { ell(hd(s * 0.23, 0.03, -0.04), [0.04, 0.04, 0.04], cloth2, 17, H); ell(hd(s * 0.275, -0.07, -0.03), [0.065, 0.12, 0.065], hair, 16, H) } break
    case 12: shellH(0.006, line(0.12)); if (big) for (let k = 0; k < 6; k++) { const t = -0.5 + k * 0.42; ell(hd(0, Math.cos(t - 0.3) * 0.23, -Math.sin(t - 0.3) * 0.21), [0.04, 0.085, 0.07], CLOTH[a.accessoryColor], 16, H) } break
    case 13: shellH(0.03, (x, y, z) => (z < 0.03 ? y > -0.2 : y > 0.06 - x * 0.35)); for (let k = 0; k < 4; k++) ell(hd(0.2 - (k % 2) * 0.02, -0.02 - k * 0.075, 0.03), [0.06, 0.055, 0.075], hair, 16, H); ell(hd(-0.02, -0.12, -0.13), [0.18, 0.2, 0.085], hair, 16, H); break
    case 14: shellH(0.02, line(0.085)); for (const s of [-1, 1]) for (let k = 0; k < 4; k++) ell(hd(s * (0.17 - k * 0.012), -0.1 - k * 0.075, 0.09), [0.043, 0.045, 0.043], k === 3 ? cloth2 : hair, 16, H); break
    case 15: shellH(0.004, line(0.06)); if (big) box(hd(0, 0.2, 0.01), [0.165, 0.07, 0.16], hair, 16, H); break
  }
  if (a.accessory === 5 && a.hat === 0) { ell(hd(0.15, 0.16, 0.06), [0.055, 0.04, 0.035], cloth2, 17, H); ell(hd(0.21, 0.12, 0.05), [0.04, 0.05, 0.035], cloth2, 17, H) }
  if (a.accessory === 5 && a.hat > 0) for (const s of [-1, 1]) ell(hd(s * 0.215, -0.09, 0), [0.022, 0.03, 0.022], 0xf2c14e, 17, H)
  switch (a.hat) {
    case 1: ell(hd(0, 0.03, -0.012), [0.226, 0.226, 0.22], hatC, 18, H, (_x, y) => y > 0.04); box(hd(0, 0.075, 0.24), [0.14, 0.014, 0.1], hatC, 19, H); break
    case 2: ell(hd(0, 0.03, -0.012), [0.23, 0.24, 0.225], hatC, 18, H, (_x, y) => y > 0.02); ell(hd(0, 0.075, -0.01), [0.24, 0.04, 0.232], cloth2, 19, H); ell(hd(0, 0.28, -0.01), [0.055, 0.055, 0.055], cloth2, 19, H); break
    case 3: ell(hd(0, 0.0, -0.01), [0.245, 0.25, 0.05], 0x30343e, 18, H, (_x, y) => y > 0.05); for (const s of [-1, 1]) ell(hd(s * 0.225, -0.01, -0.005), [0.045, 0.078, 0.07], hatC, 19, H); break
    case 4: ell(hd(-0.03, 0.17, -0.02), [0.245, 0.085, 0.235], hatC, 18, H); ell(hd(-0.03, 0.26, -0.02), [0.02, 0.03, 0.02], hatC, 18, H); break
    case 5: ell(hd(0, 0.05, -0.01), [0.225, 0.2, 0.22], hatC, 18, H, (_x, y) => y > 0.04); ell(hd(0, 0.09, 0), [0.3, 0.035, 0.295], hatC, 19, H); break
  }
  // Barba e bigode
  if (a.facial === 1) ell(hd(0, -0.078, 0.017), [0.171, 0.138, 0.168], mix(skin, hair, 0.35), 15, H, (x, y, z) => z > -0.02 && y < 0.02 - (Math.abs(x) < 0.07 ? 0.04 : 0))
  if (a.facial === 2) { ell(hd(0, -0.085, 0.02), [0.182, 0.155, 0.178], hair, 16, H, (x, y, z) => z > -0.03 && y < (Math.abs(x) < 0.075 ? -0.045 : 0.05)); }
  if (a.facial === 3) ell(hd(0, -0.075, 0.18), [0.082, 0.026, 0.03], hair, 16, H)
  if (a.facial === 4) ell(hd(0, -0.165, 0.13), [0.06, 0.055, 0.05], hair, 16, H)
  return { prims: P, rig: R, head: { c: hc, m: H } }
}
const mix = (a: number, b: number, t: number) => { let o = 0; for (const s of [16, 8, 0]) o |= Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s; return o }

const L: V = (() => { const v: V = [-0.5, 0.72, 0.48], n = Math.hypot(...v); return [v[0] / n, v[1] / n, v[2] / n] })()
const depth = new Float32Array(FW * FH), part = new Int16Array(FW * FH), tone = new Float32Array(FW * FH), color = new Int32Array(FW * FH)

/** Desenha um quadro. dir 0 = de frente para a câmera; cada passo gira 45°. */
export function forge(a: CharacterAppearance, pose: Pose, dir: number, out = new Uint8Array(FW * FH * 4), offset = 0, stride = FW * 4, elev = ELEV): Uint8Array {
  const { prims, rig: R, head } = build(a, pose), yaw = (dir * Math.PI) / 4, cy = Math.cos(yaw), sy = Math.sin(yaw), ce = Math.cos(elev), se = Math.sin(elev)
  // Personagem -> câmera: gira em y e inclina pela elevação. z da câmera aponta para o observador.
  const V3: M3 = [cy, 0, sy, sy * se, ce, -cy * se, -sy * ce, se, cy * ce]
  depth.fill(-1e9); part.fill(-1)
  for (const p of prims) {
    const c = mul(V3, p.c)
    if (p.k === 2) {
      const b = mul(V3, p.b!), r = p.s[0], x0 = Math.min(c[0], b[0]) - r, x1 = Math.max(c[0], b[0]) + r, y0 = Math.min(c[1], b[1]) - r, y1 = Math.max(c[1], b[1]) + r, ba: V = [b[0] - c[0], b[1] - c[1], b[2] - c[2]], bb = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2
      span(x0, x1, y0, y1, (x, y, i) => {
        // Cápsula: cilindro primeiro, depois as pontas.
        const ox = x - c[0], oy = y - c[1], oz = 10 - c[2], bd = -ba[2], oa = ox * ba[0] + oy * ba[1] + oz * ba[2], oo = ox * ox + oy * oy + oz * oz, od = -oz, A = bb - bd * bd
        let t = Infinity
        if (A > 1e-9) { const B = bb * od - oa * bd, C = bb * oo - oa * oa - r * r * bb, h = B * B - A * C; if (h >= 0) { const q = (-B - Math.sqrt(h)) / A, f = oa + q * bd; if (f > 0 && f < bb) t = q } }
        for (const e of [c, b]) { const ex = x - e[0], ey = y - e[1], h = r * r - ex * ex - ey * ey; if (h >= 0) t = Math.min(t, 10 - e[2] - Math.sqrt(h)) }
        if (t === Infinity) return
        const z = 10 - t; if (z <= depth[i]) return
        const f = Math.max(0, Math.min(1, ((x - c[0]) * ba[0] + (y - c[1]) * ba[1] + (z - c[2]) * ba[2]) / (bb || 1)))
        hit(i, z, (x - c[0] - ba[0] * f) / r, (y - c[1] - ba[1] * f) / r, (z - c[2] - ba[2] * f) / r, p)
      }); continue
    }
    // Eixos do objeto em coordenadas da câmera.
    const m = p.m ?? [1, 0, 0, 0, 1, 0, 0, 0, 1], X = mul(V3, [m[0], m[3], m[6]]), Y = mul(V3, [m[1], m[4], m[7]]), Z = mul(V3, [m[2], m[5], m[8]]), [sx, syy, sz] = p.s
    const ex = p.k ? Math.abs(X[0]) * sx + Math.abs(Y[0]) * syy + Math.abs(Z[0]) * sz : Math.hypot(X[0] * sx, Y[0] * syy, Z[0] * sz), ey = p.k ? Math.abs(X[1]) * sx + Math.abs(Y[1]) * syy + Math.abs(Z[1]) * sz : Math.hypot(X[1] * sx, Y[1] * syy, Z[1] * sz)
    span(c[0] - ex, c[0] + ex, c[1] - ey, c[1] + ey, (x, y, i) => {
      const o: V = [x - c[0], y - c[1], 10 - c[2]], ol: V = [dot(o, X), dot(o, Y), dot(o, Z)], dl: V = [-X[2], -Y[2], -Z[2]]
      const test = (t: number) => { const l: V = [ol[0] + dl[0] * t, ol[1] + dl[1] * t, ol[2] + dl[2] * t]; return !p.keep || p.keep(l[0], l[1], l[2]) ? l : null }
      if (p.k === 0) {
        const u: V = [ol[0] / sx, ol[1] / syy, ol[2] / sz], v: V = [dl[0] / sx, dl[1] / syy, dl[2] / sz], A = dot(v, v), B = dot(u, v), C = dot(u, u) - 1, h = B * B - A * C
        if (h < 0) return
        const q = Math.sqrt(h); let t = (-B - q) / A, l = test(t), inner = 1
        if (!l && p.keep) { t = (-B + q) / A; l = test(t); inner = -1 }
        const z = 10 - t; if (!l || z <= depth[i]) return
        let n: V = [l[0] / sx / sx, l[1] / syy / syy, l[2] / sz / sz]; const k = inner / Math.hypot(...n); n = [n[0] * k, n[1] * k, n[2] * k]
        hit(i, z, n[0] * X[0] + n[1] * Y[0] + n[2] * Z[0], n[0] * X[1] + n[1] * Y[1] + n[2] * Z[1], n[0] * X[2] + n[1] * Y[2] + n[2] * Z[2], p)
      } else {
        let t0 = -Infinity, t1 = Infinity, ax = 0
        for (let k = 0; k < 3; k++) { if (Math.abs(dl[k]) < 1e-9) { if (Math.abs(ol[k]) > p.s[k]) return; continue } const a1 = (-p.s[k] - ol[k]) / dl[k], a2 = (p.s[k] - ol[k]) / dl[k], lo = Math.min(a1, a2); if (lo > t0) { t0 = lo; ax = k } t1 = Math.min(t1, Math.max(a1, a2)) }
        if (t0 > t1) return
        const z = 10 - t0; if (z <= depth[i] || !test(t0)) return
        const E = [X, Y, Z][ax], g = dl[ax] < 0 ? 1 : -1; hit(i, z, E[0] * g, E[1] * g, E[2] * g, p)
      }
    })
  }
  // Rosto
  const hx = (x: number, y: number, z: number): V => mul(V3, add(head.c, mul(head.m, [x, y, z]))), face = mul(V3, mul(head.m, [0, 0, 1]))
  const stamp = (x: number, y: number, z: number, w: number, h: number, c: number) => {
    const p = hx(x, y, z), px = Math.round(FOOT_X + p[0] * PPM - w / 2), py = Math.round(FOOT_Y - p[1] * PPM - h / 2)
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const X = px + i, Y = py + j, k = Y * FW + X; if (X < 0 || Y < 0 || X >= FW || Y >= FH || part[k] < 0 || depth[k] > p[2] + 0.045) continue; color[k] = c; tone[k] = 2; part[k] = 30 }
  }
  if (face[2] > -0.05) {
    const eye = a.skin > 5 ? 0x140e10 : 0x241a1e
    for (const s of [-1, 1]) {
      // Um olho some quando a cabeça já virou demais para aquele lado.
      const n = mul(V3, mul(head.m, [s * 0.45, 0, 0.9])); if (n[2] < 0.12) continue
      if (a.glasses === 3) { stamp(s * 0.078, -0.025, 0.185, 5, 4, 0x1b1d24); continue }
      if (R.closed) stamp(s * 0.075, -0.035, 0.18, 3, 1, eye)
      else { stamp(s * 0.075, -0.03, 0.18, 2, R.sad ? 2 : 3, eye); if (R.sad) stamp(s * 0.08, 0.03, 0.18, 3, 1, mix(HAIR[a.hairColor], 0x201818, 0.4)) }
      if (a.glasses) { const g = a.glasses === 1 ? 0x22242c : 0xc99a3f; for (const [dx, dy, w, h] of [[0, 0.052, 5, 1], [0, -0.052, 5, 1], [-0.052, 0, 1, 4], [0.052, 0, 1, 4]]) stamp(s * 0.078 + dx, -0.028 + dy, 0.18, w, h, g) }
    }
    if (a.glasses && face[2] > 0.4) stamp(0, -0.02, 0.2, 2, 1, a.glasses === 2 ? 0xc99a3f : 0x22242c)
    if (face[2] > 0.25 && a.facial !== 2) stamp(0, -0.12, 0.17, R.mouth ? 3 : R.sad ? 3 : 3, R.mouth ? 2 : 1, R.sad ? 0x5a2a2a : mix(SKIN[a.skin], 0x7a2f2a, 0.62))
  }
  // Quantização, contorno externo e linhas internas onde a profundidade salta.
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const i = y * FW + x, o = offset + y * stride + x * 4, solid = part[i] >= 0, at = (dx: number, dy: number) => { const X = x + dx, Y = y + dy; return X < 0 || Y < 0 || X >= FW || Y >= FH ? -1 : Y * FW + X }
    if (!solid) { let edge = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = at(dx, dy); if (k >= 0 && part[k] >= 0) edge = true } out[o] = 26; out[o + 1] = 20; out[o + 2] = 26; out[o + 3] = edge ? 255 : 0; continue }
    let k = tone[i] >= 2 ? 1 : tone[i] > 0.62 ? 1.08 : tone[i] > 0.22 ? 0.93 : 0.74
    if (tone[i] < 2) for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) { const q = at(dx, dy); if (q >= 0 && part[q] >= 0 && part[q] !== part[i] && part[q] < 30 && depth[q] > depth[i] + 0.035) { k = 0.5; break } }
    const c = color[i], cool = k < 0.8 ? 1.06 : 1
    out[o] = Math.min(255, ((c >> 16) & 255) * k); out[o + 1] = Math.min(255, ((c >> 8) & 255) * k); out[o + 2] = Math.min(255, (c & 255) * k * cool); out[o + 3] = 255
  }
  return out
}
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
function hit(i: number, z: number, nx: number, ny: number, nz: number, p: Prim) { depth[i] = z; part[i] = p.part; color[i] = p.col; tone[i] = Math.min(1.5, nx * L[0] + ny * L[1] + nz * L[2]) }
function span(x0: number, x1: number, y0: number, y1: number, fn: (x: number, y: number, i: number) => void) {
  const a = Math.max(0, Math.floor(FOOT_X + x0 * PPM)), b = Math.min(FW - 1, Math.ceil(FOOT_X + x1 * PPM)), c = Math.max(0, Math.floor(FOOT_Y - y1 * PPM)), d = Math.min(FH - 1, Math.ceil(FOOT_Y - y0 * PPM))
  for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) fn((i + 0.5 - FOOT_X) / PPM, (FOOT_Y - j - 0.5) / PPM, j * FW + i)
}
