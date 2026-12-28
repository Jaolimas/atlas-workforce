import type { NeedsReport } from './company'
export type * from './company'

/** Modelos de domínio do ATLAS. Dados persistentes; o estado de renderização vive só em src/engine. */

export const LIMITS = { sessions: 3, departments: 10, agentsPerDepartment: 10 } as const

export type OfficeStyle = 'startup' | 'minimalista' | 'empresarial' | 'rural'
export const OFFICE_STYLES: OfficeStyle[] = ['startup', 'minimalista', 'empresarial', 'rural']
export const STYLE_LABEL: Record<OfficeStyle, string> = {
  startup: 'Startup', minimalista: 'Minimalista', empresarial: 'Empresarial', rural: 'Rural',
}
export type OfficeModelId = `${OfficeStyle}-0${1 | 2 | 3}`

/** Regra 6.2: modelo = ((andar - 1) % 3) + 1 */
export const officeModelFor = (style: OfficeStyle, floor: number): OfficeModelId =>
  `${style}-0${(((floor - 1) % 3) + 1) as 1 | 2 | 3}`

/** Estado operacional REAL, derivado apenas de eventos. Nunca de animações. */
export type OperationalState = 'working' | 'waiting' | 'idle' | 'error' | 'disconnected'
export const STATE_LABEL: Record<OperationalState, string> = {
  working: 'Trabalhando', waiting: 'Aguardando', idle: 'Livre', error: 'Com erro', disconnected: 'Desconectado',
}

export type RuntimeKind = 'claude' | 'generic' | 'demo'
export type AgentKind = 'main' | 'subagent' | 'external'
/** Como sabemos que alguém é gerente: declarado no projeto ou só proposto pela análise. */
export type ManagerBasis = 'declared' | 'proposed'

export interface AgentSkill { id: string; name: string; description: string; origin: string; tools: string[]; status: 'available' | 'missing' }

export interface AgentDraft {
  key: string
  name: string
  kind: AgentKind
  role: string
  description: string
  responsibilities: string[]
  tools: string[]
  skills: AgentSkill[]
  model: string | null
  sourcePath: string | null
  memoryPath: string | null
  memoryScope: string | null
  instructions?: string
  blueprint?: Blueprint
}
/** Ficha do agente criada pela entrevista "Criar uma empresa do zero". */
export interface Blueprint { mission: string; inputs: string[]; outputs: string[]; alone: string[]; approval: string[]; handoff: string; kpi: string }
export type AgentModel = 'haiku' | 'sonnet' | 'opus'
export const AGENT_MODELS: AgentModel[] = ['haiku', 'sonnet', 'opus']
/** Trabalho do agente de roteamento de modelos, que roda em segundo plano durante a criação. */
export interface Routing { status: 'running' | 'done' | 'error'; reasons: Record<string, string>; avoid: string[]; savings: string[]; error: string | null }
export interface InterviewQuestion { id: string; text: string; hint: string | null; options: string[]; multi: boolean; /** A resposta é um arquivo ou uma pasta, como um currículo. */ document?: boolean; /** A resposta é um ou mais links. */ link?: boolean }
export interface InterviewStep { title: string; summary: string | null; questions: InterviewQuestion[]; answers: Record<string, string> | null }
export interface Interview { steps: InterviewStep[]; maxSteps: number }
export interface DepartmentDraft { name: string; basis: string; agentKeys: string[]; managerKey: string | null; managerBasis: ManagerBasis | null }
export interface CompanyProposal {
  name: string
  description: string
  runtime: RuntimeKind
  projectPath: string | null
  agents: AgentDraft[]
  departments: DepartmentDraft[]
  /** Transparência: o que foi lido de verdade para montar esta proposta. */
  analyzed: { label: string; detail: string }[]
  warnings: string[]
  routing?: Routing
  needs?: NeedsReport
  /** Por qual agente começar, na ordem. */
  order?: { agent: string; reason: string }[]
}

export type SessionStatus = 'draft' | 'active'
export interface Session { id: string; status: SessionStatus; runtime: RuntimeKind; projectPath: string | null; createdAt: number; link: LinkStatus }
export interface LinkStatus { state: 'connected' | 'disconnected' | 'error'; detail: string; hooks: boolean; lastEventAt: number | null }

export interface Company { id: string; sessionId: string; name: string; description: string; style: OfficeStyle; createdAt: number }
export interface Department { id: string; sessionId: string; name: string; floor: number; officeModel: OfficeModelId; basis: string; managerId: string | null; managerBasis: ManagerBasis | null }
export interface Agent {
  id: string; sessionId: string; departmentId: string; key: string; name: string; kind: AgentKind; role: string; description: string
  responsibilities: string[]; tools: string[]; skills: AgentSkill[]; model: string | null; sourcePath: string | null
  memoryPath: string | null; memoryScope: string | null; isManager: boolean; seat: number; appearanceSeed: number
}
export interface AgentStatus { agentId: string; state: OperationalState; task: string | null; tool: string | null; since: number; lastEventAt: number | null }

export type TaskStatus = 'running' | 'completed' | 'failed' | 'interrupted'
export interface Task { id: string; sessionId: string; agentId: string; title: string; status: TaskStatus; startedAt: number; endedAt: number | null; result: string | null }
export type ApprovalStatus = 'pending' | 'resolved' | 'expired' | 'approved' | 'denied'
/** O pedido inteiro, como o agente o fez. Existe só enquanto o Claude espera a resposta. */
export interface ApprovalRequest { tool: string; cwd: string | null; fields: { key: string; label: string; value: string }[]; note: string | null; truncated: boolean; /** Pedido feito dentro do ATLAS: não há outra janela para responder. */ inside?: boolean; /** O que "sempre permitir" libera. */ always?: { key: string; label: string } }
export type ApprovalDecision = 'approve' | 'deny' | 'release' | 'always'
export interface Approval { id: string; sessionId: string; agentId: string | null; title: string; description: string; context: string; status: ApprovalStatus; createdAt: number; resolvedAt: number | null; request?: ApprovalRequest }

/** O MEMORY.md de uma sessão do ATLAS: o que o Claude anotou e a conversa com ele. */
export interface SessionMemory { path: string; notes: string; messages: number; updatedAt: number | null }
export interface AgentMemory { available: boolean; path: string | null; content: string; updatedAt: number | null; reason: string | null }

export interface Metrics { agents: number; working: number; waiting: number; idle: number; error: number; disconnected: number; tasksRunning: number; tasksCompleted: number; tasksFailed: number; approvalsPending: number }

export interface Snapshot { session: Session; company: Company; departments: Department[]; agents: Agent[]; status: AgentStatus[]; metrics: Metrics }

export interface ChatMessage { id: string; sessionId: string; channel: ChatChannel; role: 'user' | 'assistant'; text: string; createdAt: number; error?: string | null }
export type ChatChannel = 'consult' | 'design'
export interface ChatDelta { sessionId: string; channel: ChatChannel; messageId: string; kind: 'start' | 'text' | 'tool' | 'done' | 'error' | 'proposal'; text?: string; proposal?: CompanyProposal }

export interface ClaudeStatus { configured: boolean; source: 'account' | 'stored' | 'environment' | null; plan: string | null; hint: string | null; model: string }
/** Quanto de um limite do plano já foi usado, em porcentagem. O Claude não informa a quantidade de tokens. */
export interface PlanLimit { id: string; label: string; used: number; resetsAt: number | null }
export interface PlanUsage { limits: PlanLimit[]; at: number }
export interface ClaudeAccountInfo { installed: boolean; loggedIn: boolean; plan: string | null }
export interface UpdateState { state: 'idle' | 'checking' | 'current' | 'available' | 'downloading' | 'ready' | 'error'; version?: string; percent?: number; message?: string }
export interface ClaudeSessionInfo { id: string; title: string; projectPath: string | null; lastModified: number }

export type Quality = 'auto' | 'baixa' | 'media' | 'alta'
export interface Preferences { quality: Quality; uiScale: number; activeSessionId: string | null; reduceMotion: boolean; claudeLater: boolean }
export const DEFAULT_PREFS: Preferences = { quality: 'auto', uiScale: 1, activeSessionId: null, reduceMotion: false, claudeLater: false }

/** Entidades visuais (seção 34). */
export interface CharacterAppearance {
  seed: number; skin: number; hairStyle: number; hairColor: number; hat: number; hatColor: number; facial: number; glasses: number
  top: number; topColor: number; topAccent: number; bottom: number; bottomColor: number; shoes: number; accessory: number; accessoryColor: number
}
export interface Character { agentId: string; appearance: CharacterAppearance }
export type VisualState = 'IDLE' | 'WALKING' | 'WORKING' | 'WAITING' | 'RESTING' | 'COFFEE_BREAK' | 'WATCHING_TV' | 'PLAYING_POOL' | 'TALKING' | 'ERROR' | 'DISCONNECTED'
