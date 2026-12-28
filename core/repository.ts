import type { ActivityEvent, EventPage, EventQuery } from '../shared/events'
import type { Agent, Approval, ChatChannel, ChatMessage, Company, Department, Preferences, RuntimeKind, SessionStatus, Task } from '../shared/types'
import { DEFAULT_PREFS } from '../shared/types'
import type { DB } from './db'

type Row = Record<string, any>
export interface SessionRow { id: string; status: SessionStatus; runtime: RuntimeKind; projectPath: string | null; token: string; createdAt: number }

/** Único ponto que fala SQL. Toda leitura exige sessionId, o que mantém as empresas isoladas. */
export class Repository {
  constructor(readonly db: DB) {}

  tx<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE')
    try { const r = fn(); this.db.exec('COMMIT'); return r } catch (e) { this.db.exec('ROLLBACK'); throw e }
  }

  // Sessões
  private toSession = (r: Row): SessionRow => ({ id: r.id, status: r.status, runtime: r.runtime, projectPath: r.project_path, token: r.ingest_token, createdAt: r.created_at })
  sessions() { return (this.db.prepare("SELECT * FROM sessions WHERE status <> 'removing' ORDER BY created_at").all() as Row[]).map(this.toSession) }
  session(id: string) { const r = this.db.prepare("SELECT * FROM sessions WHERE id = ? AND status <> 'removing'").get(id) as Row | undefined; return r ? this.toSession(r) : null }
  addSession(s: SessionRow) { this.db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(s.id, s.status, s.runtime, s.projectPath, s.token, s.createdAt) }
  activate(id: string, runtime: RuntimeKind, projectPath: string | null) { this.db.prepare("UPDATE sessions SET status = 'active', runtime = ?, project_path = ? WHERE id = ? AND status = 'draft'").run(runtime, projectPath, id) }
  removeSession(id: string) {
    this.tx(() => { this.db.prepare("UPDATE sessions SET status = 'removing' WHERE id = ?").run(id); this.db.prepare('DELETE FROM sessions WHERE id = ?').run(id) })
  }

  // Estrutura (só INSERT, e só enquanto a sessão é rascunho — ver triggers em db.ts)
  insertStructure(c: Company, deps: Department[], agents: Agent[]) {
    this.db.prepare('INSERT INTO companies VALUES (?,?,?,?,?,?)').run(c.id, c.sessionId, c.name, c.description, c.style, c.createdAt)
    const d = this.db.prepare('INSERT INTO departments VALUES (?,?,?,?,?,?,?,?)')
    for (const x of deps) d.run(x.id, x.sessionId, x.name, x.floor, x.officeModel, x.basis, x.managerId, x.managerBasis)
    const a = this.db.prepare('INSERT INTO agents VALUES (?,?,?,?,?,?,?,?)')
    for (const x of agents) {
      const { id, sessionId, departmentId, key, seat, isManager, appearanceSeed, ...data } = x
      a.run(id, sessionId, departmentId, key, seat, isManager ? 1 : 0, appearanceSeed, JSON.stringify(data))
    }
  }
  company(sid: string): Company | null {
    const r = this.db.prepare('SELECT * FROM companies WHERE session_id = ?').get(sid) as Row | undefined
    return r ? { id: r.id, sessionId: sid, name: r.name, description: r.description, style: r.style, createdAt: r.created_at } : null
  }
  departments(sid: string): Department[] {
    return (this.db.prepare('SELECT * FROM departments WHERE session_id = ? ORDER BY floor').all(sid) as Row[])
      .map(r => ({ id: r.id, sessionId: sid, name: r.name, floor: r.floor, officeModel: r.office_model, basis: r.basis, managerId: r.manager_id, managerBasis: r.manager_basis }))
  }
  agents(sid: string): Agent[] {
    return (this.db.prepare('SELECT a.* FROM agents a JOIN departments d ON d.id = a.department_id WHERE a.session_id = ? ORDER BY d.floor, a.is_manager DESC, a.seat').all(sid) as Row[])
      .map(r => ({ ...JSON.parse(r.data), id: r.id, sessionId: sid, departmentId: r.department_id, key: r.key, seat: r.seat, isManager: !!r.is_manager, appearanceSeed: r.appearance_seed }))
  }

  // Eventos
  /** Devolve false quando o evento já existia (reentrega após reconexão). */
  addEvent(e: ActivityEvent): boolean {
    return this.db.prepare('INSERT OR IGNORE INTO events (id, session_id, ts, agent_id, type, source, payload, historical) VALUES (?,?,?,?,?,?,?,?)')
      .run(e.id, e.sessionId, e.timestamp, e.agentId, e.type, e.source, JSON.stringify(e.payload), e.historical ? 1 : 0).changes === 1
  }
  events(sid: string, q: EventQuery): EventPage {
    const where = ['e.session_id = ?'], args: (string | number)[] = [sid]
    const add = (sql: string, ...v: (string | number)[]) => { where.push(sql); args.push(...v) }
    if (q.agentId) add('e.agent_id = ?', q.agentId)
    if (q.departmentId) add('e.agent_id IN (SELECT id FROM agents WHERE department_id = ? AND session_id = ?)', q.departmentId, sid)
    if (q.type) add('e.type = ?', q.type)
    if (q.group) add("e.type LIKE ? || '.%'", q.group)
    if (q.from) add('e.ts >= ?', q.from)
    if (q.to) add('e.ts <= ?', q.to)
    if (q.outcome === 'error') add("e.type LIKE '%.failed'")
    if (q.outcome === 'ok') add("e.type LIKE '%.completed'")
    if (q.outcome === 'waiting') add("(e.type LIKE '%.waiting' OR e.type = 'approval.pending')")
    const total = (this.db.prepare(`SELECT COUNT(*) n FROM events e WHERE ${where.join(' AND ')}`).get(...args) as Row).n as number
    if (q.cursor) { const [ts, seq] = q.cursor.split(':').map(Number); add('(e.ts < ? OR (e.ts = ? AND e.seq < ?))', ts, ts, seq) }
    const limit = Math.min(q.limit ?? 50, 200)
    const rows = this.db.prepare(`SELECT e.* FROM events e WHERE ${where.join(' AND ')} ORDER BY e.ts DESC, e.seq DESC LIMIT ?`).all(...args, limit + 1) as Row[]
    const page = rows.slice(0, limit), last = page.at(-1)
    return {
      total, nextCursor: rows.length > limit && last ? `${last.ts}:${last.seq}` : null,
      items: page.map(r => ({ id: r.id, timestamp: r.ts, sessionId: sid, agentId: r.agent_id, type: r.type, source: r.source, payload: JSON.parse(r.payload), historical: !!r.historical })),
    }
  }

  // Tarefas
  private toTask = (r: Row): Task => ({ id: r.id, sessionId: r.session_id, agentId: r.agent_id, title: r.title, status: r.status, startedAt: r.started_at, endedAt: r.ended_at, result: r.result })
  startTask(t: Task) { this.db.prepare('INSERT OR IGNORE INTO tasks VALUES (?,?,?,?,?,?,?,?)').run(t.id, t.sessionId, t.agentId, t.title, t.status, t.startedAt, t.endedAt, t.result) }
  endTask(sid: string, id: string, status: Task['status'], at: number, result: string | null) {
    this.db.prepare("UPDATE tasks SET status = ?, ended_at = ?, result = COALESCE(?, result) WHERE id = ? AND session_id = ? AND status = 'running'").run(status, at, result, id, sid)
  }
  tasks(sid: string, agentId?: string, limit = 50) {
    return (this.db.prepare(`SELECT * FROM tasks WHERE session_id = ? ${agentId ? 'AND agent_id = ?' : ''} ORDER BY started_at DESC LIMIT ?`).all(...(agentId ? [sid, agentId] : [sid]), limit) as Row[]).map(this.toTask)
  }
  taskCounts(sid: string) {
    const c: Record<string, number> = {}
    for (const r of this.db.prepare('SELECT status, COUNT(*) n FROM tasks WHERE session_id = ? GROUP BY status').all(sid) as Row[]) c[r.status] = r.n
    return c
  }

  // Aprovações: refletem o runtime. Não existe método para aprovar ou rejeitar.
  private toApproval = (r: Row): Approval => ({ id: r.id, sessionId: r.session_id, agentId: r.agent_id, title: r.title, description: r.description, context: r.context, status: r.status, createdAt: r.created_at, resolvedAt: r.resolved_at })
  openApproval(a: Approval) { this.db.prepare('INSERT OR IGNORE INTO approvals VALUES (?,?,?,?,?,?,?,?,?)').run(a.id, a.sessionId, a.agentId, a.title, a.description, a.context, a.status, a.createdAt, a.resolvedAt) }
  closeApproval(sid: string, id: string, status: Approval['status'], at: number) { this.db.prepare("UPDATE approvals SET status = ?, resolved_at = ? WHERE id = ? AND session_id = ? AND status = 'pending'").run(status, at, id, sid) }
  approvals(sid: string, limit = 200) { return (this.db.prepare("SELECT * FROM approvals WHERE session_id = ? ORDER BY status = 'pending' DESC, created_at DESC LIMIT ?").all(sid, limit) as Row[]).map(this.toApproval) }
  approval(sid: string, id: string) { const r = this.db.prepare('SELECT * FROM approvals WHERE session_id = ? AND id = ?').get(sid, id) as Row | undefined; return r ? this.toApproval(r) : null }
  eventPayload(sid: string, id: string) { const r = this.db.prepare('SELECT payload FROM events WHERE session_id = ? AND id = ?').get(sid, id) as Row | undefined; return r ? (JSON.parse(r.payload) as ActivityEvent['payload']) : null }
  pendingApprovals(sid: string) { return (this.db.prepare("SELECT COUNT(*) n FROM approvals WHERE session_id = ? AND status = 'pending'").get(sid) as Row).n as number }

  /** Ao reabrir, não dá para afirmar que o que estava rodando continua: marca como interrompido. */
  closeDangling(sid: string, at: number) {
    this.db.prepare("UPDATE tasks SET status = 'interrupted', ended_at = ?, result = 'O ATLAS foi fechado antes do fim desta tarefa.' WHERE session_id = ? AND status = 'running'").run(at, sid)
    this.db.prepare("UPDATE approvals SET status = 'expired', resolved_at = ? WHERE session_id = ? AND status = 'pending'").run(at, sid)
  }
  saveStatus(sid: string, s: { agentId: string; state: string; task: string | null; tool: string | null; since: number; lastEventAt: number | null }) {
    this.db.prepare('INSERT INTO agent_status VALUES (?,?,?,?,?,?,?) ON CONFLICT (agent_id) DO UPDATE SET state = excluded.state, task = excluded.task, tool = excluded.tool, since = excluded.since, last_event_at = excluded.last_event_at')
      .run(s.agentId, sid, s.state, s.task, s.tool, s.since, s.lastEventAt)
  }
  lastEventAt(sid: string) {
    return new Map((this.db.prepare('SELECT agent_id, MAX(ts) t FROM events WHERE session_id = ? AND agent_id IS NOT NULL GROUP BY agent_id').all(sid) as Row[]).map(r => [r.agent_id as string, r.t as number]))
  }

  // Chat
  addMessage(m: ChatMessage) { this.db.prepare('INSERT INTO chat_messages VALUES (?,?,?,?,?,?,?)').run(m.id, m.sessionId, m.channel, m.role, m.text, m.createdAt, m.error ?? null) }
  messages(sid: string, channel: ChatChannel, limit = 200): ChatMessage[] {
    return (this.db.prepare('SELECT * FROM (SELECT * FROM chat_messages WHERE session_id = ? AND channel = ? ORDER BY created_at DESC LIMIT ?) ORDER BY created_at').all(sid, channel, limit) as Row[])
      .map(r => ({ id: r.id, sessionId: sid, channel, role: r.role, text: r.text, createdAt: r.created_at, error: r.error }))
  }
  clearMessages(sid: string, channel: ChatChannel) { this.db.prepare('DELETE FROM chat_messages WHERE session_id = ? AND channel = ?').run(sid, channel) }

  // Configurações
  setting<T>(key: string): T | null { const r = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as Row | undefined; return r ? JSON.parse(r.value) : null }
  setSetting(key: string, value: unknown) {
    if (value === null) this.db.prepare('DELETE FROM settings WHERE key = ?').run(key)
    else this.db.prepare('INSERT INTO settings VALUES (?,?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, JSON.stringify(value))
  }
  prefs(): Preferences { return { ...DEFAULT_PREFS, ...this.setting<Partial<Preferences>>('prefs') } }
}
