import { statSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import type { WorkItem } from '../../shared/types'
import { log, redact } from '../logger'
import { scan } from './documents'

const MAX_TEXT = 200_000, MAX_ITEMS = 40
/** Lê um campo de texto de um JSON que ainda está chegando. */
export function partialField(json: string, key: string): string | null {
  const m = new RegExp(`"${key}"\\s*:\\s*"`).exec(json); if (!m) return null
  let out = json.slice(m.index + m[0].length); const end = /(?<!\\)(?:\\\\)*"/.exec(out)
  if (end) out = out.slice(0, end.index + end[0].length - 1)
  for (let cut = 0; cut < 7; cut++) try { return JSON.parse(`"${out.slice(0, out.length - cut)}"`) } catch { /* escape incompleto no fim */ }
  return null
}
export const WRITES = ['Write', 'Edit', 'MultiEdit', 'NotebookEdit']
/** Comandos e conexões podem criar arquivos sem dizer quais. */
const makes = (tool: unknown) => typeof tool === 'string' && (tool === 'Bash' || tool === 'PowerShell' || (tool.startsWith('mcp__') && !/^mcp__(atlas|navegador)__/.test(tool)))

/** O que os agentes estão escrevendo agora. Fica só na memória e nunca vai para o banco nem para o log. */
export class WorkLog {
  private items = new Map<string, WorkItem>()
  constructor(private root: string | null, private push: (i: WorkItem) => void, private authored: (paths: string[], agentKey: string) => void) {}
  private calls = new Map<string, number>(); private credited = new Map<string, number>(); private queue: Promise<void> = Promise.resolve()
  /** Arquivos gerados desde que o ATLAS abriu, com o momento em que ficaram prontos. */
  made = new Map<string, number>()
  list() { return [...this.items.values()].sort((a, b) => b.at - a.at) }
  put(id: string, patch: Partial<WorkItem> & { agentKey?: string }) {
    const old = this.items.get(id), item: WorkItem = { id, agentKey: 'claude:main', kind: 'message', path: null, text: '', state: 'writing', at: old?.at ?? Date.now(), ...old, ...patch }
    item.text = redact(item.text.slice(-MAX_TEXT)); this.items.set(id, item)
    while (this.items.size > MAX_ITEMS) this.items.delete(this.items.keys().next().value!)
    this.push(item)
  }
  private rel(p: unknown) { if (typeof p !== 'string' || !p) return null; if (!this.root || !isAbsolute(p)) return p.split(sep).join('/'); const r = relative(this.root, p); return (r.startsWith('..') || isAbsolute(r) ? p : r).split(sep).join('/') }
  /** Mesmo corpo dos hooks do Claude Code, venham eles da janela interativa ou da aba do Claude. */
  hook(b: any, mainKey: string) {
    const agentKey = typeof b?.agent_id === 'string' ? String(b.agent_type ?? 'subagente') : mainKey, i = b?.tool_input
    if (makes(b?.tool_name) && typeof b.tool_use_id === 'string') {
      if (b.hook_event_name === 'PreToolUse') this.calls.set(b.tool_use_id, Date.now())
      else if (/^PostToolUse/.test(b.hook_event_name)) this.collect(b.tool_use_id, agentKey)
      else if (b.hook_event_name === 'PermissionDenied') this.calls.delete(b.tool_use_id)
      return
    }
    if (!WRITES.includes(b?.tool_name) || typeof b?.tool_use_id !== 'string') return
    const path = this.rel(i?.file_path ?? i?.notebook_path)
    if (b.hook_event_name === 'PreToolUse') this.put(b.tool_use_id, { agentKey, kind: 'file', path, text: String(i?.content ?? i?.new_string ?? i?.new_source ?? ''), state: 'waiting' })
    if (b.hook_event_name === 'PostToolUse') { this.put(b.tool_use_id, { state: 'done' }); if (path) { this.known([path]); this.made.set(path, Date.now()); this.authored([path], agentKey) } }
    if (b.hook_event_name === 'PostToolUseFailure' || b.hook_event_name === 'PermissionDenied') this.put(b.tool_use_id, { state: 'failed' })
  }
  /** A espera por uma aprovação não conta: o que a pessoa salvar nesse tempo não é do agente. */
  began(id: string) { if (this.calls.has(id)) this.calls.set(id, Date.now()) }
  private stampOf(path: string) { try { const s = statSync(isAbsolute(path) ? path : join(this.root!, path)); return Math.max(s.mtimeMs, s.birthtimeMs) } catch { return 0 } }
  /** Arquivos com origem já registrada, como os enviados pela pessoa. */
  known(paths: string[]) { if (this.root) for (const p of paths) this.credited.set(p, this.stampOf(p)) }
  /** Procura o que mudou na pasta enquanto a ferramenta rodava. */
  private collect(id: string, agentKey: string) {
    const start = this.calls.get(id), root = this.root; this.calls.delete(id); if (!start || !root) return
    this.queue = this.queue.then(async () => {
      const found = (await scan(root)).filter(f => f.touched >= start - 50 && this.credited.get(f.path) !== f.touched); if (!found.length) return
      for (const f of found) { this.credited.set(f.path, f.touched); this.made.set(f.path, Date.now()) }
      this.authored(found.map(f => f.path), agentKey)
      for (const f of found.slice(0, 20)) this.put(`g:${f.path}`, { agentKey, kind: 'file', path: f.path, state: 'done', at: Date.now() })
    }).catch(e => log('warn', 'Arquivos gerados não conferidos', e))
  }
  settled() { return this.queue }
  delta(id: string, tool: string, json: string) {
    if (!WRITES.includes(tool)) return
    this.put(id, { kind: 'file', path: this.rel(partialField(json, 'file_path')), text: partialField(json, tool === 'Write' ? 'content' : 'new_string') ?? '', state: 'writing' })
  }
  /** Nada continua "escrevendo" depois que o trabalho acaba ou é interrompido. */
  close() { for (const [id, i] of this.items) if (i.state === 'writing' || i.state === 'waiting') this.put(id, { state: i.kind === 'message' ? 'done' : 'failed' }) }
}
