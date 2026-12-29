import { z } from 'zod'
import { EVENT_TYPES } from '../shared/events'
import type { AtlasApi } from '../shared/ipc'
import { OFFICE_STYLES } from '../shared/types'
import { CHAT_MODELS } from './chat/chat'
import { CATALOG } from './mcp/catalog'
import { asLink } from '../shared/links'

const id = z.uuid(), channel = z.enum(['consult', 'design']), connector = z.enum(CATALOG.map(c => c.id) as [string, ...string[]]), path = z.string().min(1).max(1000), px = z.number().min(0).max(20_000)
const links = z.array(z.string().max(2000).refine(l => asLink(l) !== null, 'Link inválido')).max(20)
const query = z.strictObject({
  departmentId: id, agentId: id, type: z.enum(EVENT_TYPES), group: z.enum(['agent', 'task', 'tool', 'approval', 'session']), from: z.number(), to: z.number(),
  outcome: z.enum(['ok', 'error', 'waiting']), cursor: z.string().regex(/^\d+:\d+$/), limit: z.number().int().min(1).max(200),
}).partial()
const commit = z.strictObject({
  name: z.string().trim().min(1).max(80), description: z.string().max(1000), style: z.enum(OFFICE_STYLES as [string, ...string[]]),
  departments: z.array(z.strictObject({ name: z.string().trim().min(1).max(60), managerKey: z.string().max(256).nullable(), agentKeys: z.array(z.string().max(256)).max(10) })).min(1).max(10),
  models: z.record(z.string().max(256), z.enum(['haiku', 'sonnet', 'opus'])).optional(),
})

/** Toda chamada da interface passa por um destes validadores antes de tocar o serviço. */
export const schemas: Record<keyof AtlasApi, z.ZodType<any[]>> = {
  sessions: z.tuple([]), createDraft: z.tuple([]), removeSession: z.tuple([id]), snapshot: z.tuple([id]), events: z.tuple([id, query]),
  tasks: z.tuple([id, id.optional()]), approvals: z.tuple([id]), memory: z.tuple([id, id]),
  decide: z.tuple([id, z.string().min(1).max(400), z.enum(['approve', 'deny', 'release', 'always']), z.string().max(1000)]),
  interview: z.tuple([id]), interviewAnswer: z.tuple([id, z.record(z.string().max(20), z.string().max(12_000)), z.boolean()]), interviewBack: z.tuple([id]), interviewCancel: z.tuple([id]), routeModels: z.tuple([id]),
  pickProject: z.tuple([id, z.boolean()]), proposeFromClaudeSession: z.tuple([id, id, z.boolean()]), rescanProject: z.tuple([id, z.boolean()]), proposeDemo: z.tuple([id]), proposal: z.tuple([id]),
  suggestDepartments: z.tuple([id]), commit: z.tuple([id, commit]), claudeSessions: z.tuple([]),
  setHooks: z.tuple([id, z.boolean()]), endpoint: z.tuple([id]),
  claudeStatus: z.tuple([]), claudeUsage: z.tuple([z.boolean()]), claudeAccount: z.tuple([]), claudeLogin: z.tuple([]), claudeLoginCancel: z.tuple([]), claudeConnect: z.tuple([z.string().trim().min(20).max(300).nullable()]), claudeDisconnect: z.tuple([]), claudeModel: z.tuple([z.enum(CHAT_MODELS)]),
  chatHistory: z.tuple([id, channel]), chatSend: z.tuple([id, channel, z.string().max(20_000), z.array(id).max(10)]), chatCancel: z.tuple([id, channel]), chatClear: z.tuple([id, channel]), sessionMemory: z.tuple([id]), openSessionMemory: z.tuple([id]), pickTextFiles: z.tuple([]), pickDocuments: z.tuple([]), pickFolder: z.tuple([]),
  company: z.tuple([id]), autonomy: z.tuple([id, z.enum(['ask', 'auto', 'full'])]), forgetRules: z.tuple([id]), spending: z.tuple([id, z.strictObject({ each: z.number().min(0).max(1000), day: z.number().min(0).max(10_000) }).nullable()]), cards: z.tuple([id]),
  answerCard: z.tuple([id, id, z.strictObject({ answers: z.record(z.string().max(2000), z.string().max(4000)).optional(), links: links.optional(), verdict: z.enum(['approved', 'changes']).optional(), comment: z.string().max(4000).optional() }).nullable(), z.array(id).max(10)]), interviewFiles: z.tuple([id, z.string().max(20), z.array(id).max(10), links]),
  routines: z.tuple([id]), saveRoutine: z.tuple([id, z.strictObject({ id: id.nullable(), title: z.string().max(80), time: z.string().max(5), prompt: z.string().max(4000), on: z.boolean() })]), removeRoutine: z.tuple([id, id]),
  connections: z.tuple([id]), connect: z.tuple([id, connector, z.string().trim().min(8).max(2000).nullable()]), connectCancel: z.tuple([connector]), useConnection: z.tuple([id, connector, z.boolean()]), forgetConnection: z.tuple([connector]), needs: z.tuple([id, z.boolean()]), findNeeds: z.tuple([id]),
  work: z.tuple([id]), documents: z.tuple([id]), viewDocument: z.tuple([id, path]), openDocument: z.tuple([id, path]), showDocument: z.tuple([id, path]),
  browser: z.tuple([id]), browserGo: z.tuple([id, z.string().trim().min(1).max(2000)]), browserFrame: z.tuple([id, z.strictObject({ x: px, y: px, width: px, height: px }).nullable()]),
  updateState: z.tuple([]), updateCheck: z.tuple([]), updateDownload: z.tuple([]), updateInstall: z.tuple([]),
  prefs: z.tuple([]), setPrefs: z.tuple([z.strictObject({ quality: z.enum(['auto', 'baixa', 'media', 'alta']), uiScale: z.number().min(0.8).max(1.5), activeSessionId: id.nullable(), reduceMotion: z.boolean(), claudeLater: z.boolean() }).partial()]),
  openLogs: z.tuple([]), appInfo: z.tuple([]),
}
