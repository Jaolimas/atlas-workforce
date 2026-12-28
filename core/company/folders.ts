import { constants, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { copyFile, mkdir, readdir, realpath, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, sep } from 'node:path'
import { stringify } from 'yaml'
import { UserError } from '../errors'
import { log } from '../logger'
import { slugify } from '../provision'
import { parseFrontmatter } from '../runtimes/claudeProject'
import { storeDocument } from './documents'

/** O que a pessoa escolheu enviar: um arquivo, uma pasta inteira ou um link. */
export interface PickedFile { name: string; path: string; kind?: 'folder' | 'link'; /** O que há na pasta, lido uma vez na escolha. */ about?: FolderAbout }
export interface FolderAbout { detail: string; text: string; skills: string[] }
export interface FoundSkill { /** Nome usado pelo Claude Code, também o da pasta. */ name: string; description: string; /** Pasta da skill, ou null quando ela é um arquivo solto. */ dir: string | null; file: string }
export interface FolderContent { skills: FoundSkill[]; files: string[]; /** O que fica de fora: programas, chaves e atalhos. */ skipped: string[]; bytes: number }
export interface Received { files: string[]; skills: string[]; kept: string[]; skipped: string[]; links: string[] }

/** Repete `f` em grupos, para uma pasta enorme não travar a janela nem abrir arquivos demais de uma vez. */
async function each<T>(list: T[], f: (x: T) => Promise<void>, at = 16) { let i = 0; await Promise.all(Array.from({ length: Math.min(at, list.length) }, async () => { while (i < list.length) await f(list[i++]) })) }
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

/** Lê uma pasta escolhida pela pessoa, sem alterar nada e sem limite de tamanho. Pastas ocultas e de sistema ficam de fora. */
export async function readFolder(source: string): Promise<FolderContent> {
  if (!existsSync(source) || !statSync(source).isDirectory()) throw new UserError('Esta pasta não existe mais.')
  // Quem escolhe a pasta .claude quer as skills dela, não as configurações nem as conversas.
  const config = (n: string) => /^\.(claude|agents)$/i.test(n), own = config(basename(source)), root = own ? join(source, 'skills') : source
  if (!existsSync(root)) throw new UserError('Esta pasta guarda configurações do Claude Code e não tem skills. Escolha outra.')
  const out: FolderContent = { skills: [], files: [], skipped: [], bytes: 0 }, seen = new Set<string>(), names = new Set<string>(), todo: [string, number][] = [[root, 0]]
  const add = (s: FoundSkill) => { if (names.has(s.name)) out.skipped.push(`${relative(root, s.file) || basename(s.file)} (nome repetido)`); else { names.add(s.name); out.skills.push(s) } }
  while (todo.length) {
    const [dir, depth] = todo.pop()!; let entries
    try { const real = await realpath(dir); if (seen.has(real)) continue; seen.add(real); entries = await readdir(dir, { withFileTypes: true }) } catch { out.skipped.push(relative(root, dir)); continue }
    const md = entries.find(e => e.isFile() && /^skill\.md$/i.test(e.name))?.name
    if (md) { add({ ...describe(join(dir, md), basename(dir)), dir, file: join(dir, md) }); continue }
    const files: string[] = []
    for (const e of entries.reverse()) {
      const p = join(dir, e.name)
      if (e.isDirectory() && config(e.name)) { if (existsSync(join(p, 'skills'))) todo.push([join(p, 'skills'), 0]); continue }
      if (hidden(e.name)) continue
      if (e.isDirectory()) todo.push([p, depth + 1])
      // Instaladores de skills usam atalhos. Só são seguidos quando levam direto a uma skill.
      else if (e.isSymbolicLink()) { if (skillFile(p)) todo.push([p, depth + 1]); else out.skipped.push(relative(root, p)) }
      else if (e.isFile()) { if (PROGRAM.test(e.name)) out.skipped.push(relative(root, p)); else files.push(p) }
    }
    for (const p of files.reverse()) if (depth < 2 && looseSkill(p, basename(dir))) add({ ...describe(p, basename(p, extname(p))), dir: null, file: p }); else out.files.push(p)
  }
  if (!out.skills.length && !out.files.length) throw new UserError('Não há arquivos para enviar nesta pasta.')
  await each(out.files, async f => { try { out.bytes += (await stat(f)).size } catch { /* apagado no meio do caminho */ } })
  return out
}
export function summary(c: FolderContent): string {
  const n = (k: number, one: string, many: string) => (k ? `${k} ${k === 1 ? one : many}` : '')
  return [n(c.skills.length, 'skill', 'skills'), n(c.files.length, 'arquivo', 'arquivos')].filter(Boolean).join(' e ')
}

/** Lê a pasta na hora da escolha e guarda o resumo, para não percorrer tudo de novo a cada pergunta. */
export async function pickedFolder(path: string): Promise<PickedFile & { about: FolderAbout }> {
  const c = await readFolder(path); return { name: basename(path) || path, path, kind: 'folder', about: { detail: summary(c), text: outline(path, c), skills: c.skills.map(s => s.name) } }
}

/**
 * Copia uma skill para .claude/skills. Nunca troca uma que já existe. A cópia não leva permissões nem comandos
 * automáticos: o que a skill mandar fazer passa pelas mesmas aprovações do resto do trabalho.
 */
async function installSkill(project: string, s: FoundSkill): Promise<'new' | 'kept'> {
  const base = join(project, '.claude', 'skills'), target = join(base, s.name); if (existsSync(target)) return 'kept'
  const text = readFileSync(s.file, 'utf8'), fm = parseFrontmatter(text), data: Record<string, unknown> = { ...fm?.data, name: s.name, description: s.description }
  for (const k of ['allowed-tools', 'allowed_tools', 'hooks', 'shell']) delete data[k]
  const temp = join(base, `.${s.name}.parte`); await rm(temp, { recursive: true, force: true }); await mkdir(temp, { recursive: true })
  try {
    const todo: [string, string][] = s.dir ? [[s.dir, temp]] : []
    while (todo.length) {
      const [from, to] = todo.pop()!, files: string[] = []
      for (const e of await readdir(from, { withFileTypes: true })) {
        if (e.name.startsWith('.') || e.name === '__pycache__' || join(from, e.name) === s.file) continue
        if (e.isDirectory()) todo.push([join(from, e.name), join(to, e.name)]); else if (e.isFile() && (!PROGRAM.test(e.name) || SCRIPT.test(e.name))) files.push(e.name)
      }
      if (files.length) { await mkdir(to, { recursive: true }); await each(files, n => copyFile(join(from, n), join(to, n))) }
    }
    await writeFile(join(temp, 'SKILL.md'), `---\n${stringify(data)}---\n\n${(fm?.body ?? text.replace(/^\uFEFF/, '')).trimStart()}`)
    await rename(temp, target); return 'new'
  } catch (e) { await rm(temp, { recursive: true, force: true }); throw e }
}
const single = (f: PickedFile): FoundSkill | null => (/^skill\.md$/i.test(basename(f.path)) && existsSync(f.path) ? { ...describe(f.path, basename(dirname(f.path))), dir: null, file: f.path } : null)
/** Nomes das skills que os itens escolhidos trazem. */
export const skillNames = (items: PickedFile[]) => items.flatMap(f => (f.kind === 'folder' ? f.about?.skills ?? [] : f.kind === 'link' ? [] : single(f)?.name ?? []))

/** Guarda na pasta da empresa tudo o que a pessoa enviou: skills em .claude/skills, o resto em documentos/. */
export async function receiveInto(project: string, items: PickedFile[]): Promise<Received> {
  const out: Received = { files: [], skills: [], kept: [], skipped: [], links: items.filter(i => i.kind === 'link').map(i => i.path) }, docs = join(project, 'documentos')
  const attemptTo = async (label: string, f: () => void | Promise<void>) => { try { await f() } catch (e) { log('warn', 'Item enviado não copiado', e); out.skipped.push(label) } }
  const install = (s: FoundSkill) => attemptTo(s.name, async () => { (await installSkill(project, s) === 'new' ? out.skills : out.kept).push(s.name) })
  for (const f of items) {
    if (f.kind === 'link') continue
    if (f.kind !== 'folder') { const s = single(f); if (s) await install(s); else await attemptTo(f.name, () => { out.files.push(...storeDocument(docs, f.path).map(n => `documentos/${n}`)) }); continue }
    const c = await readFolder(f.path), disk = await statfs(project)
    if (c.bytes > disk.bavail * disk.bsize - 500_000_000) throw new UserError(`Não há espaço no disco da empresa para copiar "${f.name}".`)
    for (const s of c.skills) await install(s)
    out.skipped.push(...c.skipped)
    if (!c.files.length) continue
    const stem = clean(basename(f.path)) || 'pasta'; let name = stem; for (let i = 2; existsSync(join(docs, name)); i++) name = `${stem} (${i})`
    await each(c.files, file => attemptTo(relative(f.path, file), async () => {
      const rel = relative(f.path, dirname(file)).split(sep).filter(p => p && !p.startsWith('.')).join('/'), to = join(docs, name, rel), n = basename(file); let saved = [n]
      if (/\.docx$/i.test(n)) saved = storeDocument(to, file); else { await mkdir(to, { recursive: true }); await copyFile(file, join(to, n), constants.COPYFILE_EXCL) }
      out.files.push(...saved.map(x => ['documentos', name, rel, x].filter(Boolean).join('/')))
    }))
  }
  return out
}
const few = (l: string[], n = 60) => l.slice(0, n).join(', ') + (l.length > n ? ` e mais ${l.length - n}` : '')
/** Muitos arquivos aparecem como pastas com a quantidade, e não um por um. */
function byFolder(files: string[]): string {
  const n = new Map<string, number>(), loose: string[] = []
  for (const f of files) { const p = f.split('/'); if (p.length > 2) { const d = `${p[0]}/${p[1]}/`; n.set(d, (n.get(d) ?? 0) + 1) } else loose.push(f) }
  return [...[...n].map(([d, k]) => `${d} (${k} ${k === 1 ? 'arquivo' : 'arquivos'})`), ...(loose.length ? [few(loose, 12)] : [])].join(', ')
}
/** Resumo do que foi guardado, para a conversa. */
export function told(r: Received): string {
  return [
    r.files.length && `Arquivos enviados: ${r.files.length > 12 ? byFolder(r.files) : r.files.join(', ')}`, r.skills.length && `Skills instaladas na empresa: ${few(r.skills)}`, r.kept.length && `Skills que a empresa já tinha, mantidas como estavam: ${few(r.kept)}`,
    r.links.length && `Links enviados: ${r.links.join(' ')}`, r.skipped.length && `Ficaram de fora: ${few(r.skipped, 15)}`,
  ].filter(Boolean).join('\n')
}

const PLAIN = /\.(txt|md|csv|json|ya?ml|html?)$/i
/** Resumo da pasta para o Claude. Com muitas skills, as descrições encurtam e os nomes ficam todos. */
function outline(path: string, c: FolderContent): string {
  const room = Math.min(300, Math.floor(60_000 / Math.max(1, c.skills.length)))
  return [...c.skills.map(s => `Skill ${s.name}: ${s.description.slice(0, room)}`), ...(c.files.length ? [`Arquivos: ${few(c.files.map(f => relative(path, f)), 200)}`] : [])].join('\n')
}
/** Conteúdo de uma pasta em texto, para as conversas em que o Claude não abre arquivos. */
export async function folderText(path: string): Promise<string> {
  const c = await readFolder(path), out = [outline(path, c)]; let left = 200_000
  for (const f of [...c.skills.map(s => s.file), ...c.files.filter(f => PLAIN.test(f))]) { const t = read(f).slice(0, left); left -= t.length; if (t) out.push(`--- ${relative(path, f)}\n${t}`); if (left <= 0) { out.push('(O restante da pasta não coube nesta conversa.)'); break } }
  return out.join('\n')
}
