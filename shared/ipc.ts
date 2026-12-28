import type { EventPage, EventQuery, LiveUpdate } from './events'
import type { AgentMemory, AgentModel, Approval, ApprovalDecision, ChatChannel, ChatDelta, ChatMessage, ClaudeAccountInfo, ClaudeSessionInfo, ClaudeStatus, CompanyProposal, Interview, OfficeStyle, Preferences, Session, Snapshot, Task, UpdateState } from './types'

export type SessionSummary = Session & { name: string | null; agents: number }
export interface CommitInput { name: string; description: string; style: OfficeStyle; departments: { name: string; managerKey: string | null; agentKeys: string[] }[]; models?: Record<string, AgentModel> }

/**
 * Superfície completa entre interface e processo principal. O que não está aqui não existe:
 * não há canal para criar, editar ou excluir agentes, departamentos, skills ou memórias.
 * `decide` só responde a um pedido que o Claude Code fez e ainda está esperando.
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
  decide(id: string, approvalId: string, decision: ApprovalDecision, note: string): Promise<void>

  interview(draftId: string): Promise<Interview>
  /** Devolve a próxima etapa, ou a proposta quando a entrevista termina. */
  interviewAnswer(draftId: string, answers: Record<string, string>, finish: boolean): Promise<{ interview: Interview; proposal: CompanyProposal | null }>
  interviewBack(draftId: string): Promise<Interview>
  interviewCancel(draftId: string): Promise<void>
  routeModels(draftId: string): Promise<CompanyProposal>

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
  claudeAccount(): Promise<ClaudeAccountInfo>
  claudeLogin(): Promise<ClaudeStatus>
  claudeLoginCancel(): Promise<void>
  claudeConnect(apiKey: string | null): Promise<ClaudeStatus>
  claudeDisconnect(): Promise<ClaudeStatus>
  claudeModel(model: string): Promise<ClaudeStatus>
  chatHistory(id: string, channel: ChatChannel): Promise<ChatMessage[]>
  chatSend(id: string, channel: ChatChannel, text: string, fileTokens: string[]): Promise<ChatMessage>
  chatCancel(id: string, channel: ChatChannel): Promise<void>
  chatClear(id: string, channel: ChatChannel): Promise<void>
  pickTextFiles(): Promise<{ token: string; name: string; size: number }[]>

  updateState(): Promise<UpdateState>
  updateCheck(): Promise<UpdateState>
  updateDownload(): Promise<UpdateState>
  updateInstall(): Promise<void>

  prefs(): Promise<Preferences>
  setPrefs(p: Partial<Preferences>): Promise<Preferences>
  openLogs(): Promise<void>
  appInfo(): Promise<{ version: string; recovered: string | null }>
}
export interface AtlasEvents { update: LiveUpdate; sessions: null; chat: ChatDelta; proposal: { draftId: string; proposal: CompanyProposal }; loginUrl: string; claude: ClaudeStatus; updater: UpdateState }

export const CHANNELS = ['sessions', 'createDraft', 'removeSession', 'snapshot', 'events', 'tasks', 'approvals', 'memory', 'decide', 'interview', 'interviewAnswer', 'interviewBack', 'interviewCancel', 'routeModels', 'pickProject', 'proposeFromClaudeSession', 'rescanProject', 'proposeDemo', 'proposal', 'suggestDepartments', 'commit', 'claudeSessions', 'setHooks', 'endpoint', 'claudeStatus', 'claudeAccount', 'claudeLogin', 'claudeLoginCancel', 'claudeConnect', 'claudeDisconnect', 'claudeModel', 'chatHistory', 'chatSend', 'chatCancel', 'chatClear', 'pickTextFiles', 'updateState', 'updateCheck', 'updateDownload', 'updateInstall', 'prefs', 'setPrefs', 'openLogs', 'appInfo'] as const satisfies readonly (keyof AtlasApi)[]
export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: string }
