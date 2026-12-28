import { Check, ChevronDown, ExternalLink, FileUp, FolderOpen, Plug, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { CompanyProposal, ConnectionNeed, ConnectorInfo, NeedsReport } from '../../shared/types'
import { api, message } from '../api'
import { attempt, useAtlas } from '../store'
import { Loading } from './kit'

export function useConnections(sessionId: string) {
  const [list, setList] = useState<ConnectorInfo[] | null>(null)
  useEffect(() => { let on = true; const load = () => void attempt(() => api.connections(sessionId)).then(x => on && x && setList(x)); load(); const off = api.on('connections', load); return () => { on = false; off() } }, [sessionId])
  return list
}
const on = (c: ConnectorInfo) => c.used && c.state === 'ready'
const label = (c: ConnectorInfo) => (on(c) ? 'Pronta' : c.state === 'connecting' ? 'Conectando' : c.state === 'error' ? 'Precisa de atenção' : c.state === 'ready' ? 'Conta conectada, desligada aqui' : 'Não conectada')

/** Um serviço com o passo a passo para conectar. Usado no painel, na criação da empresa e na conversa. */
export function Connector({ c, sessionId, need, start = false }: { c: ConnectorInfo; sessionId: string; need?: Pick<ConnectionNeed, 'reason'> & Partial<ConnectionNeed>; start?: boolean }) {
  const [open, setOpen] = useState(start), [secret, setSecret] = useState(''), [sure, setSure] = useState(false), ok = on(c)
  const go = () => { const s = secret.trim(); setSecret(''); void attempt(() => api.connect(sessionId, c.id, c.field && s ? s : null)) }
  return <article className={`connector ${ok ? 'ready' : c.state}`}>
    <button className="connector-head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="two"><b>{c.name}{need?.required && <em>Necessária</em>}</b><small>{c.about}</small></span><span className="state-text" role="status">{ok && <Check />}{c.state === 'connecting' && <span className="spin" />}{label(c)}</span><ChevronDown className="chev" /></button>
    {need && <p className="why-need">{need.reason}{need.agents && need.agents.length > 0 && <small> Quem usa: {need.agents.join(', ')}.</small>}</p>}
    {open && <div className="connector-body">
      {c.note && <p className="quiet">{c.note}</p>}{c.detail && <p className="mono wrap">{c.detail}</p>}{c.error && <p className="err" role="alert">{c.error}</p>}
      {c.route === 'builtin' ? null : ok ? <div className="pair"><button className="btn" onClick={() => void attempt(() => api.useConnection(sessionId, c.id, false))}>Desligar nesta empresa</button>{sure ? <button className="btn danger" onClick={() => { setSure(false); void attempt(() => api.forgetConnection(c.id)) }}>Confirmar: esquecer em todas</button> : <button className="btn" onClick={() => setSure(true)}>Esquecer conta</button>}</div>
        : c.state === 'ready' ? <button className="btn primary" onClick={() => void attempt(() => api.useConnection(sessionId, c.id, true))}><Plug />Usar nesta empresa</button>
        : <><ol className="steps">{c.steps.map(s => <li key={s}>{s}</li>)}</ol>
          {c.link && <a className="btn" href={c.link} target="_blank" rel="noreferrer"><ExternalLink />Abrir a página do {c.name}</a>}
          {c.field && <label className="stack">{c.field.label}<input type="password" autoComplete="off" value={secret} onChange={e => setSecret(e.target.value)} placeholder={c.field.placeholder} onKeyDown={e => { if (e.key === 'Enter' && secret.trim().length > 7) go() }} /></label>}
          {c.state === 'connecting' ? <div className="pair"><p className="waiting"><span className="spin" />{c.route === 'folder' ? 'Escolha a pasta' : c.field ? 'Conferindo' : 'Esperando você concluir no navegador'}</p><button className="btn" onClick={() => void attempt(() => api.connectCancel(c.id))}>Cancelar</button></div>
            : <button className="btn primary" disabled={!!c.field && secret.trim().length < 8} onClick={go}>{c.route === 'folder' ? <FolderOpen /> : <Plug />}{c.route === 'folder' ? 'Escolher pasta' : c.state === 'error' ? 'Tentar de novo' : 'Conectar'}</button>}</>}
    </div>}
  </article>
}

export function Connections() {
  const id = useAtlas(s => s.snap!.session.id), claude = useAtlas(s => s.snap!.session.runtime === 'claude'), list = useConnections(id), [needs, setNeeds] = useState<NeedsReport | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const load = useCallback(async (run: boolean) => { setBusy(run); setError(null); try { setNeeds(await api.needs(id, run)) } catch (e) { setError(message(e)) } setBusy(false) }, [id])
  useEffect(() => { if (claude) void load(false) }, [claude, load])
  if (!claude) return <div className="scroll"><p className="quiet">As conexões servem para empresas que rodam no Claude Code deste computador.</p></div>
  if (!list) return <Loading />
  const wanted = needs?.items ?? [], groups = [...new Set(list.map(c => c.group))]
  return <div className="scroll">
    <p>Conecte os serviços que os agentes podem usar. Você entra na sua conta pelo navegador e as autorizações ficam cifradas neste computador.</p>
    {busy ? <p className="waiting"><span className="spin" />Um agente está vendo o que esta empresa precisa</p> : <button className="btn gap" onClick={() => void load(true)}><RefreshCw />{needs ? 'Analisar de novo' : 'Ver o que esta empresa precisa'}</button>}
    {error && <p className="err" role="alert">{error}</p>}
    {needs && !busy && <><h3>Indicadas para esta empresa</h3>{wanted.length ? wanted.map(n => { const c = list.find(x => x.id === n.id); return c && <Connector key={c.id} c={c} sessionId={id} need={n} /> }) : <p className="quiet">Nenhuma conexão é necessária para o trabalho atual.</p>}{needs.documents.map(d => <p key={d.title} className="notice"><b>{d.title}</b><span>{d.reason} Envie pelo clipe da aba do Claude.</span></p>)}</>}
    {groups.map(g => { const rest = list.filter(c => c.group === g && !wanted.some(n => n.id === c.id)); return rest.length > 0 && <section key={g}><h3>{g}</h3>{rest.map(c => <Connector key={c.id} c={c} sessionId={id} />)}</section> })}
  </div>
}

/** Botão que escolhe arquivos da pessoa e devolve os nomes aceitos. */
export function FilePick({ send, done, children = 'Escolher arquivo' }: { send: (tokens: string[]) => Promise<string[] | void>; done?: string[]; children?: string }) {
  const [names, setNames] = useState<string[]>(done ?? []), [busy, setBusy] = useState(false)
  const pick = async () => { setBusy(true); await attempt(async () => { const f = await api.pickDocuments(); if (f.length) setNames((await send(f.map(x => x.token))) ?? f.map(x => x.name)) }); setBusy(false) }
  return <div className="filepick"><button type="button" className="btn" disabled={busy} onClick={() => void pick()}><FileUp />{names.length ? 'Trocar arquivo' : children}</button>{names.length > 0 && <span><Check />{names.join(', ')}</span>}</div>
}

/** Etapa da criação: o que o agente de conexões concluiu ao ler a entrevista, uma conexão por vez. */
export function NeedsStep({ draftId, p }: { draftId: string; p: CompanyProposal }) {
  const list = useConnections(draftId), n = p.needs
  if (!n || n.status === 'running' || !list) return <div className="ask"><h1>O que falta para a empresa funcionar?</h1><p className="waiting" role="status"><span className="spin" />Um agente está lendo a sua entrevista para ver quais contas e documentos os agentes precisam.</p><p className="quiet">Você pode continuar e resolver isso depois, em Conexões.</p></div>
  if (n.status === 'error') return <div className="ask"><h1>O que falta para a empresa funcionar?</h1><p className="err" role="alert">A análise não terminou. {n.error}</p><button className="btn center" onClick={() => void attempt(() => api.findNeeds(draftId))}>Tentar de novo</button></div>
  const first = n.items.find(i => { const c = list.find(x => x.id === i.id); return c && !on(c) })?.id, done = n.items.filter(i => { const c = list.find(x => x.id === i.id); return c && on(c) }).length
  return <div className="ask"><h1>{n.items.length || n.documents.length ? 'O que falta para a empresa funcionar' : 'A empresa já tem tudo o que precisa'}</h1>
    <p>{n.items.length || n.documents.length ? 'Estas são as contas e os documentos que os agentes vão usar. Você pode pular qualquer um e resolver depois.' : 'Pesquisa na web, navegador e arquivos já vêm prontos. Outras contas podem ser conectadas depois.'}</p>
    {n.documents.map((d, i) => <article className="connector" key={d.title}><div className="connector-body"><b>{d.title}</b><p className="quiet">{d.reason}</p><FilePick send={t => api.interviewFiles(draftId, `doc${i}`, t)} /></div></article>)}
    {n.items.length > 0 && <p className="quiet" role="status">{done} de {n.items.length} conectadas</p>}
    {n.items.map(i => { const c = list.find(x => x.id === i.id); return c && <Connector key={`${c.id}${c.id === first}`} c={c} sessionId={draftId} need={i} start={c.id === first} /> })}</div>
}
