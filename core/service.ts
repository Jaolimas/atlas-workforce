import { randomBytes, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { assignSeeds } from '../shared/appearance'
import type { ActivityEvent, EventQuery, LiveUpdate } from '../shared/events'
import type { Agent, AgentStatus, CompanyProposal, Department, LinkStatus, Metrics, OfficeStyle, Preferences, RuntimeKind, Session, Snapshot } from '../shared/types'
import { LIMITS, officeModelFor } from '../shared/types'
import { log, redact } from './logger'
import { provisionProject } from './provision'
import { Repository, type SessionRow } from './repository'
import { discoverProject, readMemory } from './runtimes/claudeProject'
import { ClaudeRuntime, setHooks } from './runtimes/claudeRuntime'
import { DemoRuntime, GenericRuntime, demoProposal } from './runtimes/demo'
import { IngestServer, type ExternalEvent } from './runtimes/ingestServer'
import type { AdapterEvent, AgentRuntime } from './runtimes/types'
import { StateTracker } from './state'

/** Erro esperado, com mensagem pronta para o usuário. */
export class UserError extends Error {}

/** O que a interface pode ajustar numa proposta. Agentes, caminhos e ferramentas vêm sempre do processo principal. */
export interface ProposalEdit { name: string; description: string; style: OfficeStyle; departments: { name: string; managerKey: string | null; agentKeys: string[] }[] }

interface Live { row: SessionRow; agents: Agent[]; byKey: Map<string, Agent>; tracker: StateTracker; runtime: AgentRuntime; link: LinkStatus; queue: ActivityEvent[]; dirty: Map<string, AgentStatus> }

const STALE_AFTER = 30 * 60_000
const DEFAULT_PORT = 47821

export class AtlasService {
  private live = new Map<string, Live>()
  private proposals = new Map<string, CompanyProposal>()
  private server: IngestServer
  private timers: NodeJS.Timeout[] = []
  onUpdate: (u: LiveUpdate) => void = () => {}
  onSessions: () => void = () => {}

  constructor(readonly repo: Repository, private opts: { demoSpeed?: number } = {}) {
    this.server = new IngestServer({
      sessions: () => [...this.live.values()].map(l => ({ id: l.row.id, token: l.row.token })),
      hook: (id, body) => { const rt = this.live.get(id)?.runtime; if (rt instanceof ClaudeRuntime) rt.hook(body) },
      events: (id, list) => this.ingest(id, 'externo', list.map((e: ExternalEvent) => ({ ...e, timestamp: e.timestamp ?? Date.now() }))),
    })
  }

  async start() {
    try {
      const port = await this.server.listen(this.repo.setting<number>('ingestPort') ?? DEFAULT_PORT)
      this.repo.setSetting('ingestPort', port)
    } catch (e) { log('error', 'Servidor local de eventos indisponível', e) }
    for (const s of this.repo.sessions()) if (s.status === 'active') this.open(s)
    this.timers.push(setInterval(() => this.flush(), 120), setInterval(() => this.sweep(), 60_000))
  }

  stop() {
    for (const t of this.timers) clearInterval(t)
    this.flush()
    for (const l of this.live.values()) {
      l.runtime.stop()
      // Sem o ATLAS aberto, os hooks só atrasariam o Claude. Eles voltam na próxima abertura.
      if (this.hooksOn(l.row.id) && l.row.projectPath) try { setHooks(l.row.projectPath, null) } catch (e) { log('warn', 'Não foi possível desligar os hooks', e) }
    }
    this.live.clear()
    this.server.close()
  }

  // Sessões ------------------------------------------------------------------------------------
  sessions(): (Session & { name: string | null; agents: number })[] {
    return this.repo.sessions().map(r => ({ ...this.view(r), name: this.repo.company(r.id)?.name ?? null, agents: this.live.get(r.id)?.agents.length ?? 0 }))
  }
  private view(r: SessionRow): Session {
    return { id: r.id, status: r.status, runtime: r.runtime, projectPath: r.projectPath, createdAt: r.createdAt, link: this.live.get(r.id)?.link ?? { state: 'disconnected', detail: 'Configuração não concluída', hooks: false, lastEventAt: null } }
  }

  createDraft(): string {
    if (this.repo.sessions().length >= LIMITS.sessions) throw new UserError(`O ATLAS comporta até ${LIMITS.sessions} sessões. Remova uma para criar outra.`)
    const id = randomUUID()
    this.repo.addSession({ id, status: 'draft', runtime: 'claude', projectPath: null, token: randomBytes(24).toString('base64url'), createdAt: Date.now() })
    this.onSessions()
    return id
  }

  removeSession(id: string) {
    const l = this.live.get(id)
    if (l) {
      l.runtime.stop()
      if (this.hooksOn(id) && l.row.projectPath) try { setHooks(l.row.projectPath, null) } catch (e) { log('warn', 'Hooks não removidos', e) }
      this.live.delete(id)
    }
    this.proposals.delete(id)
    this.repo.setSetting(`hooks:${id}`, null)
    this.repo.removeSession(id)
    if (this.repo.prefs().activeSessionId === id) this.setPrefs({ activeSessionId: null })
    this.onSessions()
  }

  // Propostas ----------------------------------------------------------------------------------
  private draft(id: string) {
    const s = this.repo.session(id)
    if (!s) throw new UserError('Sessão não encontrada.')
    if (s.status !== 'draft') throw new UserError('Esta empresa já foi criada e não pode mais ser alterada.')
    return s
  }
  proposal(id: string) { return this.proposals.get(id) ?? null }
  setProposal(id: string, p: CompanyProposal) { this.draft(id); this.proposals.set(id, p); return p }
  proposeFromProject(id: string, path: string, includeUserAgents: boolean) { return this.setProposal(id, discoverProject(path, { includeUserAgents })) }
  proposeDemo(id: string) { return this.setProposal(id, demoProposal()) }

  /** Cria a empresa. Depois daqui a estrutura fica travada no banco. */
  commit(id: string, edit: ProposalEdit, folder: string | null): Snapshot {
    const draft = this.draft(id), base = this.proposals.get(id)
    if (!base) throw new UserError('Não há proposta para confirmar.')
    const byKey = new Map(base.agents.map(a => [a.key, a])), used = new Set<string>()
    if (!edit.departments.length || edit.departments.length > LIMITS.departments) throw new UserError(`A empresa precisa ter de 1 a ${LIMITS.departments} departamentos.`)
    for (const d of edit.departments) {
      if (d.agentKeys.length > LIMITS.agentsPerDepartment) throw new UserError(`"${d.name}" tem mais de ${LIMITS.agentsPerDepartment} agentes.`)
      if (!d.agentKeys.length && !d.managerKey) throw new UserError(`"${d.name}" está vazio.`)
      for (const k of [d.managerKey, ...d.agentKeys]) if (k) {
        if (!byKey.has(k)) throw new UserError('A proposta contém um agente desconhecido.')
        if (used.has(k)) throw new UserError(`"${byKey.get(k)!.name}" está em dois lugares.`)
        used.add(k)
      }
    }
    if (new Set(edit.departments.map(d => d.name.trim().toLowerCase())).size !== edit.departments.length) throw new UserError('Há departamentos com o mesmo nome.')

    let projectPath = base.projectPath
    if (base.runtime === 'claude' && !projectPath) {
      if (!folder) throw new UserError('Escolha a pasta onde o projeto da empresa será criado.')
      try {
        provisionProject(folder, { ...base, name: edit.name, description: edit.description, departments: edit.departments.map(d => ({ ...d, basis: '', managerBasis: null })) })
      } catch (e) { throw new UserError(e instanceof Error ? e.message : 'Falha ao criar o projeto.') }
      // Relê do disco: a empresa cadastrada é exatamente o que existe no projeto.
      const found = discoverProject(folder)
      projectPath = found.projectPath
      for (const a of found.agents) byKey.set(a.key, { ...a, name: byKey.get(a.key)?.name ?? a.name, role: byKey.get(a.key)?.role ?? a.role })
      if (!used.has('claude:main')) { // sessão principal: quem recebe os pedidos
        const slot = edit.departments.find(d => d.agentKeys.length < LIMITS.agentsPerDepartment)
        if (slot) slot.agentKeys = [...slot.agentKeys, 'claude:main']
      }
    }

    const now = Date.now(), agents: Agent[] = []
    const departments: Department[] = edit.departments.map((d, i) => {
      const depId = randomUUID(), src = base.departments.find(x => x.managerKey === d.managerKey && d.managerKey)
      const add = (key: string, seat: number, isManager: boolean) => {
        const { instructions: _omit, ...a } = byKey.get(key)!
        const agent: Agent = { ...a, id: randomUUID(), sessionId: id, departmentId: depId, isManager, seat, appearanceSeed: 0 }
        agents.push(agent)
        return agent
      }
      const manager = d.managerKey ? add(d.managerKey, 0, true) : null
      d.agentKeys.forEach((k, n) => add(k, n + 1, false))
      return {
        id: depId, sessionId: id, name: d.name.trim(), floor: i + 1, officeModel: officeModelFor(edit.style, i + 1),
        basis: base.departments.find(x => x.name === d.name)?.basis ?? 'definido por você na criação', managerId: manager?.id ?? null, managerBasis: manager ? (src?.managerBasis ?? 'proposed') : null,
      }
    })
    const seeds = assignSeeds(agents.map(a => `${edit.name}/${a.key}`))
    agents.forEach(a => { a.appearanceSeed = seeds.get(`${edit.name}/${a.key}`)! })
    this.repo.tx(() => {
      this.repo.insertStructure({ id: randomUUID(), sessionId: id, name: edit.name.trim(), description: edit.description.trim(), style: edit.style, createdAt: now }, departments, agents)
      this.repo.activate(id, base.runtime, projectPath)
    })
    this.proposals.delete(id)
    this.open({ ...draft, status: 'active', runtime: base.runtime, projectPath })
    this.setPrefs({ activeSessionId: id })
    this.onSessions()
    return this.snapshot(id)
  }

  // Tempo real ---------------------------------------------------------------------------------
  private makeRuntime(kind: RuntimeKind): AgentRuntime {
    return kind === 'claude' ? new ClaudeRuntime() : kind === 'demo' ? new DemoRuntime(7, this.opts.demoSpeed ?? 1) : new GenericRuntime()
  }
  private open(row: SessionRow) {
    this.repo.closeDangling(row.id, Date.now())
    this.repo.db.prepare('DELETE FROM events WHERE session_id = ? AND ts < ?').run(row.id, Date.now() - 180 * 86_400_000)
    const agents = this.repo.agents(row.id), last = this.repo.lastEventAt(row.id), tracker = new StateTracker()
    for (const a of agents) tracker.register(a.id, 'disconnected', last.get(a.id) ?? null)
    const l: Live = {
      row, agents, byKey: new Map(agents.map(a => [a.key, a])), tracker, runtime: this.makeRuntime(row.runtime), queue: [], dirty: new Map(),
      link: { state: 'disconnected', detail: 'Conectando…', hooks: false, lastEventAt: Math.max(0, ...last.values()) || null },
    }
    this.live.set(row.id, l)
    if (this.hooksOn(row.id)) try { this.writeHooks(row.id, true) } catch (e) { log('warn', 'Hooks não reativados', e) }
    void l.runtime.start({
      sessionId: row.id, projectPath: row.projectPath, agentKeys: agents.map(a => a.key),
      emit: (source, events) => { if (this.live.get(row.id) === l) this.ingest(row.id, source, events) },
      link: s => {
        if (this.live.get(row.id) !== l || (l.link.state === s.state && l.link.detail === s.detail)) return
        const was = l.link.state
        l.link = { ...l.link, ...s }
        if (s.state && s.state !== was) for (const x of tracker.setBase(s.state === 'connected' ? 'idle' : 'disconnected')) l.dirty.set(x.agentId, x)
        this.onSessions()
      },
    })
  }

  ingest(sessionId: string, source: string, events: AdapterEvent[]) {
    const l = this.live.get(sessionId)
    if (!l) return
    this.repo.tx(() => {
      for (const a of events) {
        const agent = l.byKey.get(a.agentKey)
        const payload = Object.fromEntries(Object.entries({ ...a.payload, agentLabel: a.agentKey }).map(([k, v]) => [k, typeof v === 'string' ? redact(v) : v]).filter(([, v]) => v !== undefined && v !== '')) as ActivityEvent['payload']
        const ev: ActivityEvent = { id: a.id, timestamp: Math.min(a.timestamp, Date.now()), sessionId, agentId: agent?.id ?? null, type: a.type, source, payload, historical: a.historical }
        if (!this.repo.addEvent(ev)) continue // reentrega: já processado
        this.project(ev)
        const st = l.tracker.apply(ev)
        if (st) { l.dirty.set(st.agentId, st); this.repo.saveStatus(sessionId, st) }
        l.link.lastEventAt = Math.max(l.link.lastEventAt ?? 0, ev.timestamp)
        l.queue.push(ev)
      }
    })
  }

  /** Mantém tarefas e aprovações coerentes com o fluxo de eventos. */
  private project(e: ActivityEvent) {
    const p = e.payload
    if (e.type === 'task.running' && e.agentId) this.repo.startTask({ id: p.taskId ?? e.id, sessionId: e.sessionId, agentId: e.agentId, title: p.title ?? 'Tarefa sem título', status: 'running', startedAt: e.timestamp, endedAt: null, result: null })
    if (p.taskId && (e.type === 'task.completed' || e.type === 'task.failed' || e.type === 'task.interrupted'))
      this.repo.endTask(e.sessionId, p.taskId, e.type.slice(5) as 'completed', e.timestamp, p.result ?? p.detail ?? null)
    if (e.type === 'approval.pending') this.repo.openApproval({ id: p.approvalId ?? e.id, sessionId: e.sessionId, agentId: e.agentId, title: p.title ?? 'Aprovação', description: p.detail ?? '', context: [p.tool && `Ferramenta: ${p.tool}`, p.agentLabel && `Agente: ${p.agentLabel}`].filter(Boolean).join('\n'), status: e.historical ? 'expired' : 'pending', createdAt: e.timestamp, resolvedAt: null })
    if (e.type === 'approval.resolved' && p.approvalId) this.repo.closeApproval(e.sessionId, p.approvalId, 'resolved', e.timestamp)
  }

  private flush() {
    for (const l of this.live.values()) {
      if (!l.queue.length && !l.dirty.size) continue
      const u: LiveUpdate = { sessionId: l.row.id, events: l.queue.splice(0).filter(e => !e.historical).slice(-100), status: [...l.dirty.values()], metrics: this.metrics(l.row.id), approvals: this.repo.approvals(l.row.id, 100) }
      l.dirty.clear()
      this.onUpdate(u)
    }
  }
  private sweep() {
    for (const l of this.live.values()) {
      const stale = l.tracker.stale(Date.now() - STALE_AFTER)
      if (stale.length) this.ingest(l.row.id, 'atlas', stale.map(s => ({ id: `stale:${s.runId}:${Date.now()}`, timestamp: Date.now(), agentKey: l.agents.find(a => a.id === s.agentId)!.key, type: 'agent.idle', payload: { runId: s.runId, detail: 'Sem sinal há 30 minutos.' } })))
    }
  }

  // Consultas ----------------------------------------------------------------------------------
  private need(id: string) { const l = this.live.get(id); if (!l) throw new UserError('Sessão não encontrada ou ainda em configuração.'); return l }
  metrics(id: string): Metrics {
    const l = this.need(id), c = this.repo.taskCounts(id)
    const m: Metrics = { agents: l.agents.length, working: 0, waiting: 0, idle: 0, error: 0, disconnected: 0, tasksRunning: c.running ?? 0, tasksCompleted: c.completed ?? 0, tasksFailed: c.failed ?? 0, approvalsPending: this.repo.pendingApprovals(id) }
    for (const s of l.tracker.all()) m[s.state]++
    return m
  }
  snapshot(id: string): Snapshot {
    const l = this.need(id)
    return { session: this.view(l.row), company: this.repo.company(id)!, departments: this.repo.departments(id), agents: l.agents, status: l.tracker.all(), metrics: this.metrics(id) }
  }
  events(id: string, q: EventQuery) { this.need(id); return this.repo.events(id, q) }
  tasks(id: string, agentId?: string) { this.need(id); return this.repo.tasks(id, agentId) }
  approvals(id: string) { this.need(id); return this.repo.approvals(id) }
  memory(id: string, agentId: string) {
    const l = this.need(id), a = l.agents.find(x => x.id === agentId)
    if (!a) throw new UserError('Agente não encontrado nesta sessão.')
    return readMemory(a, l.row.projectPath)
  }

  // Conexão e preferências ---------------------------------------------------------------------
  private hooksOn(id: string) { return this.repo.setting<boolean>(`hooks:${id}`) === true }
  private writeHooks(id: string, on: boolean) {
    const l = this.need(id)
    if (l.row.runtime !== 'claude' || !l.row.projectPath || !existsSync(l.row.projectPath)) throw new UserError('Esta sessão não tem um projeto do Claude Code acessível.')
    if (on && !this.server.port) throw new UserError('O receptor local de eventos não iniciou. Reinicie o ATLAS.')
    setHooks(l.row.projectPath, on ? `http://127.0.0.1:${this.server.port}/hooks/${l.row.token}` : null)
    l.link = { ...l.link, hooks: on }
  }
  setHooks(id: string, on: boolean) {
    try { this.writeHooks(id, on) } catch (e) { throw e instanceof UserError ? e : new UserError(e instanceof Error ? e.message : 'Não foi possível alterar os hooks.') }
    this.repo.setSetting(`hooks:${id}`, on || null)
    this.onSessions()
  }
  endpoint(id: string) { const l = this.need(id); return `http://127.0.0.1:${this.server.port}/v1/${l.row.token}/events` }
  prefs() { return this.repo.prefs() }
  setPrefs(p: Partial<Preferences>) { this.repo.setSetting('prefs', { ...this.repo.prefs(), ...p }); return this.repo.prefs() }
}
