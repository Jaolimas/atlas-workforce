import { toolLabel } from '../../shared/tools'
import { basename } from 'node:path'
import { redact } from '../logger'
import { MAIN_KEY } from './claudeProject'
import type { AdapterEvent } from './types'

const clip = (s: unknown, n = 160) => { const t = redact(typeof s === 'string' ? s : '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t }
const isDelegation = (tool: string) => tool === 'Agent' || tool === 'Task'

/** Resumo curto da ação. Nunca guarda conteúdo de arquivos nem a saída das ferramentas. */
export function describeTool(tool: string, input: any): string {
  if (!input || typeof input !== 'object') return ''
  if (isDelegation(tool)) return clip(input.description)
  if (input.file_path || input.notebook_path) return clip(basename(String(input.file_path ?? input.notebook_path)))
  if (tool === 'Bash' || tool === 'PowerShell') return clip(input.description || input.command, 100)
  return clip(input.description ?? input.query ?? input.pattern ?? input.url ?? '', 100)
}

/** Traduz os hooks oficiais do Claude Code (https://code.claude.com/docs/en/hooks) para eventos do ATLAS. */
export class HookTranslator {
  /** Chamadas ainda abertas por execução. Ferramentas podem rodar em paralelo, então cada pedido é casado pela entrada exata. */
  private calls = new Map<string, Map<string, string>>()
  private pending = new Map<string, { id: string; tool: string; call: string | null }[]>()
  private open = new Map<string, string>()
  private briefs = new Map<string, string[]>()
  readonly seenSessions = new Set<string>()
  private n = 0

  translate(h: any, now = Date.now()): AdapterEvent[] {
    if (!h || typeof h !== 'object' || typeof h.hook_event_name !== 'string' || typeof h.session_id !== 'string') return []
    this.seenSessions.add(h.session_id)
    const sub = typeof h.agent_id === 'string', runId: string = sub ? `${h.session_id}/${h.agent_id}` : h.session_id
    const agentKey = sub ? String(h.agent_type ?? 'subagente') : MAIN_KEY
    const ev = (id: string, type: AdapterEvent['type'], payload: AdapterEvent['payload'] = {}): AdapterEvent => ({ id, timestamp: now, agentKey, type, payload: { runId, agentLabel: agentKey, ...payload } })
    const once = (p: string) => `${p}:${runId}:${now}:${this.n++}`
    const sign = () => `${h.tool_name}\n${JSON.stringify(h.tool_input ?? null)}`
    /** Sem `call`, encerra todos os pedidos da execução. */
    const settle = (result: string, call?: string): AdapterEvent[] => {
      const list = this.pending.get(runId) ?? [], hit = list.filter(p => call === undefined || (p.call ? p.call === call : p.tool === h.tool_name))
      this.pending.set(runId, list.filter(p => !hit.includes(p)))
      if (call) this.calls.get(runId)?.delete(call)
      return hit.map(p => ev(`${p.id}:fim`, 'approval.resolved', { approvalId: p.id, result }))
    }
    const finish = (type: 'task.completed' | 'task.failed' | 'task.interrupted', payload: AdapterEvent['payload']) => {
      const taskId = this.open.get(runId); this.open.delete(runId); this.calls.delete(runId)
      const closed = settle('encerrada com a tarefa'); this.pending.delete(runId)
      return [...closed, ev(once('fim'), type, { taskId, ...payload })]
    }
    switch (h.hook_event_name) {
      case 'UserPromptSubmit': {
        const taskId = `p:${h.prompt_id ?? now}`
        this.open.set(runId, taskId)
        return [ev(taskId, 'task.running', { taskId, title: clip(h.prompt) || 'Pedido sem texto' })]
      }
      case 'SubagentStart': {
        const taskId = `s:${h.agent_id}:${now}`
        this.open.set(runId, taskId)
        const title = this.briefs.get(agentKey)?.shift() || `Tarefa delegada a ${agentKey}`
        return [ev(`${taskId}:ini`, 'agent.started', { title }), ev(taskId, 'task.running', { taskId, title })]
      }
      case 'PreToolUse': {
        const tool = String(h.tool_name), id = `t:${h.tool_use_id}`
        this.calls.set(runId, (this.calls.get(runId) ?? new Map()).set(String(h.tool_use_id), sign()))
        if (isDelegation(tool)) {
          const key = String(h.tool_input?.subagent_type ?? 'general-purpose')
          this.briefs.set(key, [...(this.briefs.get(key) ?? []), clip(h.tool_input?.description)].slice(-10))
        }
        return [ev(id, isDelegation(tool) ? 'tool.waiting' : 'tool.started', { tool, detail: describeTool(tool, h.tool_input) })]
      }
      case 'PostToolUse': return [...settle('autorizada e executada', String(h.tool_use_id)), ev(`t:${h.tool_use_id}:fim`, 'tool.completed', { tool: String(h.tool_name), detail: describeTool(h.tool_name, h.tool_input), durationMs: h.duration_ms })]
      case 'PostToolUseFailure': return [...settle('autorizada, mas a execução falhou', String(h.tool_use_id)), ev(`t:${h.tool_use_id}:fim`, 'tool.failed', { tool: String(h.tool_name), detail: clip(h.error), durationMs: h.duration_ms })]
      case 'PermissionRequest': {
        const list = this.pending.get(runId) ?? [], key = sign(), call = [...(this.calls.get(runId) ?? [])].find(([c, s]) => s === key && !list.some(p => p.call === c))?.[0] ?? null
        const id = call ? `a:t:${call}` : `a:${once('perm')}`
        this.pending.set(runId, [...list, { id, tool: String(h.tool_name), call }])
        return [ev(id, 'approval.pending', { approvalId: id, tool: String(h.tool_name), title: String(h.tool_name).startsWith('mcp__') ? toolLabel(String(h.tool_name)) : `Permissão para usar ${h.tool_name}`, detail: describeTool(h.tool_name, h.tool_input) })]
      }
      case 'PermissionDenied': return settle('negada', h.tool_use_id ? String(h.tool_use_id) : undefined)
      case 'SubagentStop': case 'Stop': return finish('task.completed', { result: clip(h.last_assistant_message, 400) })
      case 'StopFailure': return finish('task.failed', { detail: clip(`${h.error}${h.error_details ? ': ' + h.error_details : ''}`, 300) })
      case 'Interrupt': return finish('task.interrupted', {})
      case 'SessionEnd': return [...(this.open.has(runId) ? finish('task.interrupted', { detail: 'A sessão do Claude foi encerrada.' }) : []), ev(once('fimsessao'), 'session.ended')]
      default: return []
    }
  }
}

/** Traduz mensagens devolvidas pelas funções de sessão do Agent SDK (histórico e modo sem hooks). */
export function translateMessages(messages: any[], o: { agentKey: string; runId: string; fallbackTime: number; historical: boolean; openTask?: string | null }): { events: AdapterEvent[]; openTask: string | null } {
  const events: AdapterEvent[] = []
  let task = o.openTask ?? null
  const tools = new Map<string, string>()
  for (const m of messages) {
    const ts = Date.parse(m.timestamp ?? '') || o.fallbackTime
    const push = (id: string, type: AdapterEvent['type'], payload: AdapterEvent['payload']) => events.push({ id, timestamp: ts, agentKey: o.agentKey, type, historical: o.historical, payload: { runId: o.runId, agentLabel: o.agentKey, ...payload } })
    const content = m.message?.content
    const blocks: any[] = typeof content === 'string' ? [{ type: 'text', text: content }] : Array.isArray(content) ? content : []
    if (m.type === 'user' && !m.is_meta && !m.isCompactSummary) {
      const results = blocks.filter(b => b.type === 'tool_result')
      for (const r of results) push(`t:${r.tool_use_id}:fim`, r.is_error ? 'tool.failed' : 'tool.completed', { tool: tools.get(r.tool_use_id) })
      const text = blocks.filter(b => b.type === 'text').map(b => b.text).join(' ')
      if (!results.length && text.trim() && !text.trimStart().startsWith('<')) {
        if (task) push(`${task}:sub`, 'task.interrupted', { taskId: task, detail: 'Substituída por um novo pedido.' })
        task = `m:${m.uuid}`
        push(task, 'task.running', { taskId: task, title: clip(text) })
      }
    } else if (m.type === 'assistant') {
      for (const b of blocks) if (b.type === 'tool_use') { tools.set(b.id, b.name); push(`t:${b.id}`, isDelegation(b.name) ? 'tool.waiting' : 'tool.started', { tool: b.name, detail: describeTool(b.name, b.input) }) }
      if (m.message?.stop_reason === 'end_turn' && task) { push(`${task}:fim`, 'task.completed', { taskId: task, result: clip(blocks.filter(b => b.type === 'text').map(b => b.text).join(' '), 400) }); task = null }
    }
  }
  return { events, openTask: task }
}
