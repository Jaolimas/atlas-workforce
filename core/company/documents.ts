import { closeSync, copyFileSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, extname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import type { DocumentInfo, DocumentView } from '../../shared/types'
import { UserError } from '../errors'

export const DOC_TYPES = ['pdf', 'docx', 'txt', 'md', 'csv', 'json', 'yaml', 'yml', 'html', 'png', 'jpg', 'jpeg', 'webp', 'xlsx', 'pptx']
export const MAX_DOC = 20_000_000
const TEXT = /\.(txt|csv|tsv|json|ya?ml|xml|log|css|js|jsx|mjs|ts|tsx|py|sql|toml|ini|svg|tex|srt)$/i, IMAGE: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' }
const OPENABLE = /\.(pdf|docx?|xlsx?|pptx?|odt|ods|txt|md|csv|png|jpe?g|webp|gif)$/i
const SKIP = new Set(['node_modules', 'dist', 'build', 'release', 'target', 'venv', '__pycache__']), MAX_FILES = 400

/** Arquivos de trabalho da empresa, do mais novo ao mais antigo. Pastas ocultas, como .claude, ficam de fora. */
export function listDocuments(root: string, authors: Record<string, string> = {}): DocumentInfo[] {
  const out: DocumentInfo[] = []; let seen = 0
  const walk = (dir: string, depth: number) => {
    let entries; try { entries = readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const e of entries) {
      if (e.name.startsWith('.') || SKIP.has(e.name) || ++seen > 6000) continue
      const p = join(dir, e.name)
      if (e.isDirectory()) { if (depth < 6) walk(p, depth + 1) } else if (e.isFile()) try { const st = statSync(p), path = relative(root, p).split(sep).join('/'); out.push({ path, name: e.name, size: st.size, modified: st.mtimeMs, agentKey: authors[path] ?? null }) } catch { /* apagado no meio do caminho */ }
    }
  }
  walk(root, 0)
  return out.sort((a, b) => b.modified - a.modified).slice(0, MAX_FILES)
}
/** Caminho real de um documento, só se ele estiver dentro da pasta da empresa e fora das pastas ocultas. */
export function locate(root: string, path: string): string {
  const base = realpathSync(root), full = resolve(base, path)
  if (!existsSync(full)) throw new UserError('Este documento não existe mais.')
  const real = realpathSync(full), rel = relative(base, real)
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep).some(p => p.startsWith('.')) || !statSync(real).isFile()) throw new UserError('Este documento está fora da pasta da empresa.')
  return real
}
export const canOpen = (file: string) => OPENABLE.test(file)
export function viewDocument(root: string, path: string): DocumentView {
  const file = locate(root, path), size = statSync(file).size, ext = extname(file).toLowerCase(), base = { path, name: basename(file), modified: statSync(file).mtimeMs, openable: canOpen(file) }
  if (IMAGE[ext]) return size > 15_000_000 ? { ...base, kind: 'other', text: '' } : { ...base, kind: 'image', text: `data:${IMAGE[ext]};base64,${readFileSync(file).toString('base64')}` }
  if (ext === '.docx') { const t = size < MAX_DOC ? docxText(readFileSync(file)) : null; return { ...base, kind: t ? 'text' : 'other', text: t ?? '' } }
  const kind = ext === '.md' || ext === '.markdown' ? 'markdown' : ext === '.html' || ext === '.htm' ? 'html' : TEXT.test(file) ? 'text' : null
  if (!kind) return { ...base, kind: 'other', text: '' }
  return { ...base, kind, text: head(file, 400_000) + (size > 400_000 ? '\n\n(O arquivo continua. Abra-o no Windows para ver o resto.)' : '') }
}
function head(file: string, n: number) { const b = Buffer.alloc(Math.min(n, statSync(file).size)), fd = openSync(file, 'r'); try { readSync(fd, b, 0, b.length, 0) } finally { closeSync(fd) } return b.toString('utf8') }

/** Guarda uma cópia sem sobrescrever. O texto de um Word vai junto, porque os agentes não abrem .docx. */
export function storeDocument(dir: string, source: string): string[] {
  mkdirSync(dir, { recursive: true })
  const ext = extname(source), stem = basename(source, ext).replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().replace(/^\.+/, '').slice(0, 100) || 'documento'
  let name = stem + ext; for (let i = 2; existsSync(join(dir, name)); i++) name = `${stem} (${i})${ext}`
  copyFileSync(source, join(dir, name))
  if (ext.toLowerCase() !== '.docx') return [name]
  const text = docxText(readFileSync(source)); if (!text) return [name]
  writeFileSync(join(dir, `${name}.txt`), text); return [name, `${name}.txt`]
}

/** Texto de um .docx: lê só word/document.xml do pacote zip. Devolve null se o arquivo não for legível. */
export function docxText(b: Buffer): string | null {
  try {
    let end = b.length - 22; while (end >= 0 && b.readUInt32LE(end) !== 0x06054b50) end--
    if (end < 0) return null
    let at = b.readUInt32LE(end + 16)
    for (let i = b.readUInt16LE(end + 10); i > 0; i--) {
      const method = b.readUInt16LE(at + 10), size = b.readUInt32LE(at + 20), n = b.readUInt16LE(at + 28), extra = b.readUInt16LE(at + 30), note = b.readUInt16LE(at + 32), local = b.readUInt32LE(at + 42)
      if (b.toString('utf8', at + 46, at + 46 + n) === 'word/document.xml') {
        const from = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28), raw = b.subarray(from, from + size), xml = (method ? inflateRawSync(raw, { maxOutputLength: 30_000_000 }) : raw).toString('utf8')
        const text = xml.replace(/<w:tab\/>/g, '\t').replace(/<w:br[^>]*>/g, '\n').replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '').replace(/&(lt|gt|quot|apos|amp);/g, (_, k: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[k]!)
        return text.replace(/\n{3,}/g, '\n\n').trim() || null
      }
      at += 46 + n + extra + note
    }
  } catch { /* não é um docx válido */ }
  return null
}
