import { Check, ChevronDown, ExternalLink, FileUp, FolderOpen, FolderUp, Link2, Plug, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { CompanyProposal, ConnectionNeed, ConnectorInfo, NeedsReport, Spending } from '../../shared/types'
import type { PickedDocument } from '../../shared/ipc'
import { splitLinks } from '../../shared/links'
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

/** Teto das gerações que passam sem perguntar, definido só pela pessoa. */
function SpendLimit({ sessionId }: { sessionId: string }) {
  const [s, setS] = useState<Spending | null>(null), [each, setEach] = useState(''), [day, setDay] = useState('')
  const show = (x: Spending | undefined) => { if (x) { setS(x); setEach(String(x.each)); setDay(String(x.day)) } }
  useEffect(() => { void attempt(() => api.spending(sessionId, null)).then(x => show(x ?? undefined)) }, [sessionId])
  if (!s) return null
  const a = Number(each.replace(',', '.')), b = Number(day.replace(',', '.')), ok = each.trim() !== '' && day.trim() !== '' && a >= 0 && b >= a && a <= 1000 && b <= 10_000
  return <div className="spend"><b>Limite sem perguntar</b><p className="quiet">Vale depois que você liberar as gerações nesta empresa. Acima dele, o ATLAS pergunta. Autorizado hoje: US$ {s.today.toFixed(2)}.</p>
    <div className="pair"><label className="stack">US$ por geração<input inputMode="decimal" value={each} onChange={e => setEach(e.target.value)} /></label><label className="stack">US$ por dia<input inputMode="decimal" value={day} onChange={e => setDay(e.target.value)} /></label></div>
    <button className="btn" disabled={!ok || (a === s.each && b === s.day)} onClick={() => void attempt(() => api.spending(sessionId, { each: a, day: b })).then(x => show(x ?? undefined))}>Salvar limite</button></div>
}

/** Um serviço com o passo a passo para conectar. Usado no painel, na criação da empresa e na conversa. */
export function Connector({ c, sessionId, need, start = false }: { c: ConnectorInfo; sessionId: string; need?: Pick<ConnectionNeed, 'reason'> & Partial<ConnectionNeed>; start?: boolean }) {
  const [open, setOpen] = useState(start), [secret, setSecret] = useState(''), [sure, setSure] = useState(false), ok = on(c)
  const go = () => { const s = secret.trim(); setSecret(''); void attempt(() => api.connect(sessionId, c.id, c.field && s ? s : null)) }
  return <article className={`connector ${ok ? 'ready' : c.state}`}>
    <button className="connector-head" aria-expanded={open} onClick={() => setOpen(!open)}><span className="two"><b>{c.name}{need?.required && <em>Necessária</em>}</b><small>{c.about}</small></span><span className="state-text" role="status">{ok && <Check />}{c.state === 'connecting' && <span className="spin" />}{label(c)}</span><ChevronDown className="chev" /></button>
    {need && <p className="why-need">{need.reason}{need.agents && need.agents.length > 0 && <small> Quem usa: {need.agents.join(', ')}.</small>}</p>}
    {open && <div className="connector-body">
      {c.note && <p className="quiet">{c.note}</p>}{c.detail && <p className="mono wrap">{c.detail}</p>}{ok && c.use.length > 0 && <><b>Como usar</b><ol className="steps">{c.use.map(s => <li key={s}>{s}</li>)}</ol></>}{c.error && <p className="err" role="alert">{c.error}</p>}{ok && c.id === 'openhiggsfield' && <SpendLimit sessionId={sessionId} />}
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
    {needs && !busy && <><h3>Indicadas para esta empresa</h3>{wanted.length ? wanted.map(n => { const c = list.find(x => x.id === n.id); return c && <Connector key={c.id} c={c} sessionId={id} need={n} /> }) : <p className="quiet">Nenhuma conexão é necessária para o trabalho atual.</p>}{needs.documents.map(d => <p key={d.title} className="notice"><b>{d.title}</b><span>{d.reason} Envie pela aba do Claude: o clipe aceita arquivos e pastas inteiras.</span></p>)}</>}
    {groups.map(g => { const rest = list.filter(c => c.group === g && !wanted.some(n => n.id === c.id)); return rest.length > 0 && <section key={g}><h3>{g}</h3>{rest.map(c => <Connector key={c.id} c={c} sessionId={id} />)}</section> })}
  </div>
}

const Sent = ({ names }: { names: string[] }) => <ul className="sent" role="status">{names.map(n => <li key={n}><Check />{n}</li>)}</ul>
/** Escolhe vários arquivos ou uma pasta inteira. `send` recebe os códigos e devolve o que a pergunta tem agora; sem códigos, limpa. */
export function FilePick({ send, done, folder = false, clearable = true }: { send: (tokens: string[]) => Promise<string[] | void>; done?: string[]; folder?: boolean; clearable?: boolean }) {
  const [names, setNames] = useState<string[]>(done ?? []), [busy, setBusy] = useState(false)
  const run = async (f: () => Promise<void>) => { setBusy(true); await attempt(f); setBusy(false) }
  const pick = (from: () => Promise<PickedDocument[]>) => void run(async () => { const f = await from(); if (f.length) setNames((await send(f.map(x => x.token))) ?? f.map(x => (x.detail ? `${x.name} (${x.detail})` : x.name))) })
  const one = <button key="a" type="button" className="btn" disabled={busy} onClick={() => pick(api.pickDocuments)}><FileUp />Escolher arquivos</button>, all = <button key="p" type="button" className="btn" disabled={busy} onClick={() => pick(api.pickFolder)}><FolderUp />Escolher pasta</button>
  return <div className="filepick">{folder ? [all, one] : [one, all]}{busy && <span className="spin" role="status" aria-label="Lendo" />}{names.length > 0 && clearable && <button type="button" className="link" disabled={busy} onClick={() => void run(async () => { await send([]); setNames([]) })}>Limpar</button>}
    {names.length > 0 && <Sent names={names} />}</div>
}
/** Campo próprio para links. Aceita vários, separados por espaço ou por linha. */
export function LinkField({ value, onChange, label, bad, onEnter }: { value: string; onChange: (v: string) => void; label: string; bad?: string | null; onEnter?: () => void }) {
  return <label className="stack linkfield"><span><Link2 />{label}</span><textarea rows={1} inputMode="url" spellCheck={false} maxLength={6000} value={value} aria-invalid={!!bad} placeholder="https://" onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && onEnter) { e.preventDefault(); onEnter() } }} />{bad && <span className="err" role="alert">Isto não parece um link: {bad}</span>}</label>
}
export function LinkSend({ send, label = 'Ou cole um link' }: { send: (links: string[]) => Promise<unknown>; label?: string }) {
  const [text, setText] = useState(''), [bad, setBad] = useState<string | null>(null), [busy, setBusy] = useState(false)
  const go = () => { const r = splitLinks(text); setBad(r.bad); if (r.bad || !r.links.length || busy) return; setBusy(true); void attempt(async () => { await send(r.links); setText('') }).finally(() => setBusy(false)) }
  return <div className="linksend"><LinkField label={label} value={text} bad={bad} onChange={v => { setText(v); setBad(null) }} onEnter={go} /><button type="button" className="btn" disabled={busy || !text.trim()} onClick={go}>Enviar link</button></div>
}
function NeedDocument({ draftId, i, d }: { draftId: string; i: number; d: { title: string; reason: string } }) {
  const [names, setNames] = useState<string[]>([]), send = async (t: string[], l: string[]) => { const n = await api.interviewFiles(draftId, `doc${i}`, t, l); setNames(n); return n }, link = /\b(links?|url)\b/i.test(d.title)
  return <article className="connector"><div className="connector-body"><b>{d.title}</b><p className="quiet">{d.reason}</p>{link ? names.length > 0 && <Sent names={names} /> : <FilePick key={names.join('|')} done={names} folder={/pasta|skill/i.test(d.title)} send={t => send(t, [])} />}<LinkSend label={link ? 'Cole o link aqui. Pode ser mais de um.' : undefined} send={l => send([], l)} /></div></article>
}

/** Etapa da criação: o que o agente de conexões concluiu ao ler a entrevista, uma conexão por vez. */
export function NeedsStep({ draftId, p }: { draftId: string; p: CompanyProposal }) {
  const list = useConnections(draftId), n = p.needs
  if (!n || n.status === 'running' || !list) return <div className="ask"><h1>O que falta para a empresa funcionar?</h1><p className="waiting" role="status"><span className="spin" />Um agente está lendo a sua entrevista para ver quais contas e documentos os agentes precisam.</p><p className="quiet">Você pode continuar e resolver isso depois, em Conexões.</p></div>
  if (n.status === 'error') return <div className="ask"><h1>O que falta para a empresa funcionar?</h1><p className="err" role="alert">A análise não terminou. {n.error}</p><button className="btn center" onClick={() => void attempt(() => api.findNeeds(draftId))}>Tentar de novo</button></div>
  const first = n.items.find(i => { const c = list.find(x => x.id === i.id); return c && !on(c) })?.id, done = n.items.filter(i => { const c = list.find(x => x.id === i.id); return c && on(c) }).length
  return <div className="ask"><h1>{n.items.length || n.documents.length ? 'O que falta para a empresa funcionar' : 'A empresa já tem tudo o que precisa'}</h1>
    <p>{n.items.length || n.documents.length ? 'Estas são as contas e os documentos que os agentes vão usar. Você pode pular qualquer um e resolver depois.' : 'Pesquisa na web, navegador e arquivos já vêm prontos. Outras contas podem ser conectadas depois.'}</p>
    {n.documents.map((d, i) => <NeedDocument key={d.title} draftId={draftId} i={i} d={d} />)}
    {n.items.length > 0 && <p className="quiet" role="status">{done} de {n.items.length} conectadas</p>}
    {n.items.map(i => { const c = list.find(x => x.id === i.id); return c && <Connector key={`${c.id}${c.id === first}`} c={c} sessionId={draftId} need={i} start={c.id === first} /> })}</div>
}
