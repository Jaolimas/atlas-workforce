import type { EventPage, EventQuery, LiveUpdate } from './events'
import type { AgentMemory, AgentModel, Approval, ApprovalDecision, Autonomy, BrowserState, Card, CardReply, ChatChannel, ChatDelta, ChatMessage, ClaudeAccountInfo, ClaudeSessionInfo, ClaudeStatus, PlanUsage, CompanyProposal, CompanyState, Spending, ConnectorInfo, DocumentInfo, DocumentView, Interview, NeedsReport, OfficeStyle, Preferences, Routine, Session, SessionMemory, Snapshot, Task, UpdateState, WorkItem } from './types'

export type SessionSummary = Session & { name: string | null; agents: number }
export interface CommitInput { name: string; description: string; style: OfficeStyle; departments: { name: string; managerKey: string | null; agentKeys: string[] }[]; models?: Record<string, AgentModel> }

export interface PickedDocument { token: string; name: string; size: number; /** O que há dentro, quando é uma pasta. */ detail?: string }
export interface RoutineInput { id: string | null; title: string; time: string; prompt: string; on: boolean }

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
  /** Limites do plano da conta; null com chave de API ou quando o Claude não informa. */
  claudeUsage(force: boolean): Promise<PlanUsage | null>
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
  /** O MEMORY.md desta sessão, só para ler. Quem anota é o Claude, a pedido da pessoa. */
  sessionMemory(id: string): Promise<SessionMemory>
  openSessionMemory(id: string): Promise<void>
  pickTextFiles(): Promise<{ token: string; name: string; size: number }[]>

  /** Arquivos que a pessoa escolhe para a empresa. A interface recebe só um código e o nome. */
  pickDocuments(): Promise<PickedDocument[]>
  /** Uma ou mais pastas inteiras, como a pasta de skills. */
  pickFolder(): Promise<PickedDocument[]>

  company(id: string): Promise<CompanyState>
  autonomy(id: string, mode: Autonomy): Promise<CompanyState>
  forgetRules(id: string): Promise<CompanyState>
  /** Lê os limites de gasto ou, com valores, guarda os novos. */
  spending(id: string, set: { each: number; day: number } | null): Promise<Spending>
  cards(id: string): Promise<Card[]>
  answerCard(id: string, cardId: string, reply: CardReply | null, fileTokens: string[]): Promise<void>
  /** Soma arquivos, pastas e links à resposta. Sem nenhum deles, limpa. Devolve o que a pergunta tem agora. */
  interviewFiles(draftId: string, question: string, fileTokens: string[], links: string[]): Promise<string[]>
  routines(id: string): Promise<Routine[]>
  saveRoutine(id: string, r: RoutineInput): Promise<Routine[]>
  removeRoutine(id: string, routineId: string): Promise<Routine[]>

  connections(id: string): Promise<ConnectorInfo[]>
  /** Começa a conexão e volta logo. O andamento chega pelo evento `connections`. */
  connect(id: string, connector: string, secret: string | null): Promise<void>
  connectCancel(connector: string): Promise<void>
  useConnection(id: string, connector: string, on: boolean): Promise<void>
  forgetConnection(connector: string): Promise<void>
  needs(id: string, run: boolean): Promise<NeedsReport | null>
  findNeeds(draftId: string): Promise<void>

  work(id: string): Promise<WorkItem[]>
  documents(id: string): Promise<DocumentInfo[]>
  viewDocument(id: string, path: string): Promise<DocumentView>
  openDocument(id: string, path: string): Promise<void>
  showDocument(id: string, path: string): Promise<void>
  browser(id: string): Promise<BrowserState>
  /** Endereço ou pesquisa; `:voltar`, `:avancar`, `:recarregar` e `:inicio` são os botões. */
  browserGo(id: string, to: string): Promise<BrowserState>
  browserFrame(id: string, rect: { x: number; y: number; width: number; height: number } | null): Promise<void>

  updateState(): Promise<UpdateState>
  updateCheck(): Promise<UpdateState>
  updateDownload(): Promise<UpdateState>
  updateInstall(): Promise<void>

  prefs(): Promise<Preferences>
  setPrefs(p: Partial<Preferences>): Promise<Preferences>
  openLogs(): Promise<void>
  appInfo(): Promise<{ version: string; recovered: string | null }>
}
export interface AtlasEvents { update: LiveUpdate; sessions: null; chat: ChatDelta; proposal: { draftId: string; proposal: CompanyProposal }; loginUrl: string; claude: ClaudeStatus; updater: UpdateState; cards: { sessionId: string; cards: Card[] }; work: { sessionId: string; item: WorkItem }; browser: { sessionId: string; state: BrowserState }; connections: null }

export const CHANNELS = ['sessions', 'createDraft', 'removeSession', 'snapshot', 'events', 'tasks', 'approvals', 'memory', 'decide', 'interview', 'interviewAnswer', 'interviewBack', 'interviewCancel', 'routeModels', 'pickProject', 'proposeFromClaudeSession', 'rescanProject', 'proposeDemo', 'proposal', 'suggestDepartments', 'commit', 'claudeSessions', 'setHooks', 'endpoint', 'claudeStatus', 'claudeUsage', 'claudeAccount', 'claudeLogin', 'claudeLoginCancel', 'claudeConnect', 'claudeDisconnect', 'claudeModel', 'chatHistory', 'chatSend', 'chatCancel', 'chatClear', 'sessionMemory', 'openSessionMemory', 'pickTextFiles', 'pickDocuments', 'pickFolder', 'company', 'autonomy', 'forgetRules', 'spending', 'cards', 'answerCard', 'interviewFiles', 'routines', 'saveRoutine', 'removeRoutine', 'connections', 'connect', 'connectCancel', 'useConnection', 'forgetConnection', 'needs', 'findNeeds', 'work', 'documents', 'viewDocument', 'openDocument', 'showDocument', 'browser', 'browserGo', 'browserFrame', 'updateState', 'updateCheck', 'updateDownload', 'updateInstall', 'prefs', 'setPrefs', 'openLogs', 'appInfo'] as const satisfies readonly (keyof AtlasApi)[]
export type IpcResult<T> = { ok: true; value: T } | { ok: false; error: string }
