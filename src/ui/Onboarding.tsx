import { ArrowLeft, ArrowRight, Check, FolderOpen, MessagesSquare, Minus, MonitorPlay, Rocket, Plus, Sparkles, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AGENT_MODELS, LIMITS, OFFICE_STYLES, STYLE_LABEL, type AgentDraft, type AgentModel, type ClaudeSessionInfo, type CompanyProposal, type OfficeStyle } from '../../shared/types'
import { api, message } from '../api'
import { attempt, openSession, removeSession, toast, useAtlas } from '../store'
import { Conversation } from './Chat'
import { NeedsStep } from './Connections'
import { ago, plural } from './format'
import { Interview } from './Interview'
import { Loading } from './kit'
import { regroup, type Dept } from './regroup'

type Step = 'origin' | 'interview' | 'chat' | 'name' | 'agents' | 'departments' | 'connect' | 'style'
const BASE: Step[] = ['name', 'agents', 'departments', 'style'], FRESH: Step[] = ['name', 'agents', 'departments', 'connect', 'style']
const ABOUT: Record<OfficeStyle, string> = { startup: 'Concreto, trilhos de luz e sinuca no meio de tudo.', minimalista: 'Madeira clara, paredes brancas e muito respiro.', empresarial: 'Painéis de nogueira, couro e salas reservadas.', rural: 'Tijolo aparente, vigas de madeira e lampiões.' }

export function Onboarding({ draftId }: { draftId: string }) {
  const sessions = useAtlas(s => s.sessions), claude = useAtlas(s => s.claude), hasOther = sessions.some(s => s.status === 'active')
  const [step, setStep] = useState<Step>('origin'), [p, setP] = useState<CompanyProposal | null>(null), [name, setName] = useState(''), [depts, setDepts] = useState<Dept[]>([]), [style, setStyle] = useState<OfficeStyle | null>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null), [user, setUser] = useState(false), [models, setModels] = useState<Record<string, AgentModel>>({})
  const agents = useMemo(() => new Map(p?.agents.map(a => [a.key, a])), [p])
  const accept = (x: CompanyProposal | null | undefined, next: Step = 'name') => { if (!x) return; setP(x); if (next === 'name') setModels({}); setName(n => (next === 'departments' ? n : x.name)); setDepts(x.departments.map(d => ({ ...d, agentKeys: [...d.agentKeys] }))); setStep(next) }
  useEffect(() => { void api.proposal(draftId).then(x => x && accept(x)); return api.on('proposal', e => { if (e.draftId === draftId) setP(cur => (cur ? e.proposal : cur)) }) }, [draftId]) // eslint-disable-line
  const run = async (label: string, fn: () => Promise<CompanyProposal | null>, next?: Step) => { setBusy(label); setError(null); try { accept(await fn(), next) } catch (e) { setError(message(e)) } setBusy(null) }
  const STEPS = p?.runtime === 'claude' && !p.projectPath && p.needs ? FRESH : BASE, problems = check(depts, name), at = STEPS.indexOf(step)
  const create = async () => {
    if (!p || !style) return
    setBusy(p.routing?.status === 'running' ? 'Terminando de escolher os modelos e construindo o prédio' : 'Construindo o prédio'); setError(null)
    try { const s = await api.commit(draftId, { name: name.trim(), description: p.description, style, departments: depts.map(({ name, managerKey, agentKeys }) => ({ name: name.trim(), managerKey, agentKeys })), models }); if (s) { await openSession(s.session.id); useAtlas.setState({ section: 'overview' }) } } catch (e) { setError(message(e)) }
    setBusy(null)
  }
  const back = () => setStep(at > 0 ? STEPS[at - 1] : p?.runtime === 'claude' && !p.projectPath ? (p.order ? 'interview' : 'chat') : 'origin')
  return <main className="onboard">
    <header><img src="./icon.svg" alt="" /><b>ATLAS</b>{at >= 0 && <ol aria-label="Etapas">{STEPS.map((s, i) => <li key={s} className={i < at ? 'done' : i === at ? 'on' : ''} aria-current={i === at ? 'step' : undefined}>{i < at ? <Check /> : i + 1}</li>)}</ol>}
      <button className="link" onClick={() => { if (hasOther) useAtlas.setState({ draftId: null }); else { void removeSession(draftId) } }}><X />{hasOther ? 'Voltar ao prédio' : 'Cancelar'}</button></header>
    <div className="onboard-body" key={step}>
      {busy ? <Loading label={busy} /> : step === 'origin' ? <Origin draftId={draftId} run={run} user={user} setUser={setUser} chat={() => setStep('chat')} start={() => setStep('interview')} />
        : step === 'interview' ? <Interview draftId={draftId} onExit={() => setStep('origin')} onDone={x => accept(x)} />
        : step === 'chat' ? <div className="design glass"><Conversation sessionId={draftId} channel="design" hints={['Quero uma agência de marketing com redação, mídia e design', 'Quero uma equipe para manter um aplicativo web']} onProposal={x => { accept(x); toast('A proposta está pronta para você revisar.', 'info') }} /></div>
        : !p ? null
        : step === 'name' ? <div className="ask"><h1>Qual é o nome da empresa?</h1><input className="big" value={name} maxLength={80} autoFocus onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && name.trim()) setStep('agents') }} aria-label="Nome da empresa" />{p.description && <p className="quiet">{p.description}</p>}</div>
        : step === 'agents' ? <AgentsStep p={p} rescan={p.projectPath ? () => run('Relendo o projeto', () => api.rescanProject(draftId, !user).then(x => { setUser(!user); return x }), 'agents') : null} user={user} models={models} setModel={(k, m) => setModels(x => ({ ...x, [k]: m }))} retry={() => void attempt(() => api.routeModels(draftId))} />
        : step === 'departments' ? <DeptStep p={p} depts={depts} setDepts={setDepts} agents={agents} suggest={claude?.configured && p.agents.length > 1 ? () => void run('O Claude está organizando os departamentos', () => api.suggestDepartments(draftId), 'departments') : null} />
        : step === 'connect' ? <NeedsStep draftId={draftId} p={p} />
        : <div className="ask wide"><h1>Qual é a cara do escritório?</h1><p>São três plantas por estilo, que se alternam pelos andares.</p><div className="styles" role="radiogroup" aria-label="Estilo do escritório">{OFFICE_STYLES.map(s => <StyleCard key={s} style={s} on={style === s} pick={() => setStyle(s)} />)}</div>{p.routing && p.routing.status !== 'done' && <RoutingNote p={p} retry={() => void attempt(() => api.routeModels(draftId))} />}</div>}
      {error && <p className="err" role="alert">{error}</p>}
    </div>
    {!busy && step !== 'origin' && step !== 'interview' && <footer><button className="btn" onClick={back}><ArrowLeft />Voltar</button>{step === 'departments' && problems && <p className="err">{problems}</p>}
      {at >= 0 && (step === 'style' ? <button className="btn primary" disabled={!style || !!problems} onClick={() => void create()}>{p?.runtime === 'claude' && !p.projectPath ? 'Escolher pasta e criar' : 'Criar empresa'}</button> : <button className="btn primary" disabled={(step === 'name' && !name.trim()) || (step === 'agents' && !p?.agents.length) || (step === 'departments' && !!problems)} onClick={() => setStep(STEPS[at + 1])}>Continuar<ArrowRight /></button>)}</footer>}
  </main>
}
function check(depts: Dept[], name: string): string | null {
  if (!name.trim()) return 'Dê um nome à empresa.'
  if (!depts.length) return 'Crie pelo menos um departamento.'
  for (const d of depts) { if (!d.name.trim()) return 'Há um departamento sem nome.'; if (d.agentKeys.length > LIMITS.agentsPerDepartment) return `"${d.name}" passou de ${LIMITS.agentsPerDepartment} agentes.`; if (!d.agentKeys.length && !d.managerKey) return `"${d.name}" está vazio.` }
  return new Set(depts.map(d => d.name.trim().toLowerCase())).size < depts.length ? 'Há departamentos com o mesmo nome.' : null
}
function Origin({ draftId, run, user, setUser, chat, start }: { draftId: string; run: (l: string, f: () => Promise<CompanyProposal | null>) => Promise<void>; user: boolean; setUser: (v: boolean) => void; chat: () => void; start: () => void }) {
  const [list, setList] = useState<ClaudeSessionInfo[] | null>(null)
  useEffect(() => { void attempt(() => api.claudeSessions()).then(x => setList(x ?? [])) }, [])
  const projects = useMemo(() => { const m = new Map<string, ClaudeSessionInfo>(); for (const s of list ?? []) { const k = s.projectPath!; if (!m.has(k) || m.get(k)!.lastModified < s.lastModified) m.set(k, s) } return [...m.values()].sort((a, b) => b.lastModified - a.lastModified).slice(0, 40) }, [list])
  return <div className="ask wide"><h1>De onde vêm os seus agentes?</h1>
    <div className="origins">
      <section><h2><FolderOpen />De um projeto que já existe</h2><p>O ATLAS lê os agentes, as skills e os departamentos declarados no projeto e mostra o que encontrou antes de criar.</p><button className="btn primary" onClick={() => void run('Lendo o projeto', () => api.pickProject(draftId, user))}>Escolher pasta</button><label className="check"><input type="checkbox" checked={user} onChange={e => setUser(e.target.checked)} />Incluir meus agentes pessoais do Claude Code</label>
        <h3>Projetos com sessões do Claude Code</h3><div className="projects">{!list ? <Loading label="Procurando sessões" /> : projects.length ? projects.map(s => <button key={s.id} onClick={() => void run('Lendo o projeto', () => api.proposeFromClaudeSession(draftId, s.id, user))}><b>{s.projectPath!.split(/[\\/]/).pop()}</b><small className="mono">{s.projectPath}</small><time>há {ago(s.lastModified)}</time></button>) : <p className="quiet">Nenhuma sessão do Claude Code foi encontrada neste computador.</p>}</div></section>
      <section><h2><Rocket />Do zero, com uma entrevista</h2><p>O Claude pergunta sobre o seu negócio, uma etapa por vez, e monta a empresa: áreas, agentes, o que cada um pode fazer sozinho e por onde começar.</p><button className="btn primary" onClick={start}>Criar uma empresa do zero</button>
        <h2><MessagesSquare />De uma conversa</h2><p>Descreva a empresa ao Claude. Ele propõe departamentos e agentes, você ajusta, e o ATLAS cria o projeto numa pasta nova.</p><button className="btn" onClick={chat}>Conversar com o Claude</button>
        <h2><MonitorPlay />Só quero conhecer</h2><p>Um prédio de 10 andares e 110 personagens com atividade simulada, sempre identificado como demonstração.</p><button className="btn" onClick={() => void run('Preparando a demonstração', () => api.proposeDemo(draftId))}>Abrir demonstração</button></section>
    </div></div>
}
const MODEL_LABEL: Record<AgentModel, string> = { haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' }
/** Situação do agente que escolhe os modelos em segundo plano. */
function RoutingNote({ p, retry }: { p: CompanyProposal; retry: () => void }) {
  const r = p.routing; if (!r) return null
  if (r.status === 'running') return <div className="notice" role="status"><p className="waiting"><span className="spin" />Um agente está escolhendo o modelo de cada um em segundo plano. Pode continuar revisando.</p></div>
  if (r.status === 'error') return <div className="notice bad" role="alert"><p>Os modelos não foram escolhidos. {r.error} Sem isso, os agentes usam o modelo padrão do projeto.</p><button className="btn" onClick={retry}>Tentar de novo</button></div>
  return <details className="notice"><summary>Modelos escolhidos pelo custo e pela dificuldade de cada tarefa</summary>{r.error && <p>{r.error}</p>}{r.avoid.length > 0 && <><b>Onde evitar desperdício</b><ul>{r.avoid.map(x => <li key={x}>{x}</li>)}</ul></>}{r.savings.length > 0 && <><b>Como economizar</b><ul>{r.savings.map(x => <li key={x}>{x}</li>)}</ul></>}</details>
}
interface AgentsProps { p: CompanyProposal; rescan: (() => void) | null; user: boolean; models: Record<string, AgentModel>; setModel: (k: string, m: AgentModel) => void; retry: () => void }
function AgentsStep({ p, rescan, user, models, setModel, retry }: AgentsProps) {
  const fresh = p.runtime === 'claude' && !p.projectPath, n = plural(p.agents.length, 'agente', 'agentes')
  return <div className="ask wide"><h1>{p.agents.length ? (fresh ? `Sua empresa terá ${n}` : `${p.runtime === 'demo' ? 'A demonstração traz' : 'Encontramos'} ${n}`) : 'Nenhum agente foi encontrado'}</h1>
    <p>{p.agents.length ? `Cada um terá um personagem e uma mesa. O limite é de ${LIMITS.agentsPerDepartment} por departamento, mais o gerente.` : 'Este projeto não declara subagentes. Volte e escolha outra pasta, ou crie a empresa conversando com o Claude.'}</p>
    <div className="split">{fresh ? <ul className="sheets">{p.agents.map(a => <Sheet key={a.key} a={a} p={p} model={models[a.key] ?? (a.model as AgentModel | null)} setModel={m => setModel(a.key, m)} />)}</ul> : <ul className="found">{p.agents.map(a => <li key={a.key}><b>{a.name}</b><span>{a.role}</span></li>)}</ul>}
      <aside><RoutingNote p={p} retry={retry} />{p.order && p.order.length > 0 && <><h3>Por onde começar</h3><ol className="order">{p.order.map((o, i) => <li key={i}><b>{o.agent}</b><span>{o.reason}</span></li>)}</ol></>}<h3>O que foi analisado</h3><dl className="table">{p.analyzed.map(x => <div key={x.label}><dt>{x.label}</dt><dd className="wrap">{x.detail}</dd></div>)}</dl>{p.warnings.map(w => <p key={w} className="notice">{w}</p>)}{rescan && <button className="btn" onClick={rescan}>{user ? 'Tirar meus agentes pessoais' : 'Incluir meus agentes pessoais'}</button>}</aside></div></div>
}
function Sheet({ a, p, model, setModel }: { a: AgentDraft; p: CompanyProposal; model: AgentModel | null; setModel: (m: AgentModel) => void }) {
  const b = a.blueprint, dept = p.departments.find(d => d.managerKey === a.key || d.agentKeys.includes(a.key))?.name, why = model === a.model ? p.routing?.reasons[a.key] : undefined
  const rows: [string, string[]][] = b ? [['Tarefas', a.responsibilities], ['Recebe', b.inputs], ['Entrega', b.outputs], ['Faz sozinho', b.alone], ['Precisa da sua aprovação', b.approval], ['Próxima etapa', [b.handoff]], ['Medido por', [b.kpi]]] : [['Tarefas', a.responsibilities]]
  return <li><details><summary><span className="two"><b>{a.name}</b><small>{a.role}{dept && ` · ${dept}`}</small></span>{model ? <em className={`model ${model}`}>{MODEL_LABEL[model]}</em> : p.routing?.status === 'running' ? <span className="spin" aria-label="Escolhendo o modelo" /> : <em className="model">Modelo padrão</em>}</summary>
    <p>{b?.mission ?? a.description}</p><dl>{rows.filter(([, l]) => l.some(Boolean)).map(([t, l]) => <div key={t}><dt>{t}</dt><dd>{l.length > 1 ? <ul>{l.map(x => <li key={x}>{x}</li>)}</ul> : l[0]}</dd></div>)}
      <div><dt>Modelo</dt><dd><select value={model ?? ''} disabled={p.routing?.status === 'running'} onChange={e => setModel(e.target.value as AgentModel)} aria-label={`Modelo de ${a.name}`}>{!model && <option value="">Padrão do projeto</option>}{AGENT_MODELS.map(m => <option key={m} value={m}>{MODEL_LABEL[m]}</option>)}</select>{why && <small>{why}</small>}</dd></div></dl></details></li>
}
function DeptStep({ p, depts, setDepts, agents, suggest }: { p: CompanyProposal; depts: Dept[]; setDepts: (d: Dept[]) => void; agents: Map<string, AgentDraft>; suggest: (() => void) | null }) {
  const max = Math.min(LIMITS.departments, p.agents.length), min = Math.max(1, Math.ceil(depts.reduce((n, d) => n + d.agentKeys.length, 0) / LIMITS.agentsPerDepartment))
  const move = (key: string, to: number) => setDepts(depts.map((d, i) => ({ ...d, managerKey: d.managerKey === key ? null : d.managerKey, agentKeys: i === to ? [...d.agentKeys.filter(k => k !== key), key] : d.agentKeys.filter(k => k !== key) })))
  const lead = (i: number, key: string) => setDepts(depts.map((d, n) => { if (n !== i) return d; const all = [...(d.managerKey ? [d.managerKey] : []), ...d.agentKeys]; return { ...d, managerKey: key || null, managerBasis: key ? 'proposed' : null, agentKeys: all.filter(k => k !== key) } }))
  return <div className="ask wide"><h1>Quantos departamentos?</h1><p>Cada departamento ocupa um andar. Confira quem fica onde: depois de criada, a estrutura não muda.</p>
    <div className="count-row"><div className="stepper"><button className="icon" disabled={depts.length <= min} onClick={() => setDepts(regroup(depts, depts.length - 1))} aria-label="Menos departamentos"><Minus /></button><output>{depts.length}</output><button className="icon" disabled={depts.length >= max} onClick={() => setDepts(regroup(depts, depts.length + 1))} aria-label="Mais departamentos"><Plus /></button></div><span className="quiet">de até {max}</span>{suggest && <button className="btn" onClick={suggest}><Sparkles />Pedir sugestão ao Claude</button>}</div>
    <div className="deptgrid">{depts.map((d, i) => { const all = [...(d.managerKey ? [d.managerKey] : []), ...d.agentKeys], declared = p.departments.find(x => x.managerKey === d.managerKey && x.managerKey)?.managerBasis === 'declared'; return <article key={i}><header><b className="num">{i + 1}</b><input value={d.name} maxLength={60} onChange={e => setDepts(depts.map((x, n) => (n === i ? { ...x, name: e.target.value } : x)))} aria-label={`Nome do departamento ${i + 1}`} /><span className={d.agentKeys.length > 10 ? 'err' : 'quiet'}>{d.agentKeys.length}/10</span></header>
      <label>Gerente<select value={d.managerKey ?? ''} onChange={e => lead(i, e.target.value)}><option value="">Sem gerente</option>{all.map(k => <option key={k} value={k}>{agents.get(k)?.name}</option>)}</select></label>{d.managerKey && !declared && <small>Proposta: o projeto não declara um gerente.</small>}
      <ul>{d.agentKeys.map(k => <li key={k}><span>{agents.get(k)?.name}</span><select value={i} onChange={e => move(k, +e.target.value)} aria-label={`Departamento de ${agents.get(k)?.name}`}>{depts.map((x, n) => <option key={n} value={n}>{x.name || `Andar ${n + 1}`}</option>)}</select></li>)}</ul></article> })}</div></div>
}
function StyleCard({ style, on, pick }: { style: OfficeStyle; on: boolean; pick: () => void }) {
  const [n, setN] = useState(1)
  return <article className={`style ${on ? 'on' : ''}`}><button role="radio" aria-checked={on} onClick={pick}><span className="photo"><img src={`./escritorios/${style}-0${n}.jpg`} alt={`Escritório ${STYLE_LABEL[style]}, planta ${n}`} /></span><span className="two"><b>{STYLE_LABEL[style]}</b><small>{ABOUT[style]}</small></span>{on && <Check className="tick" />}</button><div>{[1, 2, 3].map(k => <button key={k} className={k === n ? 'on' : ''} onClick={() => setN(k)} aria-label={`Ver planta ${k}`} aria-pressed={k === n}>{k}</button>)}</div></article>
}
