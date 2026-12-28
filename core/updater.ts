import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import type { UpdateState } from '../shared/types'
import { UserError } from './errors'
import { log } from './logger'

const release = z.object({ tag_name: z.string().regex(/^v\d+\.\d+\.\d+$/), draft: z.boolean(), prerelease: z.boolean(), assets: z.array(z.object({ name: z.string(), size: z.number(), digest: z.string().nullish(), browser_download_url: z.string() })) })
interface Found { version: string; tag: string; name: string; size: number; sha256: string; url: string; viaGh: boolean }
export const newer = (a: string, b: string) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }

export function findGh(): string | null {
  return [...(process.env.PATH ?? '').split(';').filter(Boolean), join(process.env.ProgramFiles ?? 'C:\\Program Files', 'GitHub CLI')].map(d => join(d, 'gh.exe')).find(p => existsSync(p)) ?? null
}
/**
 * Procura versões no GitHub e só baixa ou instala com o clique da pessoa.
 * Enquanto o repositório for privado, usa o GitHub CLI de quem tem acesso: o ATLAS não vê nem guarda o token.
 */
export class Updater {
  private s: UpdateState = { state: 'idle' }
  private found: Found | null = null
  private file: string | null = null
  onChange: (s: UpdateState) => void = () => {}
  constructor(private o: { version: string; repo: string; dir: string; canInstall: boolean; quit: () => void; gh?: () => string | null; start?: (file: string) => void }) {}
  get state() { return this.s }
  private set(s: UpdateState) { this.s = s; this.onChange(s); return s }
  private gh(args: string[]) {
    const exe = (this.o.gh ?? findGh)()
    if (!exe) return Promise.resolve(null)
    return new Promise<string | null>(done => { const p = spawn(exe, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }); let b = ''; p.stdout.on('data', d => (b += d)); p.once('error', () => done(null)); p.once('close', c => done(c === 0 ? b : null)) })
  }

  async check(): Promise<UpdateState> {
    if (['checking', 'downloading', 'ready'].includes(this.s.state)) return this.s
    this.set({ state: 'checking' })
    try {
      const path = `repos/${this.o.repo}/releases?per_page=20`; let viaGh = false, list: unknown = null
      const r = await fetch(`https://api.github.com/${path}`, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'ATLAS' }, signal: AbortSignal.timeout(15_000) })
      if (r.ok) list = await r.json()
      else if (r.status === 404) { const out = await this.gh(['api', path]); viaGh = true; if (out) list = JSON.parse(out) } else throw new Error(`HTTP ${r.status}`)
      if (!Array.isArray(list)) return this.set({ state: 'error', message: 'O repositório do ATLAS ainda é privado. As atualizações chegam aqui quando ele for aberto.' })
      this.found = null
      for (const x of list) {
        const p = release.safeParse(x); if (!p.success || p.data.draft || p.data.prerelease) continue
        const version = p.data.tag_name.slice(1), a = p.data.assets.find(a => a.name === `ATLAS-Setup-${version}.exe`), sha = /^sha256:([0-9a-f]{64})$/.exec(a?.digest ?? '')?.[1]
        if (a && sha && newer(version, this.found?.version ?? this.o.version)) this.found = { version, tag: p.data.tag_name, name: a.name, size: a.size, sha256: sha, url: a.browser_download_url, viaGh }
      }
      return this.set(this.found ? { state: 'available', version: this.found.version } : { state: 'current' })
    } catch (e) { log('warn', 'Busca de atualização falhou', e); return this.set({ state: 'error', message: 'Não foi possível buscar atualizações. Verifique sua internet.' }) }
  }

  async download(): Promise<UpdateState> {
    const f = this.found
    if (!f || this.s.state !== 'available') throw new UserError('Busque uma atualização primeiro.')
    this.set({ state: 'downloading', version: f.version, percent: 0 })
    rmSync(this.o.dir, { recursive: true, force: true }); mkdirSync(this.o.dir, { recursive: true })
    const file = join(this.o.dir, f.name); let last = 0
    const step = (n: number) => { const percent = Math.min(99, Math.floor((n / f.size) * 100)); if (percent > last) { last = percent; this.set({ state: 'downloading', version: f.version, percent }) } }
    try {
      if (f.viaGh) {
        const t = setInterval(() => { try { step(statSync(file).size) } catch { /* ainda não começou */ } }, 400)
        const out = await this.gh(['release', 'download', f.tag, '--repo', this.o.repo, '--pattern', f.name, '--dir', this.o.dir, '--clobber']).finally(() => clearInterval(t))
        if (out === null) throw new Error('gh falhou')
      } else {
        if (!f.url.startsWith(`https://github.com/${this.o.repo}/releases/download/`)) throw new Error('endereço inesperado')
        const r = await fetch(f.url, { headers: { 'user-agent': 'ATLAS' } }); if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`)
        let n = 0
        await pipeline(Readable.fromWeb(r.body as never), new Transform({ transform(c, _e, cb) { n += c.length; step(n); cb(n > f.size ? new Error('maior que o esperado') : null, c) } }), createWriteStream(file))
      }
      if (!(await this.intact(file, f))) throw new Error('arquivo diferente do publicado')
      this.file = file
      return this.set({ state: 'ready', version: f.version })
    } catch (e) {
      log('warn', 'Atualização não baixada', e); rmSync(file, { force: true }); this.found = null
      return this.set({ state: 'error', message: 'A atualização não foi baixada por inteiro. Tente de novo.' })
    }
  }
  private async intact(file: string, f: Found) { const h = createHash('sha256'); await pipeline(createReadStream(file), h); return h.digest('hex') === f.sha256 }

  async install() {
    if (this.s.state !== 'ready' || !this.file || !this.found) throw new UserError('A atualização ainda não foi baixada.')
    if (!this.o.canInstall) throw new UserError('Esta cópia é de desenvolvimento e não pode ser atualizada por aqui.')
    if (!(await this.intact(this.file, this.found))) { this.set({ state: 'error', message: 'O arquivo baixado foi alterado e não será instalado. Busque de novo.' }); return }
    ;(this.o.start ?? (f => { spawn(f, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' }).unref() }))(this.file)
    this.o.quit()
  }
}
