import type { AgentStatus, Approval, Metrics } from './types'

/** Contrato único de eventos. Todo runtime é traduzido para isto por um adaptador. */
export const EVENT_TYPES = [
  'agent.started', 'agent.idle', 'agent.waiting', 'agent.disconnected',
  'task.running', 'task.completed', 'task.failed', 'task.interrupted',
  'tool.started', 'tool.completed', 'tool.failed', 'tool.waiting',
  'approval.pending', 'approval.resolved',
  'session.started', 'session.ended',
] as const
export type EventType = (typeof EVENT_TYPES)[number]

export interface ActivityEvent {
  id: string
  timestamp: number
  sessionId: string
  /** null quando o evento veio de um agente que não faz parte da empresa cadastrada. */
  agentId: string | null
  type: EventType
  source: string
  payload: EventPayload
  /** true = importado do histórico; não altera o estado atual. */
  historical?: boolean
}
export interface EventPayload {
  title?: string; tool?: string; detail?: string; result?: string; taskId?: string; approvalId?: string; durationMs?: number; agentLabel?: string; runId?: string; decision?: 'approved' | 'denied'
}

export const EVENT_LABEL: Record<EventType, string> = {
  'agent.started': 'Agente iniciado', 'agent.idle': 'Agente livre', 'agent.waiting': 'Agente aguardando', 'agent.disconnected': 'Agente desconectado',
  'task.running': 'Tarefa recebida', 'task.completed': 'Tarefa concluída', 'task.failed': 'Tarefa com erro', 'task.interrupted': 'Tarefa interrompida',
  'tool.started': 'Ferramenta iniciada', 'tool.completed': 'Ferramenta concluída', 'tool.failed': 'Ferramenta falhou', 'tool.waiting': 'Aguardando ferramenta',
  'approval.pending': 'Aprovação pendente', 'approval.resolved': 'Aprovação encerrada',
  'session.started': 'Sessão iniciada', 'session.ended': 'Sessão encerrada',
}

export interface EventQuery { departmentId?: string; agentId?: string; type?: EventType; group?: 'agent' | 'task' | 'tool' | 'approval' | 'session'; from?: number; to?: number; outcome?: 'ok' | 'error' | 'waiting'; cursor?: string; limit?: number }
export interface EventPage { items: ActivityEvent[]; nextCursor: string | null; total: number }

/** Atualização granular enviada à interface: só o que mudou. */
export interface LiveUpdate { sessionId: string; events: ActivityEvent[]; status: AgentStatus[]; metrics: Metrics; approvals: Approval[] }
