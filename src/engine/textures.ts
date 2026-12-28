import { rng } from '../../shared/appearance'

/** Texturas em pixel art geradas por código: nada é baixado nem copiado. Uma camada por padrão, tudo em um único array de texturas. */
export const LAYERS = ['white', 'concrete', 'oak', 'herringbone', 'rustic', 'tile', 'brick', 'panel', 'plaster', 'soft', 'edge', 'night', 'day', 'country', 'books', 'board', 'poster0', 'poster1', 'poster2', 'frame', 'chalk', 'tv', 'marble', 'leather', 'rug'] as const
export type Tex = (typeof LAYERS)[number]
export const layerOf = Object.fromEntries(LAYERS.map((n, i) => [n, i])) as Record<Tex, number>
export const TEX = 128
/** Metros cobertos por uma repetição da textura. */
export const SPAN: Partial<Record<Tex, number>> = { concrete: 4, oak: 2.4, herringbone: 1.6, rustic: 2.6, tile: 1.8, brick: 1.6, panel: 1.5, plaster: 3, marble: 1.6, leather: 0.6, rug: 1 }

type RGB = [number, number, number]
const hex = (h: number): RGB => [(h >> 16) & 255, (h >> 8) & 255, h & 255]
export function buildTextures(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(TEX * TEX * 4 * LAYERS.length)
  LAYERS.forEach((name, layer) => {
    const base = layer * TEX * TEX * 4, r = rng(layer * 7919 + 13)
    const put = (x: number, y: number, c: RGB, k = 1, a = 255) => {
      if (x < 0 || y < 0 || x >= TEX || y >= TEX) return
      const o = base + (y * TEX + x) * 4
      out[o] = Math.min(255, c[0] * k); out[o + 1] = Math.min(255, c[1] * k); out[o + 2] = Math.min(255, c[2] * k); out[o + 3] = a
    }
    const fill = (fn: (x: number, y: number) => [RGB, number, number?]) => { for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) { const [c, k, a] = fn(x, y); put(x, y, c, k, a ?? 255) } }
    const rect = (x: number, y: number, w: number, h: number, c: number, k = 1) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, hex(c), k) }
    /** Ruído de valor em blocos, contínuo nas bordas. */
    const noise = (cell: number) => { const n = Math.ceil(TEX / cell), g = Array.from({ length: n * n }, r); return (x: number, y: number) => { const fx = x / cell, fy = y / cell, a = Math.floor(fx), b = Math.floor(fy), u = fx - a, v = fy - b, q = (i: number, j: number) => g[((j + n) % n) * n + ((i + n) % n)]; return (q(a, b) * (1 - u) + q(a + 1, b) * u) * (1 - v) + (q(a, b + 1) * (1 - u) + q(a + 1, b + 1) * u) * v } }
    const planks = (rows: number, cols: number[], len: number, gap: number, grain: number) => {
      const h = TEX / rows, off = cols.map(() => 0), tone = Array.from({ length: 64 }, () => 0.9 + r() * 0.16), g = noise(4)
      fill((x, y) => {
        const row = Math.floor(y / h), sh = (row * 53) % TEX, k = Math.floor(((x + sh) % TEX) / len), t = tone[(row * 7 + k * 3) % 64]
        const seam = y % h < 1 || (x + sh) % len < 1
        return [hex(cols[(row * 3 + k * 5) % off.length]), seam ? gap : t * (1 - grain * (g(x * 0.35, y * 3) > 0.62 ? 1 : 0))]
      })
    }
    switch (name) {
      case 'white': fill(() => [[255, 255, 255], 1]); break
      case 'concrete': { const a = noise(32), b = noise(8); fill((x, y) => [hex(0xc9c0b2), (x % 64 < 1 || y % 64 < 1 ? 0.93 : 0.95) + Math.round((a(x, y) * 0.7 + b(x, y) * 0.3 - 0.5) * 5) * 0.025]); break }
      case 'plaster': { const a = noise(16), b = noise(4); fill((x, y) => [[255, 255, 255], 0.95 + Math.round((a(x, y) * 0.6 + b(x, y) * 0.4) * 4) * 0.014]); break }
      case 'oak': planks(12, [0xe6c89c, 0xdfbf90, 0xead0a8, 0xe2c396], 64, 0.86, 0.035); break
      case 'rustic': planks(10, [0x9a6a42, 0x8b5d38, 0xa4744a, 0x93633d], 64, 0.62, 0.09); break
      case 'herringbone': {
        // Espinha de peixe: blocos 2:1 alternando a direção.
        const L = 32, W = 8, tones = [0x6d4630, 0x62402b, 0x784e35, 0x5a3926]
        fill((x, y) => {
          const a = x + y, b = x - y + TEX * 4, side = Math.floor(x / 16) % 2, u = side ? a : b, v = side ? b : a
          const across = ((u % L) + L) % L, plank = Math.floor((side ? y + x : y - x + TEX * 4) / W)
          const edge = ((side ? y + x : y - x + TEX * 4) % W) < 1 || x % 16 === 0
          return [hex(tones[(plank * 5 + side * 3) % 4]), edge ? 0.72 : 0.97 + ((across + v) % 7 === 0 ? -0.05 : 0.03)]
        }); break
      }
      case 'tile': { const a = noise(16); fill((x, y) => [hex((Math.floor(x / 32) + Math.floor(y / 32)) % 2 ? 0xd3c8b6 : 0xc8bca8), x % 32 < 1 || y % 32 < 1 ? 0.84 : 0.96 + a(x, y) * 0.07]); break }
      case 'brick': { const c = [0xa4553c, 0x94492f, 0xb0634a, 0x8a4430], t = Array.from({ length: 97 }, r); fill((x, y) => { const row = Math.floor(y / 8), sx = (x + (row % 2) * 8) % TEX, k = Math.floor(sx / 16); return y % 8 < 1 || sx % 16 < 1 ? [hex(0xb3a391), 0.86] : [hex(c[Math.floor(t[(row * 17 + k * 5) % 97] * 4)]), y % 8 === 1 ? 1.1 : 1] }); break }
      case 'panel': fill((x, y) => { const px = x % 64, py = y % 128, inX = px > 8 && px < 56, inY = (py > 10 && py < 52) || (py > 62 && py < 118), e = inX && inY && (px === 9 || py === 11 || py === 63), s = inX && inY && (px === 55 || py === 51 || py === 117); return [hex(0x6b3f28), px < 1 ? 0.6 : e ? 0.62 : s ? 1.3 : inX && inY ? 1.06 + ((x * 3 + Math.floor(y / 9)) % 11 === 0 ? -0.06 : 0) : 0.92] }); break
      case 'soft': fill((x, y) => { const f = (v: number) => { const d = Math.min(v + 0.5, TEX - v - 0.5) / 30; return d >= 1 ? 1 : d * d * (3 - 2 * d) }; return [[255, 255, 255], 1, 255 * f(x) * f(y)] }); break
      case 'edge': fill((_x, y) => [[255, 255, 255], 1, 255 * (1 - y / (TEX - 1)) ** 2]); break
      case 'night': {
        fill((_x, y) => [hex(0x24405c), 0.75 + (y / TEX) * 0.5])
        for (let b = 0, x = 0; x < TEX; b++) { const w = 10 + Math.floor(r() * 14), h = 40 + Math.floor(r() * 74), k = 0.55 + r() * 0.3; rect(x, 0, w, h, 0x2f5270, k); for (let j = 4; j < h - 4; j += 6) for (let i = 2; i < w - 3; i += 5) if (r() < 0.42) rect(x + i, j, 2, 3, r() < 0.5 ? 0x9fd6e8 : 0xe8c98a, 0.85); x += w + 1 } break
      }
      case 'day': case 'country': {
        const a = noise(16), hill = (x: number, s: number) => Math.sin(((x + s) / TEX) * Math.PI * 4) * 7
        fill((x, y) => { const g1 = 40 + hill(x, 9), g2 = 26 + hill(x, 60); if (y < g2) return [hex(name === 'day' ? 0xa9c79a : 0x7fa257), 0.95 + Math.round(a(x, y) * 3) * 0.06]; if (y < g1) return [hex(name === 'day' ? 0xc4dabd : 0xa3bd72), 1]; return [hex(0xcfe6ee), 0.98 + (a(x, y * 2) > 0.6 ? 0.07 : 0)] }); break
      }
      case 'books': { fill(() => [hex(0x3a2a20), 1]); for (let s = 0; s < 4; s++) for (let x = 3; x < 124;) { const w = 3 + Math.floor(r() * 4), h = 18 + Math.floor(r() * 9); if (r() < 0.9) { rect(x, s * 32 + 3, w, h, [0x8c3b33, 0x2f5d73, 0xc79a4b, 0x4f6b46, 0xd8cdb8, 0x59446b][Math.floor(r() * 6)]); rect(x, s * 32 + 14, w, 2, 0xe8dcc0, 0.9) } x += w + (r() < 0.1 ? 8 : 1) } break }
      case 'board': { fill((x, y) => [hex(0xf4f4f1), y < 3 || x < 3 || x > 124 || y > 124 ? 0.7 : 1]); const ln = (x: number, y: number, w: number, c: number) => rect(x, y, w, 3, c); for (let j = 0; j < 5; j++) ln(12, 104 - j * 12, 24 + Math.floor(r() * 30), 0x4a5a70); rect(76, 34, 8, 24, 0x5a9ad0); rect(88, 34, 8, 40, 0xe08a4f); rect(100, 34, 8, 54, 0x6db58a); rect(72, 31, 42, 2, 0x4a5a70); break }
      case 'chalk': { const a = noise(16); fill((x, y) => [x < 5 || y < 5 || x > 122 || y > 122 ? hex(0x8a5a32) : hex(0x2f3b36), 0.95 + a(x, y) * 0.12]); for (let j = 0; j < 4; j++) rect(16, 96 - j * 18, 30 + Math.floor(r() * 50), 2, 0xd8ddd6); rect(84, 24, 26, 2, 0xe6c88a); rect(84, 24, 2, 30, 0xe6c88a); break }
      case 'poster0': fill((x, y) => { const d = Math.hypot(x - 64, y - 74); return d < 26 ? [hex(0xffd08a), 1] : d < 40 ? [hex(0xf08a5a), 1] : y < 44 ? [hex(0x7a2f6a), y % 8 < 2 ? 1.4 : 1] : [hex(0xe0563f), 1] }); break
      case 'poster1': fill((x, y) => { const v = Math.sin(x * 0.07) * 18 + Math.cos(x * 0.13) * 8; return y > 78 + v ? [hex(0x2b2f77), 1] : y > 56 + v ? [hex(0x6b46b8), 1] : y > 34 + v ? [hex(0xe05fa4), 1] : [hex(0xf7b267), 1] }); break
      case 'poster2': fill((x, y) => [hex([0xe9e3d6, 0xd9684a, 0x33505e][(Math.floor(x / 43) + Math.floor(y / 43)) % 3]), 1]); break
      case 'frame': fill((x, y) => x > 22 && x < 106 && y > 22 && y < 106 ? (y > 88 - Math.abs(x - 58) * 0.7 ? [hex(0xb9cfd2), 1] : [hex(0x7f9a86), y % 9 < 2 ? 0.9 : 1]) : [hex(0xf3efe6), 1]); break
      case 'tv': fill((x, y) => [hex(0x171b22), x + y > 150 && x + y < 190 ? 1.5 : 1]); break
      case 'marble': { const a = noise(16); fill((x, y) => [hex(0xe9e4da), Math.abs(a(x, y) - 0.5) < 0.04 ? 0.88 : 1]); break }
      case 'leather': fill((x, y) => { const u = (x + y) % 32, v = (x - y + 256) % 32, b = u < 3 && v < 3; return [[255, 255, 255], b ? 0.6 : u < 2 || v < 2 ? 0.82 : 1] }); break
      case 'rug': fill((x, y) => [[255, 255, 255], (Math.floor(x / 8) + Math.floor(y / 8)) % 2 ? 0.93 : 1]); break
    }
  })
  return out
}
