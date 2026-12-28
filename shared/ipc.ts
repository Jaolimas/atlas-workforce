import type { EventPage, EventQuery, LiveUpdate } from './events'
import type { AgentMemory, Approval, ChatChannel, ChatDelta, ChatMessage, ClaudeSessionInfo, ClaudeStatus, CompanyProposal, OfficeStyle, Preferences, Session, Snapshot, Task } from './types'

export type SessionSummary = Session & { name: string | null; agents: number }
export interface CommitInput { name: string; description: string; style: OfficeStyle; departments: { name: string; managerKey: string | null; agentKeys: string[] }[] }

/**
 * Superfície completa entre interface e processo principal. O que não está aqui não existe:
 * não há canal para criar, editar ou excluir agentes, departamentos, skills ou memórias.
 */
export interface AtlasApi {
  sessions(): Promise<SessionSummary[]>
  createDraft(): Promise<string>
  removeSession(id: string): Promise<void>
  snapshot(id: string): Promise<Snapshot>
  events(id: string, q: EventQuery): Promise<EventPage>
  tasks(id: string, agentId?: string): Promise<Task[]>
  approvals(id: string): Promise<Approval[]>
  memory(id: string, agentId: string): Promise<AgentMemory>

  pickProject(draftId: string, includeUserAgents: boolean): Promise<CompanyProposal | null>
  proposeFromClaudeSession(draftId: string, claudeSessionId: string, includeUserAgents: boolean): Promise<CompanyProposal>
  rescanProject(draftId: string, includeUserAgents: boolean): Promise<CompanyProposal>
  proposeDemo(draftId: string): Promise<CompanyProposal>
  proposal(draftId: string): Promise<CompanyProposal | null>
  suggestDepartments(draftId: string): Promise<CompanyProposal>
  /** null quando a pessoa cancela a escolha da pasta. */
  commit(draftId: string, input: CommitInput): Promise<Snapshot | null>
  claudeSessions(): Promise<ClaudeSessionInfo[]>

  setHooks(id: string, on: boolean): Promise<void>
  endpoint(id: string): Promise<string>

  claudeStatus(): Promise<ClaudeStatus>
  claudeConnect(apiKey: string | null): Promise<ClaudeStatus>
  claudeDisconnect(): Promise<ClaudeStatus>
  claudeModel(model: string): Promise<ClaudeStatus>
  chatHistory(id: string, channel: ChatChannel): Promise<ChatMessage[]>
  chatSend(id: string, channel: ChatChannel, text: string, fileTokens: string[]): Promise<ChatMessage>
  chatCancel(id: string, channel: ChatChannel): Promise<void>
  chatClear(id: string, channel: ChatChannel): Promise<void>
  pickTextFiles(): Promise<{ token: string; name: string; size: number }[]>

  prefs(): Promise<Preferences>
  setPrefs(p: Partial<Preferences>): Promise<Preferences>
  openLogs(): Promise<void>
  appInfo(): Promise<{ version: string; recovered: string | null }>
}
export interface AtlasEvents { update: LiveUpdate; sessions: null; chat: ChatDelta }

export const CHANNELS = ['sessions', 'createDraft', 'removeSession', 'snapshot', 'events', 'tasks', 'approvals', 'memory', 'pickProject', 'proposeFromClaudeSession', 'rescanProject', 'proposeDemo', 'proposal', 'suggestDepartments', 'commit', 'claudeSessions', 'setHooks', 'endpoint', 'claudeStatus', 'claudeConnect', 'claudeDisconnect', 'claudeModel', 'chatHistory', 'chatSend', 'chatCancel', 'chatClear', 'pickTextFiles', 'prefs', 'setPrefs', 'openLogs', 'appInfo'] as const satisfies readonly (keyof AtlasApi)[]
export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: string }
