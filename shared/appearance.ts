import type { CharacterAppearance } from './types'

/** Quantidade de opções por traço. O desenho de cada uma vive em src/engine/forge.ts. */
export const TRAITS = { skin: 8, hairStyle: 16, hairColor: 10, hat: 6, facial: 5, glasses: 4, top: 10, bottom: 4, accessory: 7, clothColor: 16, shoes: 5 } as const

/** PRNG pequeno e determinístico (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export function hashId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

export function appearanceFromSeed(seed: number): CharacterAppearance {
  const r = rng(seed), pick = (n: number) => Math.floor(r() * n)
  const rare = (chance: number, n: number) => (r() < chance ? 1 + pick(n - 1) : 0)
  const topColor = pick(TRAITS.clothColor)
  return {
    seed,
    skin: pick(TRAITS.skin), hairStyle: pick(TRAITS.hairStyle), hairColor: pick(TRAITS.hairColor),
    hat: rare(0.22, TRAITS.hat), hatColor: pick(TRAITS.clothColor),
    facial: rare(0.3, TRAITS.facial), glasses: rare(0.36, TRAITS.glasses),
    top: pick(TRAITS.top), topColor, topAccent: (topColor + 3 + pick(TRAITS.clothColor - 6)) % TRAITS.clothColor,
    bottom: pick(TRAITS.bottom), bottomColor: pick(6), shoes: pick(TRAITS.shoes),
    accessory: rare(0.5, TRAITS.accessory), accessoryColor: pick(TRAITS.clothColor),
  }
}

/**
 * Diferença estrutural entre dois personagens. Cores de roupa valem zero de propósito:
 * trocar só a cor da camisa não torna ninguém diferente (seção 10.1).
 */
export function appearanceDistance(a: CharacterAppearance, b: CharacterAppearance): number {
  let d = 0
  if (a.hat !== b.hat) d += 3
  // Chapéu cobre parte do cabelo, então o corte pesa menos quando os dois usam o mesmo.
  if (a.hairStyle !== b.hairStyle) d += a.hat && a.hat === b.hat ? 1.5 : 3
  if (a.facial !== b.facial) d += 2
  if (a.glasses !== b.glasses) d += 2
  if (a.top !== b.top) d += 2
  if (a.hairColor !== b.hairColor) d += 1.5
  if (Math.abs(a.skin - b.skin) > 1) d += 1.5
  if (a.accessory !== b.accessory) d += 1.5
  if (a.bottom !== b.bottom) d += 1
  return d
}
export const MIN_DISTANCE = 6

/** Semente estável por ID; em caso de semelhança, sonda sementes derivadas até o personagem ser distinto de todos. */
export function assignSeeds(ids: string[], taken: number[] = []): Map<string, number> {
  const used = taken.map(appearanceFromSeed)
  const out = new Map<string, number>()
  for (const id of ids) {
    let best = { seed: 0, d: -1 }
    for (let k = 0; k < 400; k++) {
      const seed = hashId(k ? `${id}#${k}` : id)
      const ap = appearanceFromSeed(seed)
      let d = Infinity
      for (const u of used) { d = Math.min(d, appearanceDistance(ap, u)); if (d < MIN_DISTANCE && d <= best.d) break }
      if (d > best.d) best = { seed, d }
      if (d >= MIN_DISTANCE) break
    }
    out.set(id, best.seed)
    used.push(appearanceFromSeed(best.seed))
  }
  return out
}
