import { useEffect, useState } from 'react'
import type { PlanLimit } from '../../shared/types'
import { hasUsage, readUsage, useAtlas } from '../store'
import { resetText, stamp } from './format'

const EVERY = 120_000
/** Limites do plano do Claude, acima dos modos de visualização. */
export function Usage() {
  const usage = useAtlas(s => s.usage), account = useAtlas(s => s.claude?.source === 'account' && s.claude.configured), show = useAtlas(hasUsage), [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!account) return
    const read = () => { if (!document.hidden) void readUsage() }
    read(); const poll = setInterval(read, EVERY), tick = setInterval(() => setNow(Date.now()), 20_000); addEventListener('focus', read)
    return () => { clearInterval(poll); clearInterval(tick); removeEventListener('focus', read) }
  }, [account])
  // Quando um limite renova, o número antigo deixa de valer: busca o novo.
  const passed = !!usage?.limits.some(l => l.resetsAt && l.resetsAt <= now)
  useEffect(() => { if (passed) void readUsage() }, [passed, now])
  if (!show || !usage) return null
  return <button className="glass usage" onClick={() => void readUsage(true).then(() => setNow(Date.now()))} title={`Uso do seu plano do Claude, lido em ${stamp(usage.at)}. Clique para atualizar.`}>{usage.limits.map(l => <Limit key={l.id} l={l} now={now} />)}{now - usage.at > EVERY * 3 && <em>Lido em {stamp(usage.at)}. Não foi possível atualizar.</em>}</button>
}
function Limit({ l, now }: { l: PlanLimit; now: number }) {
  const over = !!l.resetsAt && l.resetsAt <= now
  return <span className={`limit${l.used >= 90 ? ' critical' : l.used >= 75 ? ' warning' : ''}`}>
    <span><b>{l.label}</b><strong>{over ? 'Renovando' : l.used >= 100 ? 'Esgotado' : `Restam ${100 - l.used}%`}</strong></span>
    <i><i style={{ width: `${over ? 0 : l.used}%` }} /></i>
    <small><span>{l.used}% usado</span>{l.resetsAt && !over && <span>{resetText(l.resetsAt, now)}</span>}</small>
  </span>
}
