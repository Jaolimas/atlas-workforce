import { Crosshair, History as HistoryIcon, Lock, MapPin, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EVENT_LABEL, type ActivityEvent } from '../../shared/events'
import type { AgentMemory, Task, TaskStatus } from '../../shared/types'
import { toolLabel } from '../../shared/tools'
import { api, message } from '../api'
import { openAgent, useAtlas } from '../store'
import { ago, clock, stamp, summary, tone } from './format'
import { Avatar, Empty, Loading, Prose, StateTag, useNow } from './kit'
import { showAgentHistory } from './Panels'
import { getEngine } from './Stage'

const TABS = ['Perfil', 'Atividade', 'Tarefas', 'Skills', 'Memória'] as const
const TASK: Record<TaskStatus, string> = { running: 'Em execução', completed: 'Concluída', failed: 'Com erro', interrupted: 'Interrompida' }
export function AgentDrawer({ id }: { id: string }) {
  const a = useAtlas(s => s.agents.get(id)), st = useAtlas(s => s.status[id]), snap = useAtlas(s => s.snap)!, following = useAtlas(s => s.camera.following === id), [tab, setTab] = useState<(typeof TABS)[number]>('Perfil')
  useNow(1000)
  if (!a) return null
  const dept = snap.departments.find(d => d.id === a.departmentId), manager = snap.agents.find(x => x.id === dept?.managerId)
  return <aside className="drawer glass" aria-label={`Agente ${a.name}`}>
    <header className="agent-head"><Avatar seed={a.appearanceSeed} size={76} body /><div><h2>{a.name}</h2><p>{a.role}</p><p className="quiet">{dept?.name}, andar {dept?.floor}</p>{st && <StateTag state={st.state} />}</div><button className="icon" onClick={() => openAgent(null)} aria-label="Fechar" title="Fechar (Esc)"><X /></button></header>
    <div className="now">{st?.task ? <><small>Tarefa atual</small><p>{st.task}</p></> : <p className="quiet">Sem tarefa neste momento.</p>}<span className="mono">{st?.tool && `${toolLabel(st.tool)} · `}{st ? `há ${ago(st.since)}` : ''}</span></div>
    <div className="actions"><button className="btn" aria-pressed={following} onClick={() => { openAgent(id, true); getEngine()?.followAgent(following ? null : id) }}><Crosshair />{following ? 'Parar de seguir' : 'Seguir'}</button><button className="btn" onClick={() => openAgent(id, true)}><MapPin />Ver no andar</button><button className="btn" onClick={() => showAgentHistory(a)}><HistoryIcon />Histórico</button></div>
    <div className="tabs" role="tablist">{TABS.map(t => <button key={t} role="tab" aria-selected={t === tab} onClick={() => setTab(t)}>{t}</button>)}</div>
    <div className="scroll" role="tabpanel">
      {tab === 'Perfil' && <>{a.description && <p>{a.description}</p>}{a.responsibilities.length > 0 && <><h3>Responsabilidades</h3><ul>{a.responsibilities.map(r => <li key={r}>{r}</li>)}</ul></>}<h3>Ferramentas</h3>{a.tools.length ? <div className="chips">{a.tools.map(t => <code key={t}>{t}</code>)}</div> : <p className="quiet">O projeto não restringe as ferramentas deste agente.</p>}
        <dl className="table"><div><dt>Coordenação</dt><dd>{a.isManager ? 'É o gerente do departamento' : manager ? <button className="link" onClick={() => openAgent(manager.id)}>{manager.name}</button> : 'Sem gerente'}</dd></div><div><dt>Mesa</dt><dd>{a.isManager ? 'Sala da gerência' : `Mesa ${a.seat}`}</dd></div><div><dt>Modelo</dt><dd>{a.model ?? 'O padrão do projeto'}</dd></div>{a.sourcePath && <div><dt>Definido em</dt><dd className="mono wrap">{a.sourcePath}</dd></div>}<div><dt>Identificador</dt><dd className="mono wrap">{a.key}</dd></div></dl></>}
      {tab === 'Atividade' && <Timeline id={id} />}{tab === 'Tarefas' && <Tasks id={id} />}
      {tab === 'Skills' && (a.skills.length ? a.skills.map(s => <article key={s.id} className="skill"><header><b>{s.name}</b>{s.status === 'missing' && <em className="tag bad">não encontrada</em>}</header>{s.description && <p>{s.description}</p>}<small>{s.origin}{s.tools.length > 0 && ` · ${s.tools.join(', ')}`}</small></article>) : <Empty icon={<Lock />} title="Nenhuma skill declarada">O projeto não associa skills a este agente.</Empty>)}
      {tab === 'Memória' && <Memory id={id} />}
    </div>
  </aside>
}
/** Recarrega quando chega evento novo do próprio agente, sem consultas periódicas. */
function useAgentData<T>(id: string, load: (session: string) => Promise<T>) {
  const session = useAtlas(s => s.snap!.session.id), last = useAtlas(s => s.feed.find(e => e.agentId === id)?.id), [r, setR] = useState<{ data?: T; error?: string }>({})
  useEffect(() => { let live = true; load(session).then(data => live && setR({ data }), e => live && setR({ error: message(e) })); return () => { live = false } }, [session, id, last]) // eslint-disable-line
  return r
}
function Timeline({ id }: { id: string }) {
  const { data, error } = useAgentData(id, s => api.events(s, { agentId: id, limit: 60 }))
  if (error) return <Empty icon={<HistoryIcon />} title="Não foi possível ler">{error}</Empty>
  if (!data) return <Loading />
  return data.items.length ? <ol className="timeline">{data.items.map((e: ActivityEvent) => <li key={e.id}><i style={{ background: tone(e.type) }} /><time>{clock(e.timestamp)}</time><b>{EVENT_LABEL[e.type]}</b>{summary(e) && <p>{summary(e)}</p>}</li>)}</ol> : <Empty icon={<HistoryIcon />} title="Nenhuma atividade registrada" />
}
function Tasks({ id }: { id: string }) {
  const { data, error } = useAgentData(id, s => api.tasks(s, id))
  if (error) return <Empty icon={<HistoryIcon />} title="Não foi possível ler">{error}</Empty>
  if (!data) return <Loading />
  const order = [...data].sort((a, b) => Number(b.status === 'running') - Number(a.status === 'running') || b.startedAt - a.startedAt)
  return order.length ? order.map((t: Task) => <article key={t.id} className={`task ${t.status}`}><header><b>{t.title}</b><span>{TASK[t.status]}</span></header>{t.result && <details><summary>Resultado</summary><Prose text={t.result} /></details>}<small>{stamp(t.startedAt)}{t.endedAt && `, durou ${ago(t.startedAt, t.endedAt)}`}</small></article>) : <Empty icon={<HistoryIcon />} title="Nenhuma tarefa registrada" />
}
function Memory({ id }: { id: string }) {
  const session = useAtlas(s => s.snap!.session.id), [m, setM] = useState<AgentMemory | null>(null), [error, setError] = useState<string | null>(null), [n, setN] = useState(0)
  useEffect(() => { let live = true; setM(null); api.memory(session, id).then(x => live && setM(x), e => live && setError(message(e))); return () => { live = false } }, [session, id, n])
  const body = useMemo(() => m?.available && <Prose text={m.content} />, [m])
  if (error) return <Empty icon={<Lock />} title="Não foi possível ler">{error}</Empty>
  if (!m) return <Loading label="Lendo memory.md" />
  if (!m.available) return <Empty icon={<Lock />} title="Sem memória para mostrar">{m.reason}</Empty>
  return <><p className="readonly"><Lock />Somente leitura{m.updatedAt && `, atualizada em ${stamp(m.updatedAt)}`}<button className="link" onClick={() => setN(n + 1)}>Reler</button></p><p className="mono wrap quiet">{m.path}</p>{body}</>
}
