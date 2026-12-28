import { create } from 'zustand'
import type { ActivityEvent } from '../shared/events'
import type { SessionSummary } from '../shared/ipc'
import type { Agent, AgentStatus, Approval, ClaudeStatus, Metrics, PlanUsage, Preferences, Snapshot, UpdateState } from '../shared/types'
import { DEFAULT_PREFS } from '../shared/types'
import { api, message } from './api'
import type { Diagnostics, ViewMode } from './engine/engine'

export type Section = 'overview' | 'company' | 'departments' | 'agents' | 'approvals' | 'work' | 'files' | 'connections' | 'routines' | 'activity' | 'history' | 'sessions'
export type WorkTab = 'now' | 'web'
export interface Toast { id: number; text: string; tone: 'error' | 'info' }

export interface State {
  ready: boolean; fatal: string | null
  sessions: SessionSummary[]; prefs: Preferences; claude: ClaudeStatus | null; usage: PlanUsage | null; version: string; updater: UpdateState
  loading: boolean; snap: Snapshot | null
  agents: Map<string, Agent>; status: Record<string, AgentStatus>; metrics: Metrics | null; approvals: Approval[]; feed: ActivityEvent[]
  mode: ViewMode; floorId: string | null; section: Section | null; agentId: string | null; chat: boolean; settings: boolean
  workTab: WorkTab; draftId: string | null; camera: { moved: boolean; following: string | null }; diag: Diagnostics | null; toasts: Toast[]
}
export const useAtlas = create<State>()(() => ({
  ready: false, fatal: null, sessions: [], prefs: DEFAULT_PREFS, claude: null, usage: null, version: '', updater: { state: 'idle' }, loading: false, snap: null, agents: new Map(), status: {}, metrics: null, approvals: [], feed: [],
  mode: 'building', floorId: null, section: null, agentId: null, chat: false, settings: false, workTab: 'now', draftId: null, camera: { moved: false, following: null }, diag: null, toasts: [],
}))
const set = useAtlas.setState, get = useAtlas.getState

let toastId = 0
export function toast(text: string, tone: Toast['tone'] = 'error') { const id = ++toastId; set(s => ({ toasts: [...s.toasts.slice(-2), { id, text, tone }] })); setTimeout(() => dismiss(id), 7000) }
export const dismiss = (id: number) => set(s => ({ toasts: s.toasts.filter(t => t.id !== id) }))
/** Executa uma ação e mostra o erro para a pessoa, em vez de engoli-lo. */
export async function attempt<T>(fn: () => Promise<T>): Promise<T | undefined> { try { return await fn() } catch (e) { toast(message(e)); return undefined } }

export async function boot() {
  try {
    const [prefs, sessions, claude, info, updater] = await Promise.all([api.prefs(), api.sessions(), api.claudeStatus(), api.appInfo(), api.updateState()])
    set({ prefs, sessions, claude, version: info.version, updater })
    api.on('claude', v => set({ claude: v })); api.on('updater', v => set({ updater: v }))
    if (info.recovered) toast(info.recovered, 'info')
    api.on('update', u => {
      const s = get(); if (s.snap?.session.id !== u.sessionId) return
      const patch: Partial<State> = { metrics: u.metrics, approvals: u.approvals }
      if (u.status.length) { patch.status = { ...s.status }; for (const x of u.status) patch.status[x.agentId] = x }
      if (u.events.length) patch.feed = [...[...u.events].reverse(), ...s.feed].slice(0, 300)
      set(patch)
    })
    api.on('sessions', () => void refreshSessions())
    const active = sessions.find(s => s.id === prefs.activeSessionId && s.status === 'active') ?? sessions.find(s => s.status === 'active')
    if (active) await openSession(active.id)
    set({ ready: true })
  } catch (e) { set({ fatal: message(e), ready: true }) }
}
/** Lê os limites do plano. Uma falha não interrompe ninguém: a tela mostra de quando é o número. */
export async function readUsage(force = false) { try { set({ usage: await api.claudeUsage(force) }) } catch { /* o motivo fica no log */ } }
export const hasUsage = (s: State) => s.claude?.source === 'account' && s.claude.configured && !!s.usage?.limits.length
async function refreshSessions() {
  const sessions = await api.sessions(), s = get(), cur = sessions.find(x => x.id === s.snap?.session.id)
  set({ sessions, ...(cur && s.snap ? { snap: { ...s.snap, session: cur } } : {}) })
}
export async function openSession(id: string) {
  set({ loading: true })
  await attempt(async () => {
    const [snap, approvals, page] = await Promise.all([api.snapshot(id), api.approvals(id), api.events(id, { limit: 100 })])
    set({ snap, approvals, feed: page.items, agents: new Map(snap.agents.map(a => [a.id, a])), status: Object.fromEntries(snap.status.map(s => [s.agentId, s])), metrics: snap.metrics, mode: snap.departments.length > 1 ? 'building' : 'floor', floorId: snap.departments[0]?.id ?? null, agentId: null, draftId: null })
    await api.setPrefs({ activeSessionId: id })
  })
  set({ loading: false })
}
export async function newSession() {
  const open = get().sessions.find(s => s.status === 'draft')
  const id = open?.id ?? (await attempt(() => api.createDraft())); if (id) set({ draftId: id, settings: false, chat: false, agentId: null })
}
export async function removeSession(id: string) {
  await attempt(async () => {
    await api.removeSession(id); const sessions = await api.sessions(), s = get(); set({ sessions, ...(s.draftId === id ? { draftId: null } : {}) })
    if (s.snap?.session.id === id) { const next = sessions.find(x => x.status === 'active'); if (next) await openSession(next.id); else set({ snap: null, agents: new Map(), status: {}, metrics: null, approvals: [], feed: [], agentId: null, section: null, chat: false }) }
  })
}
export const setPrefs = (p: Partial<Preferences>) => attempt(async () => set({ prefs: await api.setPrefs(p) }))

/** Em janelas estreitas só cabe um painel: abrir uma seção fecha o chat ou o agente que está na frente. */
export function toggleSection(section: Section) { set(s => (innerWidth <= 1240 && (s.chat || s.agentId) ? { section, chat: false, agentId: null } : { section: s.section === section ? null : section })) }
export function goFloor(id: string) { set({ mode: 'floor', floorId: id }) }
export function stepFloor(d: number) { const { snap, floorId, mode } = get(); if (!snap) return; const i = snap.departments.findIndex(x => x.id === floorId), next = snap.departments[mode === 'floor' ? i + d : i]; if (next) goFloor(next.id) }
/** Abre o agente e, se preciso, leva a câmera ao andar dele. */
export function openAgent(id: string | null, travel = false) {
  const a = id ? get().agents.get(id) : null
  set(s => ({ agentId: a?.id ?? null, chat: a ? false : s.chat, ...(a && (travel || (s.mode === 'floor' && s.floorId !== a.departmentId)) ? { mode: 'floor' as const, floorId: a.departmentId } : {}) }))
}
