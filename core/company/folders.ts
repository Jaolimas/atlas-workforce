import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, relative, sep } from 'node:path'
import { stringify } from 'yaml'
import { UserError } from '../errors'
import { log } from '../logger'
import { slugify } from '../provision'
import { parseFrontmatter } from '../runtimes/claudeProject'
import { MAX_DOC, storeDocument } from './documents'

/** O que a pessoa escolheu enviar: um arquivo, uma pasta inteira ou um link. */
export interface PickedFile { name: string; path: string; kind?: 'folder' | 'link' }
export interface FoundSkill { /** Nome usado pelo Claude Code, também o da pasta. */ name: string; description: string; /** Pasta da skill, ou null quando ela é um arquivo solto. */ dir: string | null; file: string }
export interface FolderContent { skills: FoundSkill[]; files: string[]; /** Arquivos que ficam de fora: grandes demais ou programas. */ skipped: string[] }
export interface Received { files: string[]; skills: string[]; kept: string[]; skipped: string[]; links: string[] }

const MAX_FILES = 3000, MAX_TOTAL = 300_000_000, MAX_DEPTH = 8
const PROGRAM = /\.(exe|msi|dll|scr|com|pif|lnk|hta|reg|jar|bat|cmd|vbs|vbe|jse|wsf|pem|key|pfx|p12)$/i, SCRIPT = /\.(bat|cmd)$/i
const clean = (s: string) => s.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().replace(/^\.+/, '').replace(/[. ]+$/, '').slice(0, 100)
const hidden = (n: string) => n.startsWith('.') || /^(node_modules|venv|__pycache__)$/i.test(n) || /^(desktop\.ini|thumbs\.db)$/i.test(n)
const skillFile = (dir: string) => { try { return readdirSync(dir, { withFileTypes: true }).find(e => e.isFile() && /^skill\.md$/i.test(e.name))?.name ?? null } catch { return null } }
const read = (f: string) => (statSync(f).size < 1_000_000 ? readFileSync(f, 'utf8') : '')

function describe(file: string, fallback: string): { name: string; description: string } {
  const text = read(file), fm = parseFrontmatter(text), get = (k: string) => (typeof fm?.data[k] === 'string' ? (fm.data[k] as string).trim() : '')
  const lines = (fm?.body ?? text).split(/\r?\n/).map(l => l.trim()).filter(l => l && !/^(---|```|<)/.test(l)), title = lines.find(l => l.startsWith('#'))?.replace(/^#+\s*/, ''), plain = lines.find(l => !/^[#>|*-]/.test(l))
  return { name: slugify(get('name') || fallback), description: (get('description') || [title, plain].filter(Boolean).join('. ') || fallback).slice(0, 1000) }
}
/** Um .md solto é uma skill quando se apresenta como uma. */
function looseSkill(file: string, folder: string): boolean {
  if (!/\.md$/i.test(file) || /^(readme|license|licen[cç]a|changelog|claude|agents|memory)\b/i.test(basename(file))) return false
  if (/skills?/i.test(folder) || /skill/i.test(basename(file))) return true
  const text = read(file), fm = parseFrontmatter(text)
  return /^#\s*skill\b/im.test(text.slice(0, 2000)) || (!!fm && !!fm.data.name && !!fm.data.description && !('tools' in fm.data) && !('model' in fm.data))
}

/** Lê uma pasta escolhida pela pessoa, sem alterar nada. Pastas ocultas e de sistema ficam de fora. */
export function readFolder(source: string): FolderContent {
  if (!existsSync(source) || !statSync(source).isDirectory()) throw new UserError('Esta pasta não existe mais.')
  // Quem escolhe a pasta .claude quer as skills dela, não as configurações nem as conversas.
  const inner = [join(source, '.claude', 'skills'), ...(basename(source).toLowerCase() === '.claude' ? [join(source, 'skills')] : [])].find(existsSync)
  const root = inner && !skillFile(source) ? inner : source, out: FolderContent = { skills: [], files: [], skipped: [] }, seen = new Set<string>()
  if (basename(root).toLowerCase() === '.claude') throw new UserError('Esta pasta guarda configurações do Claude Code e não tem skills. Escolha outra.')
  let count = 0, total = 0
  const add = (s: FoundSkill) => { if (out.skills.some(x => x.name === s.name)) out.skipped.push(`${relative(root, s.file) || basename(s.file)} (nome repetido)`); else out.skills.push(s) }
  const walk = (dir: string, depth: number) => {
    const real = realpathSync(dir); if (seen.has(real)) return; seen.add(real)
    const own = skillFile(dir)
    if (own) return add({ ...describe(join(dir, own), basename(dir)), dir, file: join(dir, own) })
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (hidden(e.name)) continue
      if (++count > MAX_FILES) throw new UserError(`Esta pasta tem mais de ${MAX_FILES} itens. Escolha uma pasta menor.`)
      const p = join(dir, e.name)
      if (e.isDirectory()) { if (depth < MAX_DEPTH) walk(p, depth + 1); else out.skipped.push(relative(root, p)) }
      // Instaladores de skills usam atalhos. Só são seguidos quando levam direto a uma skill.
      else if (e.isSymbolicLink()) { if (skillFile(p)) walk(p, depth + 1); else out.skipped.push(relative(root, p)) }
      else if (e.isFile()) {
        const size = statSync(p).size
        if (size > MAX_DOC || PROGRAM.test(e.name)) { out.skipped.push(relative(root, p)); continue }
        if ((total += size) > MAX_TOTAL) throw new UserError(`Esta pasta passa de ${MAX_TOTAL / 1_000_000} MB. Escolha uma pasta menor.`)
        if (depth < 2 && looseSkill(p, basename(dir))) add({ ...describe(p, basename(p, extname(p))), dir: null, file: p }); else out.files.push(p)
      }
    }
  }
  walk(root, 0)
  if (!out.skills.length && !out.files.length) throw new UserError('Não há arquivos para enviar nesta pasta.')
  return out
}
export function summary(c: FolderContent): string {
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '')
  return [n(c.skills.length, 'skill', 'skills'), n(c.files.length, 'arquivo', 'arquivos')].filter(Boolean).join(' e ')
}

/**
 * Copia uma skill para .claude/skills. Nunca troca uma que já existe. A cópia não leva permissões nem comandos
 * automáticos: o que a skill mandar fazer passa pelas mesmas aprovações do resto do trabalho.
 */
function installSkill(project: string, s: FoundSkill): 'new' | 'kept' {
  const base = join(project, '.claude', 'skills'), target = join(base, s.name); if (existsSync(target)) return 'kept'
  const text = readFileSync(s.file, 'utf8'), fm = parseFrontmatter(text), data: Record<string, unknown> = { ...fm?.data, name: s.name, description: s.description }
  for (const k of ['allowed-tools', 'allowed_tools', 'hooks', 'shell']) delete data[k]
  const temp = join(base, `.${s.name}.parte`); rmSync(temp, { recursive: true, force: true }); mkdirSync(temp, { recursive: true })
  try {
    if (s.dir) {
      let count = 0, total = 0
      const copy = (from: string, to: string, depth: number) => {
        for (const e of readdirSync(from, { withFileTypes: true })) {
          const p = join(from, e.name); if (hidden(e.name) || p === s.file) continue
          if (e.isDirectory()) { if (depth < MAX_DEPTH) copy(p, join(to, e.name), depth + 1); continue }
          if (!e.isFile() || (PROGRAM.test(e.name) && !SCRIPT.test(e.name))) continue
          const size = statSync(p).size
          if (++count > 1000 || (total += size) > 100_000_000) throw new Error('A skill é grande demais.')
          mkdirSync(to, { recursive: true }); copyFileSync(p, join(to, e.name))
        }
      }
      copy(s.dir, temp, 0)
    }
    writeFileSync(join(temp, 'SKILL.md'), `---\n${stringify(data)}---\n\n${(fm?.body ?? text.replace(/^\uFEFF/, '')).trimStart()}`)
    renameSync(temp, target); return 'new'
  } catch (e) { rmSync(temp, { recursive: true, force: true }); throw e }
}
/** Skills que os itens escolhidos trazem. */
export function skillsIn(items: PickedFile[]): FoundSkill[] {
  return items.flatMap(f => {
    if (f.kind === 'folder') try { return readFolder(f.path).skills } catch { return [] }
    return f.kind !== 'link' && /^skill\.md$/i.test(basename(f.path)) && existsSync(f.path) ? [{ ...describe(f.path, basename(dirname(f.path))), dir: null, file: f.path }] : []
  })
}

/** Guarda na pasta da empresa tudo o que a pessoa enviou: skills em .claude/skills, o resto em documentos/. */
export function receiveInto(project: string, items: PickedFile[]): Received {
  const out: Received = { files: [], skills: [], kept: [], skipped: [], links: items.filter(i => i.kind === 'link').map(i => i.path) }, docs = join(project, 'documentos')
  const attemptTo = (label: string, f: () => void) => { try { f() } catch (e) { log('warn', 'Item enviado não copiado', e); out.skipped.push(label) } }
  const install = (s: FoundSkill) => attemptTo(s.name, () => (installSkill(project, s) === 'new' ? out.skills : out.kept).push(s.name))
  for (const f of items) {
    if (f.kind === 'link') continue
    if (f.kind !== 'folder') { const s = skillsIn([f]); if (s.length) install(s[0]); else attemptTo(f.name, () => out.files.push(...storeDocument(docs, f.path).map(n => `documentos/${n}`))); continue }
    const c = readFolder(f.path); c.skills.forEach(install); out.skipped.push(...c.skipped)
    if (!c.files.length) continue
    const stem = clean(basename(f.path)) || 'pasta'; let name = stem; for (let i = 2; existsSync(join(docs, name)); i++) name = `${stem} (${i})`
    for (const file of c.files) attemptTo(relative(f.path, file), () => { const rel = relative(f.path, dirname(file)).split(sep).filter(p => p && !p.startsWith('.')).join('/'); out.files.push(...storeDocument(join(docs, name, rel), file).map(n => ['documentos', name, rel, n].filter(Boolean).join('/'))) })
  }
  return out
}
const few = (l: string[], n = 60) => l.slice(0, n).join(', ') + (l.length > n ? ` e mais ${l.length - n}` : '')
/** Resumo do que foi guardado, para a conversa. */
export function told(r: Received): string {
  return [
    r.files.length && `Arquivos enviados: ${few(r.files)}`, r.skills.length && `Skills instaladas na empresa: ${few(r.skills)}`, r.kept.length && `Skills que a empresa já tinha, mantidas como estavam: ${few(r.kept)}`,
    r.links.length && `Links enviados: ${r.links.join(' ')}`, r.skipped.length && `Ficaram de fora: ${few(r.skipped, 15)}`,
  ].filter(Boolean).join('\n')
}

const PLAIN = /\.(txt|md|csv|json|ya?ml|html?)$/i
/** Conteúdo de uma pasta em texto, para as conversas em que o Claude não abre arquivos. */
export function folderText(path: string, contents: boolean): string {
  const c = readFolder(path), out = [...c.skills.map(s => `Skill ${s.name}: ${s.description.slice(0, 300)}`), ...(c.files.length ? [`Arquivos: ${few(c.files.map(f => relative(path, f)), 200)}`] : [])]
  if (contents) { let left = 200_000; for (const f of [...c.skills.map(s => s.file), ...c.files.filter(f => PLAIN.test(f))]) { const t = read(f).slice(0, left); left -= t.length; if (t) out.push(`--- ${relative(path, f)}\n${t}`); if (left <= 0) { out.push('(O restante da pasta não coube nesta conversa.)'); break } } }
  return out.join('\n')
}
