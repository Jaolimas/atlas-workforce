/** Folha de contato dos personagens, para inspeção visual. Uso: npx vite-node não é necessário; node 24 executa TypeScript. */
import { writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { appearanceFromSeed, assignSeeds } from '../shared/appearance.ts'
import { FH, forge, FW, POSES } from '../src/engine/forge.ts'

export function png(w: number, h: number, rgba: Uint8Array) {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0 }), crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0 }
  const chunk = (t: string, d: Buffer) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(8); o.writeUInt32BE(d.length); const e = Buffer.alloc(4); e.writeUInt32BE(crc(b)); return Buffer.concat([o.subarray(0, 4), b, e]) }
  const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head.set([8, 6, 0, 0, 0], 8)
  const raw = Buffer.alloc((w * 4 + 1) * h); for (let y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
const [out, mode = 'cast'] = process.argv.slice(2), Z = 2
const cols = mode === 'cast' ? 15 : POSES.length, rows = mode === 'cast' ? 8 : 8, W = cols * FW * Z, H = rows * FH * Z, img = new Uint8Array(W * H * 4)
for (let i = 0; i < img.length; i += 4) { img[i] = 122; img[i + 1] = 132; img[i + 2] = 140; img[i + 3] = 255 }
const seeds = [...assignSeeds(Array.from({ length: 120 }, (_, i) => `agente-${i}`)).values()]
const t = performance.now()
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
  const f = mode === 'cast' ? forge(appearanceFromSeed(seeds[r * cols + c]), 'stand', c % 2 ? 1 : 7) : forge(appearanceFromSeed(seeds[+(process.argv[4] ?? 3)]), POSES[c], r)
  for (let y = 0; y < FH * Z; y++) for (let x = 0; x < FW * Z; x++) { const s = (Math.floor(y / Z) * FW + Math.floor(x / Z)) * 4; if (!f[s + 3]) continue; const o = ((r * FH * Z + y) * W + c * FW * Z + x) * 4; img.set(f.subarray(s, s + 4), o) }
}
console.log(((performance.now() - t) / rows / cols).toFixed(2), 'ms por quadro')
writeFileSync(out, png(W, H, img))
