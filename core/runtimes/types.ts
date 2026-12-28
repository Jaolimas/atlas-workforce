import type { EventPayload, EventType } from '../../shared/events'
import type { LinkStatus } from '../../shared/types'

/** Evento já traduzido, ainda com a chave do agente no runtime (não o ID do ATLAS). */
export interface AdapterEvent { id: string; timestamp: number; agentKey: string; type: EventType; payload: EventPayload; historical?: boolean }

export interface AdapterContext {
  sessionId: string
  projectPath: string | null
  agentKeys: string[]
  emit: (source: string, events: AdapterEvent[]) => void
  link: (s: Partial<LinkStatus>) => void
}

/**
 * Um runtime é qualquer coisa que executa agentes. O ATLAS só observa:
 * a interface não tem, de propósito, nenhum método para comandar um agente.
 */
export interface AgentRuntime { readonly kind: string; start(ctx: AdapterContext): Promise<void> | void; stop(): void }
