import { ArrowUp, Eraser, FileUp, FolderUp, Paperclip, Square, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatChannel, ChatMessage, Autonomy, CompanyProposal, CompanyState } from '../../shared/types'
import type { PickedDocument } from '../../shared/ipc'
import { api, message } from '../api'
import { attempt, useAtlas, type WorkTab } from '../store'
import { Pending } from './Approvals'
import { CardView, useCards } from './Cards'
import { ConnectClaude } from './Connect'
import { MemoryButton } from './SessionMemory'
import { Prose } from './kit'

export const MODELS: [string, string][] = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5']]
export const Spark = () => <svg className="spark" viewBox="0 0 24 24" aria-hidden><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19" /></svg>
interface Live { id: string; text: string; tool: string | null; partial?: boolean }

export function Conversation({ sessionId, channel, hints, onProposal, company }: { sessionId: string; channel: ChatChannel; hints: string[]; onProposal?: (p: CompanyProposal) => void; company?: CompanyState | null }) {
  const claude = useAtlas(s => s.claude), [items, setItems] = useState<ChatMessage[] | null>(null), [live, setLive] = useState<Live | null>(null), [busy, setBusy] = useState(false), [text, setText] = useState(''), [files, setFiles] = useState<PickedDocument[]>([]), [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), stick = useRef(true), area = useRef<HTMLTextAreaElement>(null)
  const cards = useCards(sessionId), asks = useAtlas(s => s.approvals), pending = channel === 'consult' ? asks.filter(a => a.status === 'pending' && a.request?.inside).sort((a, b) => a.createdAt - b.createdAt) : [], ids = pending.map(a => a.id).join(), [steady, setSteady] = useState('')
  useEffect(() => { const t = setTimeout(() => setSteady(ids), 500); return () => clearTimeout(t) }, [ids])
  // Quem abre a conversa com o trabalho em andamento precisa ver que ele continua, e poder parar.
  useEffect(() => { if (company?.running) { setBusy(true); setLive(l => l ?? { id: 'andamento', text: '', tool: null, partial: true }) } }, [company?.running])
  const reload = useCallback(() => api.chatHistory(sessionId, channel).then(setItems, e => setError(message(e))), [sessionId, channel])
  useEffect(() => { setItems(null); setLive(null); void reload(); return api.on('chat', d => {
    if (d.sessionId !== sessionId || d.channel !== channel) return
    if (d.kind === 'start') { setBusy(true); setLive({ id: d.messageId, text: '', tool: null }) }
    // Quem abre o painel no meio da resposta vê "Pensando" até o fim, em vez de um texto sem começo.
    else if (d.kind === 'text') { setBusy(true); setLive(l => (l ? { ...l, text: l.partial ? '' : l.text + (d.text ?? ''), tool: null } : { id: d.messageId, text: '', tool: null, partial: true })) }
    else if (d.kind === 'tool') { setBusy(true); setLive(l => ({ id: d.messageId, partial: !l, text: '', ...l, tool: d.text ?? 'dados' })) }
    else if (d.kind === 'proposal' && d.proposal) onProposal?.(d.proposal)
    else if (d.kind === 'done' || d.kind === 'error') void reload().then(() => { setLive(null); setBusy(false); area.current?.focus() })
  }) }, [sessionId, channel, reload]) // eslint-disable-line
  useLayoutEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: 'end' }) }, [items, live, cards, ids])
  const [clip, setClip] = useState(false), [reading, setReading] = useState(false)
  const attach = (from: () => Promise<PickedDocument[]>) => { setClip(false); setReading(true); void attempt(async () => { const f = await from(); setFiles(x => [...x, ...f].slice(0, 10)); area.current?.focus() }).finally(() => setReading(false)) }
  const send = async (value = text) => {
    if (busy || (!value.trim() && !files.length)) return
    const sent = files; setBusy(true); setError(null); setText(''); setFiles([]); stick.current = true
    setItems(o => [...(o ?? []), { id: `local-${Date.now()}`, sessionId, channel, role: 'user', text: value.trim() + (sent.length ? `\n\nAnexos: ${sent.map(f => f.name).join(', ')}` : ''), createdAt: Date.now() }])
    try { await api.chatSend(sessionId, channel, value, sent.map(f => f.token)) } catch (e) { setError(message(e)); setText(t => t || value); setFiles(f => (f.length ? f : sent)); setLive(null); setBusy(false); await reload() }
  }
  if (!claude?.configured) return <ConnectClaude />
  return <div className="chat">
    <div className="talk" ref={box} onScroll={() => { const b = box.current!; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60 }} aria-live="polite">
      {items?.length === 0 && !live && <div className="hello"><Spark /><p>{channel === 'design' ? 'Conte o que a empresa faz. Eu pergunto o resto e monto uma proposta para você revisar.' : company?.command ? 'Diga o que a empresa deve fazer. Ela trabalha daqui, e o que precisar de você aparece nesta conversa.' : 'Pergunte sobre agentes, tarefas ou resultados.'}</p>{hints.map(h => <button key={h} onClick={() => void send(h)}>{h}</button>)}</div>}
      {items?.map(m => <div key={m.id} className={`msg ${m.role}`}>{m.role === 'assistant' ? <Prose text={m.text} /> : <p>{m.text}</p>}{m.error && <p className="err">{m.error}</p>}</div>)}
      {live && <div className="msg assistant">{live.text && <Prose text={live.text} />}{(live.tool || !live.text) && <p className="thinking"><Spark />{pending.length || cards.length ? 'Esperando você' : live.tool ?? 'Pensando'}{live.tool && peek(live.tool) && <button className="link" onClick={() => useAtlas.setState({ section: 'work', workTab: peek(live.tool!)!, ...(innerWidth <= 1240 ? { chat: false } : {}) })}>Acompanhar</button>}</p>}</div>}
      {cards.map(c => <CardView key={c.id} c={c} sessionId={sessionId} />)}{pending.map(a => <Pending key={a.id} a={a} armed={steady === ids} />)}
      {error && <p className="err" role="alert">{error}</p>}<div ref={end} />
    </div>
    <form className="composer" onSubmit={e => { e.preventDefault(); void send() }}>
      {files.length > 0 && <div className="chips">{files.map(f => <span key={f.token}>{f.name}{f.detail && <small className="quiet">{f.detail}</small>}<button type="button" onClick={() => setFiles(x => x.filter(y => y !== f))} aria-label={`Remover ${f.name}`}><X /></button></span>)}</div>}
      <textarea ref={area} value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="Escreva uma mensagem" aria-label="Mensagem" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} />
      <div><span className="clip" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setClip(false) }} onKeyDown={e => { if (e.key === 'Escape' && clip) { e.stopPropagation(); setClip(false) } }}>
        <button type="button" className="icon" disabled={reading} onClick={() => setClip(!clip)} aria-expanded={clip} title="Anexar arquivos ou uma pasta" aria-label="Anexar">{reading ? <span className="spin" /> : <Paperclip />}</button>
        {clip && <span className="clip-menu"><button type="button" autoFocus onClick={() => attach(api.pickFolder)}><FolderUp />Pasta inteira<small>Skills ou documentos, de qualquer tamanho</small></button><button type="button" onClick={() => attach(company?.command ? api.pickDocuments : api.pickTextFiles)}><FileUp />Arquivos</button></span>}</span>
        <button type="button" className="icon" disabled={busy || !items?.length} onClick={() => void attempt(async () => { await api.chatClear(sessionId, channel); await reload() })} title={channel === 'consult' ? 'Limpar conversa. As anotações da memória ficam' : 'Limpar conversa'} aria-label="Limpar conversa"><Eraser /></button>
        <select value={claude.model} disabled={busy} onChange={e => void attempt(async () => useAtlas.setState({ claude: await api.claudeModel(e.target.value) }))} aria-label="Modelo">{MODELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {busy ? <button type="button" className="send" onClick={() => void api.chatCancel(sessionId, channel)} title="Parar" aria-label="Parar"><Square /></button> : <button className="send" disabled={!text.trim() && !files.length} title="Enviar (Enter)" aria-label="Enviar"><ArrowUp /></button>}</div>
    </form>
  </div>
}
const peek = (step: string): WorkTab | null => (/navegador/i.test(step) ? 'web' : /escrevendo|editando/i.test(step) ? 'now' : null)
export function ChatDrawer() {
  const snap = useAtlas(s => s.snap)!, claude = useAtlas(s => s.claude), id = snap.session.id, [co, setCo] = useState<CompanyState | null>(null)
  useEffect(() => { let on = true; const load = () => void attempt(() => api.company(id)).then(c => on && c && setCo(c)); load(); const off = api.on('chat', d => { if (d.sessionId === id && (d.kind === 'done' || d.kind === 'error' || d.kind === 'start')) load() }); return () => { on = false; off() } }, [id, claude?.source, claude?.configured])
  return <aside className="drawer glass" aria-label="Chat Claude"><header className="chat-head"><Spark /><h2>Claude</h2><span className="quiet">{claude?.configured ? 'Conectado' : 'Não conectado'}</span><MemoryButton key={id} id={id} name={snap.company.name} /><button className="icon" onClick={() => useAtlas.setState({ chat: false })} aria-label="Fechar chat" title="Fechar (Esc)"><X /></button></header>
    {claude?.configured && co && (co.command ? <div className="autonomy"><label>Permissões<select value={co.autonomy} onChange={e => void attempt(async () => setCo(await api.autonomy(id, e.target.value as Autonomy)))}><option value="full">Tudo automático</option><option value="auto">Autônomo</option><option value="ask">Pedir aprovação</option></select></label><p>{co.autonomy === 'full' ? 'Faz tudo sozinho e pede só a sua avaliação de roteiro, áudio, vídeo e versão final. Compras, anúncios, gerações pagas, exclusões, envio de dados por comando, arquivos fora da pasta, programas e mudanças no computador ainda pedem você.' : co.autonomy === 'auto' ? 'Pesquisa, abre sites e grava documentos sem perguntar. Comandos, envios, formulários e botões de sites ainda pedem você.' : 'Pesquisar, abrir sites e gravar arquivos esperam a sua aprovação.'}</p>{co.rules.length > 0 && <button className="link" title={co.rules.map(r => r.label).join('\n')} onClick={() => void attempt(async () => setCo(await api.forgetRules(id)))}>Esquecer {co.rules.length} {co.rules.length === 1 ? 'permissão guardada' : 'permissões guardadas'}</button>}</div> : <p className="autonomy">{co.reason}</p>)}
    <Conversation key={id} sessionId={id} channel="consult" company={co} hints={co?.command ? ['Comece o trabalho de hoje', 'O que falta para a empresa funcionar?', 'Quero que a empresa trabalhe sozinha todo dia'] : ['Quem está trabalhando agora e em quê?', 'Quais tarefas falharam?', 'Resuma o dia por departamento']} /></aside>
}
