import type { Routine } from '../../shared/types'

/** Horário de hoje em milissegundos. */
const today = (time: string, now: number) => { const [h, m] = time.split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0); return d.getTime() }
/** Uma vez por dia. Se o ATLAS estava fechado na hora, roda ao abrir, só a de hoje: dias perdidos não se acumulam. */
export function isDue(r: Routine, now: number): boolean {
  const at = today(r.time, now)
  return r.on && now >= at && (r.lastRun ?? 0) < at && r.createdAt < at
}
export const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
