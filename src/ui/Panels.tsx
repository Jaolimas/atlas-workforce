import { Activity, Building2, Check, ChevronRight, ClipboardCheck, Copy, Pause, Play, Search, Trash2, UserRound, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { EVENT_LABEL, EVENT_TYPES, type ActivityEvent, type EventQuery, type EventType } from '../../shared/events'
import { LIMITS, STATE_LABEL, STYLE_LABEL, type Agent, type OperationalState } from '../../shared/types'
import { api, message } from '../api'
import { attempt, goFloor, newSession, openAgent, openSession, removeSession, useAtlas, type Section } from '../store'
import { ago, clock, date, plural, SOURCE, stamp, STATE_VAR, summary, tone } from './format'
import { Avatar, Dialog, Empty, Loading, StateDot, useNow, VirtualList } from './kit'

export const SECTION_TITLE: Record<Section, string> = { overview: 'Visão geral', company: 'Empresa', departments: 'Departamentos', agents: 'Agentes', approvals: 'Aprovações', activity: 'Atividades', history: 'Histórico', sessions: 'Sessões' }
const VIEWS: Record<Section, () => React.JSX.Element | null> = { overview: Overview, company: CompanyInfo, departments: Departments, agents: Agents, approvals: Approvals, activity: Live, history: History, sessions: Sessions }
export function Panel() {
  const section = useAtlas(s => s.section), has = useAtlas(s => !!s.snap)
  if (!section || (!has && section !== 'sessions')) return null
  const View = VIEWS[section]
  return <section className="panel glass" aria-label={SECTION_TITLE[section]} key={section}><header><h2>{SECTION_TITLE[section]}</h2><button className="icon" onClick={() => useAtlas.setState({ section: null })} aria-label="Fechar painel" title="Fechar painel (Esc)"><X /></button></header><View /></section>
}

const STATES: OperationalState[] = ['working', 'waiting', 'idle', 'error', 'disconnected']
function StateBar() {
  const m = useAtlas(s => s.metrics)!
  return <><div className="bar" role="img" aria-label={STATES.map(s => `${STATE_LABEL[s]}: ${m[s]}`).join(', ')}>{STATES.map(s => m[s] > 0 && <i key={s} style={{ flexGrow: m[s], background: STATE_VAR[s] }} />)}</div>
    <dl className="legend">{STATES.map(s => <div key={s}><dt><StateDot state={s} />{STATE_LABEL[s]}</dt><dd>{m[s]}</dd></div>)}</dl></>
}
function Overview() {
  const m = useAtlas(s => s.metrics), snap = useAtlas(s => s.snap)!, status = useAtlas(s => s.status), agents = useAtlas(s => s.agents), feed = useAtlas(s => s.feed); useNow(5000)
  if (!m) return <Loading />
  const busy = Object.values(status).filter(s => s.state === 'working').sort((a, b) => b.since - a.since).slice(0, 8)
  return <div className="scroll">
    <LinkNotice />
    <p className="lead"><strong>{m.working}</strong> de {plural(m.agents, 'agente', 'agentes')} {m.working === 1 ? 'está trabalhando' : 'estão trabalhando'} agora.</p>
    <StateBar />
    <dl className="facts"><div><dt>Tarefas em execução</dt><dd>{m.tasksRunning}</dd></div><div><dt>Concluídas</dt><dd>{m.tasksCompleted}</dd></div><div><dt>Com erro</dt><dd>{m.tasksFailed}</dd></div><div><dt>Aprovações pendentes</dt><dd>{m.approvalsPending}</dd></div><div><dt>Departamentos</dt><dd>{snap.departments.length}</dd></div></dl>
    <h3>Trabalhando agora</h3>
    {busy.length ? busy.map(s => { const a = agents.get(s.agentId)!; return <AgentRow key={a.id} a={a} sub={s.task ?? s.tool ?? 'Tarefa sem título'} end={ago(s.since)} /> }) : <p className="quiet">Ninguém está em tarefa neste momento.</p>}
    <h3>Últimos acontecimentos</h3>
    {feed.length ? feed.slice(0, 8).map(e => <EventRow key={e.id} e={e} />) : <p className="quiet">Nenhum evento foi registrado ainda.</p>}
  </div>
}
/** Diz com clareza quando não há dados em tempo real (seção 29.3). */
function LinkNotice() {
  const s = useAtlas(x => x.snap!.session)
  if (s.runtime === 'demo') return <div className="notice demo"><b>Demonstração</b><p>Agentes, tarefas e aprovações desta empresa são simulados. Nada aqui é trabalho real.</p></div>
  if (s.runtime === 'claude' && !s.link.hooks) return <div className="notice"><b>Tempo real desligado</b><p>O ATLAS mostra só o histórico deste projeto. Ligue os avisos para ver o trabalho enquanto acontece.</p><button className="btn" onClick={() => void attempt(() => api.setHooks(s.id, true))}>Ligar tempo real</button><small>Acrescenta entradas de aviso em <code>.claude/settings.local.json</code> do projeto. Elas saem quando você fecha o ATLAS ou desliga aqui.</small></div>
  if (s.link.state !== 'connected') return <div className="notice bad"><b>Sem conexão</b><p>{s.link.detail}</p></div>
  return null
}
function CompanyInfo() {
  const { company, session, departments, agents } = useAtlas(s => s.snap)!, [url, setUrl] = useState<string | null>(null)
  return <div className="scroll">
    <p className="lead">{company.name}</p>{company.description && <p>{company.description}</p>}
    <LinkNotice />
    <dl className="table"><div><dt>Estilo do escritório</dt><dd>{STYLE_LABEL[company.style]}</dd></div><div><dt>Andares</dt><dd>{departments.length}</dd></div><div><dt>Agentes</dt><dd>{agents.length}</dd></div><div><dt>Gerentes</dt><dd>{agents.filter(a => a.isManager).length}</dd></div><div><dt>Criada em</dt><dd>{date(company.createdAt)}</dd></div>
      <div><dt>Origem</dt><dd>{session.runtime === 'claude' ? 'Claude Code' : session.runtime === 'demo' ? 'Demonstração' : 'Runtime externo'}</dd></div>{session.projectPath && <div><dt>Projeto</dt><dd className="mono wrap">{session.projectPath}</dd></div>}
      <div><dt>Conexão</dt><dd>{session.link.detail}</dd></div>{session.link.lastEventAt && <div><dt>Último evento</dt><dd>{stamp(session.link.lastEventAt)}</dd></div>}</dl>
    {session.runtime === 'claude' && session.link.hooks && <button className="btn" onClick={() => void attempt(() => api.setHooks(session.id, false))}>Desligar tempo real</button>}
    {session.runtime !== 'demo' && <><h3>Receber eventos de outro sistema</h3><p className="quiet">Qualquer programa deste computador pode publicar atividades dos agentes neste endereço. Ele contém um código secreto: trate-o como senha.</p>{url ? <button className="copy mono" onClick={() => void navigator.clipboard.writeText(url).then(() => useAtlas.setState({}))} title="Copiar endereço"><span>{url}</span><Copy /></button> : <button className="btn" onClick={() => void attempt(async () => setUrl(await api.endpoint(session.id)))}>Mostrar endereço</button>}</>}
    <p className="footnote">A estrutura da empresa é somente leitura. Para mudar agentes ou skills, altere o próprio projeto no Claude Code e crie uma nova sessão.</p>
  </div>
}
function AgentRow({ a, sub, end }: { a: Agent; sub?: string; end?: string }) {
  const st = useAtlas(s => s.status[a.id]), on = useAtlas(s => s.agentId === a.id)
  return <button className={`row ${on ? 'on' : ''}`} onClick={() => openAgent(a.id)}><Avatar seed={a.appearanceSeed} /><span className="two"><b>{a.name}{a.isManager && <em>Gerente</em>}</b><small>{sub ?? st?.task ?? a.role}</small></span>{end && <time>{end}</time>}<StateDot state={st?.state ?? 'disconnected'} /></button>
}
function Departments() {
  const { departments, agents, company } = useAtlas(s => s.snap)!, status = useAtlas(s => s.status), floorId = useAtlas(s => s.floorId), mode = useAtlas(s => s.mode), [open, setOpen] = useState<string | null>(mode === 'floor' ? floorId : null)
  useEffect(() => { if (mode === 'floor') setOpen(floorId) }, [mode, floorId])
  return <div className="scroll">{[...departments].sort((a, b) => b.floor - a.floor).map(d => {
    const team = agents.filter(a => a.departmentId === d.id), n = (s: OperationalState) => team.filter(a => status[a.id]?.state === s).length, manager = team.find(a => a.isManager), on = open === d.id
    return <article key={d.id} className={`dept ${on ? 'on' : ''}`}>
      <button className="dept-head" onClick={() => { if (on) setOpen(null); else { setOpen(d.id); goFloor(d.id) } }} aria-expanded={on}><b className="num">{d.floor}</b><span className="two"><b>{d.name}</b><small>{plural(team.length, 'agente', 'agentes')}, {n('working')} trabalhando</small></span><span className="mini">{STATES.map(s => n(s) > 0 && <i key={s} style={{ flexGrow: n(s), background: STATE_VAR[s] }} />)}</span><ChevronRight className="chev" /></button>
      {on && <div className="dept-body"><dl className="table"><div><dt>Escritório</dt><dd>{STYLE_LABEL[company.style]}, modelo {d.officeModel.slice(-1)}</dd></div><div><dt>Agrupado por</dt><dd>{d.basis}</dd></div><div><dt>Gerente</dt><dd>{manager ? <>{manager.name}{d.managerBasis === 'proposed' && <em className="tag" title="O projeto não declara um gerente; esta escolha veio da proposta que você confirmou">proposto</em>}</> : 'Sem gerente'}</dd></div><div><dt>Trabalhando / livres</dt><dd>{n('working')} / {n('idle')}</dd></div></dl>
        {team.sort((a, b) => a.seat - b.seat).map(a => <AgentRow key={a.id} a={a} />)}
        <button className="link" onClick={() => { historyPreset = { departmentId: d.id }; useAtlas.setState({ section: 'history' }) }}>Ver histórico do departamento</button></div>}
    </article>
  })}</div>
}
function Agents() {
  const { agents, departments } = useAtlas(s => s.snap)!, status = useAtlas(s => s.status), [q, setQ] = useState(''), [state, setState] = useState<OperationalState | ''>(''), [dept, setDept] = useState('')
  const names = useMemo(() => new Map(departments.map(d => [d.id, d])), [departments])
  const list = useMemo(() => { const t = q.trim().toLowerCase(); return agents.filter(a => (!t || `${a.name} ${a.role} ${names.get(a.departmentId)?.name}`.toLowerCase().includes(t)) && (!dept || a.departmentId === dept) && (!state || status[a.id]?.state === state)).sort((a, b) => names.get(a.departmentId)!.floor - names.get(b.departmentId)!.floor || a.seat - b.seat) }, [agents, q, dept, state, state && status, names])
  return <><div className="filters"><label className="search"><Search /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Nome, função ou departamento" aria-label="Buscar agente" autoFocus /></label>
    <select value={dept} onChange={e => setDept(e.target.value)} aria-label="Departamento"><option value="">Departamento</option>{departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
    <select value={state} onChange={e => setState(e.target.value as OperationalState)} aria-label="Estado"><option value="">Estado</option>{STATES.map(s => <option key={s} value={s}>{STATE_LABEL[s]}</option>)}</select></div>
    {list.length ? <VirtualList items={list} row={54} keyOf={a => a.id} render={a => <AgentRow a={a} sub={status[a.id]?.task ?? `${a.role} · ${names.get(a.departmentId)?.name}`} />} /> : <Empty icon={<UserRound />} title="Nenhum agente encontrado"><button className="link" onClick={() => { setQ(''); setDept(''); setState('') }}>Limpar filtros</button></Empty>}</>
}
function Approvals() {
  const list = useAtlas(s => s.approvals), agents = useAtlas(s => s.agents), demo = useAtlas(s => s.snap!.session.runtime === 'demo'); useNow(10000)
  const pending = list.filter(a => a.status === 'pending'), done = list.filter(a => a.status !== 'pending').slice(0, 60)
  const card = (a: (typeof list)[number]) => { const who = a.agentId ? agents.get(a.agentId) : null; return <article key={a.id} className={`approval ${a.status}`}><header><b>{a.title}</b><span>{a.status === 'pending' ? 'Pendente' : a.status === 'resolved' ? 'Encerrada' : 'Expirada'}</span></header>{a.description && <p>{a.description}</p>}{a.context && <pre>{a.context}</pre>}<footer>{who ? <button className="link" onClick={() => openAgent(who.id, true)}>{who.name}</button> : 'Agente fora da empresa'}<time>{a.status === 'pending' ? `há ${ago(a.createdAt)}` : stamp(a.resolvedAt ?? a.createdAt)}</time></footer></article> }
  return <div className="scroll"><p className="quiet">{demo ? 'Pedidos simulados, encerrados pela própria demonstração.' : 'O ATLAS só mostra os pedidos. Para aceitar ou recusar, responda na janela do Claude Code onde o agente está rodando.'}</p>
    {pending.length ? pending.map(card) : <Empty icon={<ClipboardCheck />} title="Nada esperando aprovação" />}{done.length > 0 && <><h3>Anteriores</h3>{done.map(card)}</>}</div>
}
function EventRow({ e }: { e: ActivityEvent }) {
  const a = useAtlas(s => (e.agentId ? s.agents.get(e.agentId) : undefined)), text = summary(e)
  return <button className="event" onClick={() => a && openAgent(a.id)} disabled={!a} title={[EVENT_LABEL[e.type], text, e.payload.detail, `Origem: ${SOURCE[e.source] ?? e.source}`, stamp(e.timestamp)].filter(Boolean).join('\n')}><i style={{ background: tone(e.type) }} /><span className="two"><b>{a?.name ?? e.payload.agentLabel ?? 'Sessão'} <span>{EVENT_LABEL[e.type].toLowerCase()}</span></b><small>{e.payload.tool && text !== e.payload.tool ? `${e.payload.tool}: ${text}` : text || 'Sem detalhes'}</small></span><time>{clock(e.timestamp)}</time></button>
}
function Live() {
  const feed = useAtlas(s => s.feed), [frozen, setFrozen] = useState<ActivityEvent[] | null>(null), list = frozen ?? feed
  return <><div className="filters slim"><button className="btn" onClick={() => setFrozen(frozen ? null : feed)}>{frozen ? <><Play />Retomar</> : <><Pause />Pausar a lista</>}</button>{frozen && <span className="quiet">{plural(Math.max(0, feed.findIndex(e => e.id === frozen[0]?.id)), 'evento novo', 'eventos novos')}</span>}</div>
    {list.length ? <VirtualList items={list} row={52} keyOf={e => e.id} render={e => <EventRow e={e} />} /> : <Empty icon={<Activity />} title="Nenhuma atividade ainda">Os eventos aparecem aqui assim que um agente começar a trabalhar.</Empty>}</>
}

let historyPreset: EventQuery | null = null
const PERIODS: [string, string, number][] = [['', 'Período', 0], ['1h', 'Última hora', 36e5], ['24h', 'Últimas 24 horas', 864e5], ['7d', 'Últimos 7 dias', 6048e5], ['30d', 'Últimos 30 dias', 2592e6]]
function History() {
  const { departments, agents, session } = useAtlas(s => s.snap)!
  const [f, setF] = useState(() => { const p = historyPreset; historyPreset = null; return { dept: p?.departmentId ?? '', agent: p?.agentId ?? '', type: '', period: '', outcome: '' } }), [items, setItems] = useState<ActivityEvent[] | null>(null), [total, setTotal] = useState(0), [error, setError] = useState<string | null>(null)
  const cursor = useRef<string | null>(null), busy = useRef(false), run = useRef(0)
  const query = useCallback((): EventQuery => ({ limit: 100, ...(f.dept && { departmentId: f.dept }), ...(f.agent && { agentId: f.agent }), ...(f.type && { type: f.type as EventType }), ...(f.outcome && { outcome: f.outcome as 'ok' }), ...(f.period && { from: Date.now() - PERIODS.find(p => p[0] === f.period)![2] }) }), [f])
  useEffect(() => { const id = ++run.current; setItems(null); setError(null); busy.current = true; void api.events(session.id, query()).then(p => { if (id !== run.current) return; setItems(p.items); setTotal(p.total); cursor.current = p.nextCursor }).catch(e => id === run.current && setError(message(e))).finally(() => { if (id === run.current) busy.current = false }) }, [query, session.id])
  const more = useCallback(() => { if (busy.current || !cursor.current) return; busy.current = true; const id = run.current; void api.events(session.id, { ...query(), cursor: cursor.current }).then(p => { if (id !== run.current) return; setItems(o => [...(o ?? []), ...p.items]); cursor.current = p.nextCursor }).catch(e => setError(message(e))).finally(() => { busy.current = false }) }, [query, session.id])
  const sel = (k: keyof typeof f, label: string, options: [string, string][]) => <select value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value, ...(k === 'dept' ? { agent: '' } : {}) })} aria-label={label}>{options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
  return <><div className="filters grid">{sel('dept', 'Departamento', [['', 'Departamento'], ...departments.map(d => [d.id, d.name] as [string, string])])}{sel('agent', 'Agente', [['', 'Agente'], ...agents.filter(a => !f.dept || a.departmentId === f.dept).map(a => [a.id, a.name] as [string, string])])}{sel('type', 'Tipo', [['', 'Tipo de evento'], ...EVENT_TYPES.map(t => [t, EVENT_LABEL[t]] as [string, string])])}{sel('period', 'Período', PERIODS.map(p => [p[0], p[1]]))}{sel('outcome', 'Resultado', [['', 'Resultado'], ['ok', 'Concluído'], ['error', 'Com erro'], ['waiting', 'Aguardando']])}<span className="quiet count">{items ? plural(total, 'evento', 'eventos') : ''}</span></div>
    {error ? <Empty icon={<Activity />} title="O histórico não pôde ser lido">{error}</Empty> : !items ? <Loading label="Lendo o histórico" /> : items.length ? <VirtualList items={items} row={52} keyOf={e => e.id} onEnd={more} render={e => <EventRow e={e} />} /> : <Empty icon={<Activity />} title="Nada com esses filtros"><button className="link" onClick={() => setF({ dept: '', agent: '', type: '', period: '', outcome: '' })}>Limpar filtros</button></Empty>}</>
}
export function showAgentHistory(a: Agent) { historyPreset = { departmentId: a.departmentId, agentId: a.id }; useAtlas.setState({ section: null }); setTimeout(() => useAtlas.setState({ section: 'history' })) }

function Sessions() {
  const sessions = useAtlas(s => s.sessions), active = useAtlas(s => s.snap?.session.id), [drop, setDrop] = useState<(typeof sessions)[number] | null>(null), [busy, setBusy] = useState(false)
  return <div className="scroll"><p className="quiet">Cada sessão guarda uma empresa separada. Cabem até {LIMITS.sessions}.</p>
    {sessions.map((s, i) => <article key={s.id} className={`session ${s.id === active ? 'on' : ''}`}><button onClick={() => (s.status === 'draft' ? useAtlas.setState({ draftId: s.id }) : void openSession(s.id))}><b className="num">{i + 1}</b><span className="two"><b>{s.name ?? 'Empresa em criação'}</b><small>{s.status === 'draft' ? 'Continuar a configuração' : `${plural(s.agents, 'agente', 'agentes')}, ${s.runtime === 'demo' ? 'demonstração' : s.link.state === 'connected' ? 'conectada' : 'sem conexão'}`}</small></span>{s.id === active && <em><Check />Aberta</em>}</button><button className="icon" onClick={() => setDrop(s)} title="Remover do ATLAS" aria-label={`Remover ${s.name ?? 'sessão'}`}><Trash2 /></button></article>)}
    {sessions.length < LIMITS.sessions ? <button className="btn wide" onClick={() => void newSession()}><Building2 />Nova empresa</button> : <p className="quiet">As três vagas estão ocupadas. Remova uma sessão para abrir espaço.</p>}
    {drop && <Dialog title="Remover esta sessão?" onClose={() => setDrop(null)}><p><strong>{drop.name ?? 'A empresa em criação'}</strong> sai do ATLAS com o histórico e as conversas guardados aqui. Isso não pode ser desfeito.</p>{drop.projectPath && <p className="quiet">Os arquivos do projeto em <code>{drop.projectPath}</code> continuam intactos.</p>}<footer><button className="btn" onClick={() => setDrop(null)}>Manter</button><button className="btn danger" disabled={busy} onClick={() => { setBusy(true); void removeSession(drop.id).finally(() => { setBusy(false); setDrop(null) }) }}>Remover do ATLAS</button></footer></Dialog>}
  </div>
}
