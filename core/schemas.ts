import { z } from 'zod'
import { EVENT_TYPES } from '../shared/events'
import type { AtlasApi } from '../shared/ipc'
import { OFFICE_STYLES } from '../shared/types'
import { CHAT_MODELS } from './chat/chat'

const id = z.uuid(), channel = z.enum(['consult', 'design'])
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
  decide: z.tuple([id, z.string().min(1).max(400), z.enum(['approve', 'deny', 'release']), z.string().max(1000)]),
  interview: z.tuple([id]), interviewAnswer: z.tuple([id, z.record(z.string().max(20), z.string().max(4000)), z.boolean()]), interviewBack: z.tuple([id]), interviewCancel: z.tuple([id]), routeModels: z.tuple([id]),
  pickProject: z.tuple([id, z.boolean()]), proposeFromClaudeSession: z.tuple([id, id, z.boolean()]), rescanProject: z.tuple([id, z.boolean()]), proposeDemo: z.tuple([id]), proposal: z.tuple([id]),
  suggestDepartments: z.tuple([id]), commit: z.tuple([id, commit]), claudeSessions: z.tuple([]),
  setHooks: z.tuple([id, z.boolean()]), endpoint: z.tuple([id]),
  claudeStatus: z.tuple([]), claudeAccount: z.tuple([]), claudeLogin: z.tuple([]), claudeLoginCancel: z.tuple([]), claudeConnect: z.tuple([z.string().trim().min(20).max(300).nullable()]), claudeDisconnect: z.tuple([]), claudeModel: z.tuple([z.enum(CHAT_MODELS)]),
  chatHistory: z.tuple([id, channel]), chatSend: z.tuple([id, channel, z.string().max(20_000), z.array(id).max(10)]), chatCancel: z.tuple([id, channel]), chatClear: z.tuple([id, channel]), pickTextFiles: z.tuple([]),
  updateState: z.tuple([]), updateCheck: z.tuple([]), updateDownload: z.tuple([]), updateInstall: z.tuple([]),
  prefs: z.tuple([]), setPrefs: z.tuple([z.strictObject({ quality: z.enum(['auto', 'baixa', 'media', 'alta']), uiScale: z.number().min(0.8).max(1.5), activeSessionId: id.nullable(), reduceMotion: z.boolean(), claudeLater: z.boolean() }).partial()]),
  openLogs: z.tuple([]), appInfo: z.tuple([]),
}
