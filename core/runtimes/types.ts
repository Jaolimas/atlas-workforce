import type { EventPayload, EventType } from '../../shared/events'
import type { ApprovalRequest, LinkStatus } from '../../shared/types'

/** Evento já traduzido, ainda com a chave do agente no runtime (não o ID do ATLAS). */
export interface AdapterEvent { id: string; timestamp: number; agentKey: string; type: EventType; payload: EventPayload; historical?: boolean }

export interface AdapterContext {
  sessionId: string
  projectPath: string | null
  agentKeys: string[]
  emit: (source: string, events: AdapterEvent[]) => void
  link: (s: Partial<LinkStatus>) => void
  /** Registra um pedido que está esperando resposta. `null` devolve o pedido ao runtime sem decidir. */
  hold: (approvalId: string, request: ApprovalRequest, reply: (d: Decision | null) => void) => void
  /** O pedido foi encerrado do outro lado antes de alguém responder aqui. */
  drop: (approvalId: string) => void
}

export interface Decision { allow: boolean; note: string }

/**
 * Um runtime é qualquer coisa que executa agentes. O ATLAS observa
 * e só responde a pedidos de aprovação que o próprio runtime entregou por `hold`.
 */
export interface AgentRuntime { readonly kind: string; start(ctx: AdapterContext): Promise<void> | void; stop(): void }
