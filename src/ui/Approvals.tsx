import { Check, ClipboardCheck, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { Approval, ApprovalDecision, ApprovalStatus } from '../../shared/types'
import { api } from '../api'
import { attempt, openAgent, useAtlas } from '../store'
import { ago, stamp } from './format'
import { Empty, useNow } from './kit'

const STATUS: Record<ApprovalStatus, string> = { pending: 'Esperando você', resolved: 'Encerrada', expired: 'Expirada', approved: 'Aprovada', denied: 'Recusada' }

export function Approvals() {
  const list = useAtlas(s => s.approvals), demo = useAtlas(s => s.snap!.session.runtime === 'demo'); useNow(10000)
  // O pedido mais antigo fica no topo: um novo entra embaixo e não empurra os botões.
  const pending = list.filter(a => a.status === 'pending').sort((a, b) => a.createdAt - b.createdAt), done = list.filter(a => a.status !== 'pending').slice(0, 60), ids = pending.map(a => a.id).join()
  // Quando a lista muda, os botões esperam um instante, para um clique não cair no pedido que tomou o lugar do anterior.
  const [steady, setSteady] = useState(''); useEffect(() => { const t = setTimeout(() => setSteady(ids), 500); return () => clearTimeout(t) }, [ids])
  return <div className="scroll">{demo && <p className="quiet">Pedidos simulados. Aprovar ou recusar não executa nada.</p>}
    {pending.length ? pending.map(a => <Pending key={a.id} a={a} armed={steady === ids} />) : <Empty icon={<ClipboardCheck />} title="Nada esperando aprovação" />}
    {done.length > 0 && <><h3>Anteriores</h3>{done.map(a => <article key={a.id} className={`approval ${a.status}`}><header><b>{a.title}</b><span>{STATUS[a.status]}</span></header>{a.description && <p>{a.description}</p>}{a.context && <pre>{a.context}</pre>}<footer><Who a={a} /><time>{stamp(a.resolvedAt ?? a.createdAt)}</time></footer></article>)}</>}</div>
}
function Who({ a }: { a: Approval }) {
  const who = useAtlas(s => (a.agentId ? s.agents.get(a.agentId) : null))
  return who ? <button className="link" onClick={() => openAgent(who.id, true)}>{who.name}</button> : <span>Agente fora da empresa</span>
}
export function Pending({ a, armed }: { a: Approval; armed: boolean }) {
  const session = useAtlas(s => s.snap!.session.id), [busy, setBusy] = useState(false), [refusing, setRefusing] = useState(false), [note, setNote] = useState(''), r = a.request
  const decide = (d: ApprovalDecision) => { setBusy(true); void attempt(() => api.decide(session, a.id, d, note)).finally(() => setBusy(false)) }
  return <article className="approval pending"><header><b>{a.title}</b><span>{STATUS.pending}</span></header>
    <footer><Who a={a} /><time>há {ago(a.createdAt)}</time></footer>
    {r ? <>{r.note && <p className="notice bad">{r.note}</p>}
      <dl className="request">{r.fields.map(f => <div key={f.key} className={f.key}><dt>{f.label}</dt><dd><pre tabIndex={0}>{f.value || '(vazio)'}</pre></dd></div>)}{r.cwd && <div><dt>Pasta de trabalho</dt><dd><pre>{r.cwd}</pre></dd></div>}<div><dt>Ferramenta</dt><dd><pre>{r.tool}</pre></dd></div></dl>
      {r.truncated && <p className="notice bad">{r.inside ? 'O pedido é grande demais para aparecer inteiro. Recuse e peça que seja dividido em partes.' : 'O pedido é grande demais para aparecer inteiro aqui. Responda no Claude Code, onde ele está completo.'}</p>}
      {refusing && <label className="why">Motivo da recusa (opcional)<textarea rows={2} maxLength={1000} autoFocus value={note} onChange={e => setNote(e.target.value)} placeholder="O agente recebe este texto" /></label>}
      <div className="decide">{refusing ? <><button className="btn" onClick={() => setRefusing(false)}>Voltar</button><button className="btn danger" disabled={busy || !armed} onClick={() => decide('deny')}><X />Confirmar recusa</button></> : <><button className="btn" disabled={busy || !armed} onClick={() => setRefusing(true)}><X />Recusar</button><button className="btn primary" disabled={busy || !armed || r.truncated} onClick={() => decide('approve')}><Check />Aprovar</button></>}</div>
      {!refusing && r.always && !r.truncated && <button className="link" disabled={busy || !armed} onClick={() => decide('always')}>Aprovar e sempre permitir: {r.always.label}</button>}
      {!refusing && !r.inside && <button className="link" disabled={busy || !armed} onClick={() => decide('release')}>Responder no Claude Code</button>}</>
    : <>{a.description && <p>{a.description}</p>}{a.context && <pre>{a.context}</pre>}<p className="quiet">Este pedido só pode ser respondido na janela onde o agente está rodando.</p></>}
  </article>
}
