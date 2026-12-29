/** Tipos do que acontece quando a pessoa comanda a empresa pela aba do Claude. */
/** `full` faz tudo sozinho e só para nas avaliações e no que não dá para desfazer. */
export type Autonomy = 'ask' | 'auto' | 'full'
/** Limites em dólar das gerações pagas de uma empresa. */
export interface Spending { each: number; day: number; today: number }
export interface Routine { id: string; title: string; time: string; prompt: string; on: boolean; lastRun: number | null; createdAt: number }
export interface CompanyState { command: boolean; reason: string | null; running: boolean; autonomy: Autonomy; rules: { key: string; label: string }[] }

export interface QuestionItem { question: string; header: string; options: { label: string; description: string }[]; multi: boolean }
/** Pedido que aparece na conversa e espera a pessoa. */
export type Card = { id: string; agentKey: string } & ({ kind: 'question'; questions: QuestionItem[] } | { kind: 'document'; title: string; reason: string; want: 'file' | 'folder' | 'link' }
  | { kind: 'connection'; connector: string; reason: string } | { kind: 'review'; stage: ReviewStage; title: string; summary: string; files: string[] })
export const REVIEW_STAGES = ['roteiro', 'imagem', 'audio', 'video', 'final', 'outro'] as const
export type ReviewStage = (typeof REVIEW_STAGES)[number]
export interface CardReply { answers?: Record<string, string>; links?: string[]; verdict?: 'approved' | 'changes'; comment?: string; /** Preenchido pelo ATLAS com o que foi guardado. */ note?: string }

/** Um trecho que alguém está escrevendo. `live` só é verdadeiro quando o texto chega letra por letra. */
export interface WorkItem { id: string; agentKey: string; kind: 'message' | 'file'; path: string | null; text: string; state: 'writing' | 'waiting' | 'done' | 'failed'; at: number }
export interface DocumentInfo { path: string; name: string; size: number; modified: number; /** Quem gerou. Nulo quando foi enviado pela pessoa ou já existia. */ agentKey: string | null; agent: string | null }
export interface DocumentView { path: string; name: string; modified: number; openable: boolean; kind: 'text' | 'markdown' | 'html' | 'image' | 'audio' | 'video' | 'pdf' | 'other'; text: string }

export type ConnectorRoute = 'claude' | 'login' | 'key' | 'folder' | 'composio' | 'builtin'
export interface ConnectorInfo {
  id: string; name: string; group: string; about: string; route: ConnectorRoute; steps: string[]; use: string[]; note: string | null
  /** Onde a pessoa cria a chave ou autoriza, quando é fora do ATLAS. */
  link: string | null; field: { label: string; placeholder: string } | null
  state: 'off' | 'connecting' | 'ready' | 'error'; error: string | null; detail: string | null; tools: number
  /** Ligado nesta empresa. Uma conta conectada só é usada pelas empresas que a pessoa escolher. */
  used: boolean
}
export interface ConnectionNeed { id: string; reason: string; required: boolean; agents: string[] }
/** Trabalho do agente que lê a entrevista e decide quais conexões e documentos a empresa precisa. */
export interface NeedsReport { status: 'running' | 'done' | 'error'; items: ConnectionNeed[]; documents: { title: string; reason: string }[]; error: string | null }

export interface BrowserState { open: boolean; url: string; title: string; loading: boolean; back: boolean; forward: boolean; agent: string | null; error: string | null }
