import type { ActivityEvent } from '../shared/events'
import type { AgentStatus, OperationalState } from '../shared/types'

interface Run { state: 'working' | 'waiting'; task: string | null; tool: string | null; at: number }
interface Entry { runs: Map<string, Run>; error: string | null; base: 'idle' | 'disconnected'; last: number | null; status: AgentStatus }

/**
 * Deriva o estado operacional a partir de eventos reais. O mesmo agente pode estar rodando
 * em várias execuções ao mesmo tempo (dois subagentes do mesmo tipo), então cada execução
 * é acompanhada separadamente e o estado exibido é o agregado.
 */
export class StateTracker {
  private agents = new Map<string, Entry>()

  register(agentId: string, base: 'idle' | 'disconnected', last: number | null = null) {
    this.agents.set(agentId, { runs: new Map(), error: null, base, last, status: { agentId, state: base, task: null, tool: null, since: Date.now(), lastEventAt: last } })
  }
  get(agentId: string) { return this.agents.get(agentId)?.status }
  all() { return [...this.agents.values()].map(e => e.status) }

  setBase(base: 'idle' | 'disconnected'): AgentStatus[] {
    const out: AgentStatus[] = []
    for (const e of this.agents.values()) { e.base = base; if (base === 'disconnected') { e.runs.clear(); e.error = null } const s = this.commit(e, Date.now()); if (s) out.push(s) }
    return out
  }

  apply(ev: ActivityEvent): AgentStatus | null {
    if (ev.historical || !ev.agentId) return null
    const e = this.agents.get(ev.agentId)
    if (!e) return null
    const id = ev.payload.runId ?? 'default', now = ev.timestamp
    const run = e.runs.get(id)
    const open = (state: Run['state'], patch: Partial<Run> = {}) => {
      e.error = null
      e.runs.set(id, { state, task: run?.task ?? ev.payload.title ?? null, tool: null, ...patch, at: now })
    }
    e.last = now
    e.base = 'idle'
    switch (ev.type) {
      case 'agent.started': case 'task.running': open('working', { task: ev.payload.title ?? run?.task ?? null }); break
      case 'tool.started': open('working', { tool: ev.payload.tool ?? null, task: run?.task ?? null }); break
      case 'tool.completed': case 'tool.failed': if (run) open('working'); break
      case 'tool.waiting': case 'agent.waiting': case 'approval.pending': open('waiting', { tool: ev.payload.tool ?? null, task: run?.task ?? null }); break
      case 'approval.resolved': if (run) open('working'); break
      case 'task.completed': case 'task.interrupted': case 'agent.idle': case 'session.ended': e.runs.delete(id); if (ev.type !== 'agent.idle' || !e.error) e.error = null; break
      case 'task.failed': e.runs.delete(id); e.error = ev.payload.detail ?? ev.payload.result ?? 'Erro sem detalhes'; break
      case 'agent.disconnected': e.runs.clear(); e.error = null; e.base = 'disconnected'; break
      case 'session.started': break
    }
    return this.commit(e, now)
  }

  /** Execuções sem nenhum sinal há muito tempo: não podemos continuar afirmando que trabalham. */
  stale(before: number): { agentId: string; runId: string }[] {
    const out: { agentId: string; runId: string }[] = []
    for (const [agentId, e] of this.agents) for (const [runId, r] of e.runs) if (r.at < before) out.push({ agentId, runId })
    return out
  }

  private commit(e: Entry, now: number): AgentStatus | null {
    const runs = [...e.runs.values()].sort((a, b) => b.at - a.at)
    const lead = runs.find(r => r.state === 'working') ?? runs[0]
    const state: OperationalState = lead ? lead.state : e.error ? 'error' : e.base
    const next: AgentStatus = {
      agentId: e.status.agentId, state, task: lead ? lead.task : e.error, tool: lead?.tool ?? null,
      since: state === e.status.state ? e.status.since : now, lastEventAt: e.last,
    }
    const changed = next.state !== e.status.state || next.task !== e.status.task || next.tool !== e.status.tool || next.lastEventAt !== e.status.lastEventAt
    e.status = next
    return changed ? next : null
  }
}
