import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ChatMessage } from '../../shared/types'
import { redact } from '../logger'

const NOTES = '## O que lembrar', TALK = '## Conversa', EMPTY = 'Nada anotado ainda.'
/** O que cabe nas anotações: elas vão inteiras em cada pedido ao Claude. */
export const MAX_NOTES = 12_000
const MAX_NOTE = 600, MAX_TALK = 100, MAX_MESSAGE = 3000
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n).trimEnd() + ' (…)' : s)
const when = (t: number) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
/** Uma anotação é sempre uma linha: assim ela nunca se confunde com os títulos do arquivo. */
const line = (s: string) => cut(redact(s.replace(/\s+/g, ' ').trim().replace(/^([-*#>]+\s+)+/, '')), MAX_NOTE)

export function renderMemory(name: string, notes: string, talk: ChatMessage[]): string {
  const said = talk.filter(m => m.text.trim()).slice(-MAX_TALK).map(m => `**${m.role === 'user' ? 'Você' : 'Claude'}**, ${when(m.createdAt)}\n\n${cut(redact(m.text.trim()), MAX_MESSAGE)}\n`)
  return `# Memória da sessão ${name}\n\n${NOTES}\n\n${notes || EMPTY}\n\n${TALK}\n\n${said.join('\n') || 'Nenhuma mensagem ainda.\n'}`
}
/** Só as anotações. Se a pessoa reescreveu o arquivo sem os títulos, tudo o que ela escreveu é anotação. */
export function notesOf(text: string): string {
  const t = text.replace(/^\uFEFF/, '').replaceAll('\r\n', '\n'), at = t.indexOf(NOTES), from = at < 0 ? 0 : at + NOTES.length, end = t.indexOf(`\n${TALK}\n`, from), notes = t.slice(from, end < 0 ? undefined : end).trim()
  return notes === EMPTY ? '' : notes
}
/** Soma e tira anotações, sem repetir. Devolve null se passar do que cabe. */
export function changeNotes(notes: string, add: string[], remove: string[]): string | null {
  const gone = remove.map(r => line(r).toLowerCase()).filter(Boolean)
  const kept = notes.split('\n').filter(l => !l.trim() || !gone.includes(line(l).toLowerCase())), have = new Set(kept.map(l => line(l).toLowerCase()))
  for (const a of add.map(line)) if (a && !have.has(a.toLowerCase())) { have.add(a.toLowerCase()); kept.push(`- ${a}`) }
  const out = kept.join('\n').trim()
  return out.length > MAX_NOTES && out.length > notes.length ? null : out
}
/** null só quando o arquivo não existe. Um arquivo que não abre é um erro, para nunca ser trocado por um vazio. */
export const readNotes = (file: string) => (existsSync(file) ? notesOf(readFileSync(file, 'utf8')) : null)
export function writeMemory(file: string, text: string) { mkdirSync(dirname(file), { recursive: true }); writeFileSync(`${file}.novo`, text); renameSync(`${file}.novo`, file) }

/** Anotações que o Claude Code já tinha feito nesta pasta, antes de cada sessão ter a sua. Os arquivos dele não mudam. */
export function earlierNotes(index: string | null): string {
  if (!index || !existsSync(index)) return ''
  try {
    const dir = dirname(index), topics = readdirSync(dir).filter(f => /\.md$/i.test(f) && f.toLowerCase() !== 'memory.md' && statSync(join(dir, f)).size < 100_000).sort()
    const found = topics.length ? topics.map(f => readFileSync(join(dir, f), 'utf8').replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, '')) : readFileSync(index, 'utf8').split('\n').filter(l => /^\s*[-*]\s/.test(l))
    let notes = ''; for (const f of found) notes = changeNotes(notes, [f], []) ?? notes
    return notes
  } catch { return '' }
}
