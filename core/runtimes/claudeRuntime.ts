import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { ApprovalRequest, ClaudeSessionInfo } from '../../shared/types'
import { answerable, describeRequest } from '../approval'
import { log } from '../logger'
import { MAIN_KEY } from './claudeProject'
import { HookTranslator, translateMessages } from './claudeTranslate'
import type { AdapterContext, AdapterEvent, AgentRuntime, Decision } from './types'

const sdk = () => import('@anthropic-ai/claude-agent-sdk')

export async function listClaudeSessions(limit = 60): Promise<ClaudeSessionInfo[]> {
  const { listSessions } = await sdk()
  return (await listSessions({ limit })).map(s => ({ id: s.sessionId, title: (s.customTitle || s.summary || 'Sem título').slice(0, 140), projectPath: s.cwd ?? null, lastModified: s.lastModified }))
}

export const refusal = (d: Decision) => `A pessoa recusou este pedido no ATLAS.${d.note ? ` Motivo: ${d.note}` : ''}`
const LIVE_WINDOW = 120_000, HISTORY_SESSIONS = 8, HISTORY_MESSAGES = 400

interface Cursor { modified: number; main: number; task: string | null; subs: Map<string, { count: number; task: string | null; key: string }> }

/**
 * Observa um projeto Claude Code por duas vias oficiais:
 *  1. hooks HTTP (tempo real), entregues pelo IngestServer em `hook()`;
 *  2. funções de sessão do Agent SDK (histórico e acompanhamento sem hooks).
 * Uma sessão que já chega por hooks é ignorada pela via 2, para não duplicar.
 */
export class ClaudeRuntime implements AgentRuntime {
  readonly kind = 'claude'
  private translator = new HookTranslator()
  private cursors = new Map<string, Cursor>()
  private timer: NodeJS.Timeout | null = null
  private stopped = false
  private ctx!: AdapterContext

  async start(ctx: AdapterContext) {
    this.ctx = ctx
    if (!ctx.projectPath || !existsSync(ctx.projectPath)) { ctx.link({ state: 'error', detail: 'A pasta do projeto não foi encontrada.' }); return }
    void this.tick(true)
  }
  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer) }

  /** Para um pedido de permissão, a resposta HTTP fica aberta até alguém decidir. Nos demais, devolve na hora, sem corpo. */
  hook(body: any, closed: Promise<void>): Promise<object | null> | null {
    return this.request(body, closed)?.then(d => d && { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: d.allow ? { behavior: 'allow' } : { behavior: 'deny', message: refusal(d) } } }) ?? null
  }
  /** Mesmo caminho dos hooks HTTP, usado também pelo trabalho comandado na aba do Claude. `extra` completa o que a pessoa vê. */
  request(body: any, closed: Promise<void>, extra: { show?: Record<string, unknown> } & Pick<ApprovalRequest, 'inside' | 'always'> = {}): Promise<Decision | null> | null {
    const events = this.translator.translate(body)
    if (events.length) this.ctx.emit('claude-hooks', events)
    const id = body?.hook_event_name === 'PermissionRequest' ? events.find(e => e.type === 'approval.pending')?.payload.approvalId : null
    if (!id || !answerable(String(body.tool_name))) return null
    const { show, ...flags } = extra
    return new Promise(done => {
      this.ctx.hold(id, { ...describeRequest(String(body.tool_name), show ?? body.tool_input, typeof body.cwd === 'string' ? body.cwd : this.ctx.projectPath), ...flags }, done)
      void closed.then(() => { this.ctx.drop(id); done(null) })
    })
  }
  /** Conversas conduzidas pelo ATLAS já chegaram ao vivo: o histórico delas não é lido de novo. */
  known(ids: string[]) { for (const id of ids) this.translator.seenSessions.add(id) }

  private async tick(first = false) {
    let wait = 4000
    try {
      const { listSessions } = await sdk()
      const t0 = Date.now()
      const sessions = await listSessions({ dir: this.ctx.projectPath!, limit: HISTORY_SESSIONS })
      for (const s of sessions) {
        if (this.stopped) return
        const c = this.cursors.get(s.sessionId)
        if (this.translator.seenSessions.has(s.sessionId) || c?.modified === s.lastModified) continue
        await this.read(s.sessionId, s.lastModified, first || Date.now() - s.lastModified > LIVE_WINDOW)
      }
      wait = Math.max(4000, (Date.now() - t0) * 8) // projetos enormes são consultados com menos frequência
      this.ctx.link({ state: 'connected', detail: sessions.length ? `Acompanhando ${this.ctx.projectPath}` : 'Conectado. Nenhuma sessão do Claude neste projeto ainda.' })
    } catch (e) {
      log('warn', 'Falha ao consultar sessões do Claude', e)
      this.ctx.link({ state: 'error', detail: 'Não foi possível consultar as sessões do Claude neste projeto.' })
      wait = 15_000
    }
    if (!this.stopped) this.timer = setTimeout(() => this.tick(), wait)
  }

  private async read(id: string, modified: number, historical: boolean) {
    const { getSessionMessages, listSubagents, getSubagentMessages } = await sdk()
    const dir = this.ctx.projectPath!
    const all: any[] = await getSessionMessages(id, { dir })
    const c: Cursor = this.cursors.get(id) ?? { modified: 0, main: Math.max(0, all.length - HISTORY_MESSAGES), task: null, subs: new Map() }
    const out: AdapterEvent[] = []
    const main = translateMessages(all.slice(c.main), { agentKey: MAIN_KEY, runId: id, fallbackTime: modified, historical, openTask: c.task })
    c.main = all.length; c.task = main.openTask; c.modified = modified
    out.push(...main.events)

    const types = new Map<string, string>()
    for (const m of all) if (m.type === 'assistant' && Array.isArray(m.message?.content)) for (const b of m.message.content) if (b.type === 'tool_use' && b.input?.subagent_type) types.set(b.id, b.input.subagent_type)
    for (const agentId of await listSubagents(id, { dir })) {
      const prev = c.subs.get(agentId)
      const msgs: any[] = await getSubagentMessages(id, agentId, { dir, offset: prev?.count ?? 0 })
      if (!msgs.length) continue
      const key = prev?.key ?? types.get(msgs[0].parent_tool_use_id) ?? `subagente ${agentId.slice(0, 8)}`
      const r = translateMessages(msgs, { agentKey: key, runId: `${id}/${agentId}`, fallbackTime: modified, historical, openTask: prev?.task })
      c.subs.set(agentId, { count: (prev?.count ?? 0) + msgs.length, task: r.openTask, key })
      out.push(...r.events)
    }
    this.cursors.set(id, c)
    if (out.length) this.ctx.emit('claude-sessions', out.sort((a, b) => a.timestamp - b.timestamp))
  }
}

// Hooks no projeto -----------------------------------------------------------------------------

const HOOK_EVENTS = ['UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'PermissionRequest', 'PermissionDenied', 'SubagentStart', 'SubagentStop', 'Stop', 'StopFailure', 'SessionEnd']
/** Segundos que o Claude espera por uma decisão no ATLAS. Depois disso, ele pergunta na própria janela. */
const APPROVAL_WAIT = 3600
const OURS = /^http:\/\/127\.0\.0\.1:\d+\/hooks\//
const settingsPath = (project: string) => join(project, '.claude', 'settings.local.json')

function stripOurs(hooks: any) {
  const out: any = {}
  for (const [name, groups] of Object.entries(hooks ?? {})) {
    if (!Array.isArray(groups)) { out[name] = groups; continue }
    const keep = groups.map((g: any) => ({ ...g, hooks: (g.hooks ?? []).filter((h: any) => !(h.type === 'http' && OURS.test(h.url ?? ''))) })).filter((g: any) => g.hooks.length)
    if (keep.length) out[name] = keep
  }
  return out
}

/** Liga ou desliga os hooks do ATLAS em settings.local.json, preservando tudo o que já existir lá. */
export function setHooks(project: string, url: string | null) {
  const file = settingsPath(project)
  if (!existsSync(file) && !url) return
  let current: any = {}
  if (existsSync(file)) {
    const raw = readFileSync(file, 'utf8')
    try { current = raw.trim() ? JSON.parse(raw) : {} } catch { throw new Error('O arquivo .claude/settings.local.json do projeto não é um JSON válido. Corrija-o antes de conectar.') }
    if (!existsSync(file + '.atlas-backup')) copyFileSync(file, file + '.atlas-backup')
  }
  const hooks = stripOurs(current.hooks)
  if (url) for (const e of HOOK_EVENTS) hooks[e] = [...(hooks[e] ?? []), { hooks: [{ type: 'http', url, timeout: e === 'PermissionRequest' ? APPROVAL_WAIT : 2 }] }]
  if (Object.keys(hooks).length) current.hooks = hooks; else delete current.hooks
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(current, null, 2) + '\n')
}
