import { toolLabel } from '../../shared/tools'
import type { ActivityEvent, EventType } from '../../shared/events'
import type { OperationalState } from '../../shared/types'
export const STATE_VAR: Record<OperationalState, string> = { working: 'var(--work)', waiting: 'var(--wait)', idle: 'var(--rest)', error: 'var(--fail)', disconnected: 'var(--off)' }
const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' }), full = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }), long = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' })
export const clock = (t: number) => (Date.now() - t < 86_400_000 && new Date(t).getDate() === new Date().getDate() ? time.format(t) : full.format(t))
export const stamp = (t: number) => full.format(t)
export const date = (t: number) => long.format(t)
export function ago(t: number, now = Date.now()) { const s = Math.max(0, Math.round((now - t) / 1000)); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min` : s < 86400 ? `${Math.floor(s / 3600)} h` : `${Math.floor(s / 86400)} d` }
const hour = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }), day = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
/** "Renova às 19:10, em 2 h 54 min" ou, mais longe, "Renova dom., 03/01, 19:00". */
export function resetText(at: number, now = Date.now()) {
  const min = Math.max(1, Math.ceil((at - now) / 60_000)), h = Math.floor(min / 60)
  return min < 1440 ? `Renova às ${hour.format(at)}, em ${h ? `${h} h${min % 60 ? ` ${min % 60} min` : ''}` : `${min} min`}` : `Renova ${day.format(at)}, ${hour.format(at)}`
}
export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
export const tone = (t: EventType) => (t.endsWith('failed') ? 'var(--fail)' : t === 'approval.pending' ? 'var(--ask)' : t.endsWith('waiting') || t === 'task.interrupted' ? 'var(--wait)' : t === 'task.completed' || t === 'tool.completed' || t === 'approval.resolved' ? 'var(--work)' : 'var(--rest)')
export const summary = (e: ActivityEvent) => e.payload.title ?? e.payload.result ?? (e.payload.detail || (e.payload.tool && toolLabel(e.payload.tool))) ?? ''
export const SOURCE: Record<string, string> = { demo: 'simulado' }
