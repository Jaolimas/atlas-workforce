import { layerOf, SPAN, type Tex } from './textures'

/** Acumula um andar inteiro em três buffers: opaco, contornos e transparente. Um andar = no máximo três desenhos. */
export interface Opts { tex?: Tex; uv?: 'world' | 'fit'; glow?: boolean; line?: boolean; flag?: Flag; faces?: string }
/** 1 = preso à parede do eixo x, 2 = à do eixo z. Some quando a câmera passa para trás dela. */
export type Flag = 0 | 1 | 2
class Buffer {
  pos: number[] = []; col: number[] = []; uvl: number[] = []; idx: number[] = []
  vert(x: number, y: number, z: number, c: number, k: number, a: number, u: number, v: number, code: number) {
    this.pos.push(x, y, z); this.col.push(Math.min(255, ((c >> 16) & 255) * k), Math.min(255, ((c >> 8) & 255) * k), Math.min(255, (c & 255) * k), a); this.uvl.push(u, v, code)
    return this.pos.length / 3 - 1
  }
}
const SHADE = { px: 0.82, nx: 0.76, pz: 0.93, nz: 0.72, py: 1.04, ny: 0.5 }
export const shade = (x: number, y: number, z: number) => x * x * (x > 0 ? SHADE.px : SHADE.nx) + y * y * (y > 0 ? SHADE.py : SHADE.ny) + z * z * (z > 0 ? SHADE.pz : SHADE.nz)

export class Mesher {
  solid = new Buffer(); lines = new Buffer(); clear = new Buffer()
  private ox = 0; private oy = 0; private oz = 0; private c = 1; private s = 0
  flag: Flag = 0
  constructor(private ink: number) {}
  at(x: number, z: number, yaw = 0, y = 0) { this.ox = x; this.oy = y; this.oz = z; this.c = Math.cos(yaw); this.s = Math.sin(yaw); return this }
  private X(x: number, z: number) { return this.ox + x * this.c + z * this.s }
  private Z(x: number, z: number) { return this.oz - x * this.s + z * this.c }
  private code(o: Opts) { return layerOf[o.tex ?? 'white'] + 32 * (o.flag ?? this.flag) + (o.glow ? 128 : 0) }

  /** Quatro cantos em sentido anti-horário vistos de fora; UV de 0 a 1 ou em metros. */
  quad(p: [number, number, number][], n: [number, number, number], color: number, o: Opts & { size?: [number, number]; alpha?: number } = {}, buf = this.solid) {
    const wx = n[0] * this.c + n[2] * this.s, wz = -n[0] * this.s + n[2] * this.c, k = o.glow || buf === this.clear ? 1 : shade(wx, n[1], wz), code = this.code(o)
    const span = o.uv === 'fit' || !o.tex ? 1 : SPAN[o.tex] ?? 1, [su, sv] = o.uv === 'fit' || !o.size ? [1, 1] : [o.size[0] / span, o.size[1] / span]
    const uv = [[0, 0], [su, 0], [su, sv], [0, sv]], a = Math.round((o.alpha ?? 1) * 255)
    const v = p.map(([x, y, z], i) => buf.vert(this.X(x, z), this.oy + y, this.Z(x, z), color, k, a, uv[i][0], uv[i][1], code))
    buf.idx.push(v[0], v[1], v[2], v[0], v[2], v[3])
  }
  line(a: [number, number, number], b: [number, number, number], o: Opts = {}) {
    const code = this.code({ flag: o.flag })
    for (const p of [a, b]) this.lines.vert(this.X(p[0], p[2]), this.oy + p[1], this.Z(p[0], p[2]), this.ink, 1, 255, 0, 0, code)
  }
  /** Caixa com base em y. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, o: Opts = {}) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2, t = y + h, f = o.faces ?? 'xXzZY'
    if (f.includes('Y')) this.quad([[a, t, e], [b, t, e], [b, t, c], [a, t, c]], [0, 1, 0], color, { ...o, size: [w, d] })
    if (f.includes('Z')) this.quad([[a, y, e], [b, y, e], [b, t, e], [a, t, e]], [0, 0, 1], color, { ...o, size: [w, h] })
    if (f.includes('z')) this.quad([[b, y, c], [a, y, c], [a, t, c], [b, t, c]], [0, 0, -1], color, { ...o, size: [w, h] })
    if (f.includes('X')) this.quad([[b, y, e], [b, y, c], [b, t, c], [b, t, e]], [1, 0, 0], color, { ...o, size: [d, h] })
    if (f.includes('x')) this.quad([[a, y, c], [a, y, e], [a, t, e], [a, t, c]], [-1, 0, 0], color, { ...o, size: [d, h] })
    if (o.line === false) return
    const P: [number, number, number][] = [[a, y, c], [b, y, c], [b, y, e], [a, y, e], [a, t, c], [b, t, c], [b, t, e], [a, t, e]]
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]]) this.line(P[i], P[j], o)
  }
  /** Cilindro ou cone truncado vertical. */
  cyl(x: number, y: number, z: number, r: number, h: number, color: number, o: Opts & { top?: number; seg?: number } = {}) {
    const n = o.seg ?? 10, r1 = o.top ?? r, code = this.code(o)
    const p = (i: number, R: number, Y: number): [number, number, number] => [x + Math.cos((i / n) * 6.2832) * R, Y, z + Math.sin((i / n) * 6.2832) * R]
    for (let i = 0; i < n; i++) {
      const m = ((i + 0.5) / n) * 6.2832
      this.quad([p(i + 1, r, y), p(i, r, y), p(i, r1, y + h), p(i + 1, r1, y + h)], [Math.cos(m), 0, Math.sin(m)], color, o)
      if (o.line !== false) { this.line(p(i, r1, y + h), p(i + 1, r1, y + h), o); this.line(p(i, r, y), p(i + 1, r, y), o) }
    }
    if (r1 > 0) { const k = o.glow ? 1 : SHADE.py, c = this.solid.vert(this.X(x, z), this.oy + y + h, this.Z(x, z), color, k, 255, 0, 0, code), ring = Array.from({ length: n }, (_, i) => { const q = p(i, r1, y + h); return this.solid.vert(this.X(q[0], q[2]), this.oy + q[1], this.Z(q[0], q[2]), color, k, 255, 0, 0, code) }); for (let i = 0; i < n; i++) this.solid.idx.push(c, ring[(i + 1) % n], ring[i]) }
  }
  ball(x: number, y: number, z: number, r: number, color: number, o: Opts & { ry?: number } = {}) {
    const n = 10, m = 6, ry = o.ry ?? r, code = this.code(o), g: number[][] = []
    for (let j = 0; j <= m; j++) { const t = (j / m) * Math.PI, row: number[] = []; for (let i = 0; i <= n; i++) { const f = (i / n) * 6.2832, nx = Math.sin(t) * Math.cos(f), ny = Math.cos(t), nz = Math.sin(t) * Math.sin(f), wx = nx * this.c + nz * this.s, wz = -nx * this.s + nz * this.c; row.push(this.solid.vert(this.X(x + nx * r, z + nz * r), this.oy + y + ny * ry, this.Z(x + nx * r, z + nz * r), color, o.glow ? 1 : shade(wx, ny, wz), 255, 0, 0, code)) } g.push(row) }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) this.solid.idx.push(g[j][i], g[j][i + 1], g[j + 1][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i])
  }
  /** Folha: losango inclinado, visível dos dois lados. */
  leaf(x: number, y: number, z: number, yaw: number, len: number, rise: number, w: number, color: number) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw), sx = dz * w, sz = -dx * w
    const a: [number, number, number] = [x, y, z], t: [number, number, number] = [x + dx * len, y + rise * 0.72, z + dz * len], q: [number, number, number] = [x + dx * len * 0.55, y + rise, z + dz * len * 0.55]
    const l: [number, number, number] = [q[0] + sx, q[1], q[2] + sz], r: [number, number, number] = [q[0] - sx, q[1], q[2] - sz]
    for (const p of [[a, l, t, r], [a, r, t, l]]) this.quad(p, [0, 1, 0], color, {})
    this.line(a, l); this.line(l, t); this.line(t, r); this.line(r, a)
  }
  shadow(x: number, z: number, w: number, d: number, alpha = 0.3, y = 0.012, color = 0x0d0a10) {
    const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2
    this.quad([[a, y, e], [b, y, e], [b, y, c], [a, y, c]], [0, 1, 0], color, { tex: 'soft', uv: 'fit', alpha }, this.clear)
  }
  pane(p: [number, number, number][], color: number, alpha: number, o: Opts = {}) { this.quad(p, [0, 1, 0], color, { ...o, alpha }, this.clear) }
}
