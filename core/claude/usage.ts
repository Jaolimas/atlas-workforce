import type { PlanLimit } from '../../shared/types'

/** Um limite como o Claude Code oficial informa. O formato é experimental, então nada aqui é dado como certo. */
const limit = (id: string, label: string, v: unknown): PlanLimit[] => {
  const w = v as { utilization?: unknown; resets_at?: unknown } | null | undefined
  if (typeof w?.utilization !== 'number' || !Number.isFinite(w.utilization)) return []
  const at = typeof w.resets_at === 'string' ? Date.parse(w.resets_at) : NaN
  return [{ id, label, used: Math.min(100, Math.max(0, Math.round(w.utilization))), resetsAt: Number.isFinite(at) ? at : null }]
}
/** Tira só os limites da resposta. O que não for reconhecido some da tela, nunca vira um número inventado. */
export function planLimits(raw: unknown): PlanLimit[] {
  const r = (raw ?? {}) as Record<string, unknown>, models = Array.isArray(r.model_scoped) ? r.model_scoped as { display_name?: unknown }[] : []
  return [
    ...limit('session', 'Claude, 5 horas', r.five_hour), ...limit('week', 'Claude, semana', r.seven_day),
    ...(models.length ? models.flatMap((m, i) => (typeof m?.display_name === 'string' ? limit(`model-${i}`, `Semana, ${m.display_name.slice(0, 24)}`, m) : [])) : [...limit('opus', 'Semana, Opus', r.seven_day_opus), ...limit('sonnet', 'Semana, Sonnet', r.seven_day_sonnet)]),
  ]
}
