import { ArrowUp, Eraser, Paperclip, Square, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChatChannel, ChatMessage, CompanyProposal } from '../../shared/types'
import { api, message } from '../api'
import { attempt, useAtlas } from '../store'
import { Prose } from './kit'

export const MODELS: [string, string][] = [['claude-opus-5-6', 'Opus 5.6'], ['claude-sonnet-5-6', 'Sonnet 5.6'], ['claude-haiku-5-5', 'Haiku 5.5']]
export const Spark = () => <svg className="spark" viewBox="0 0 24 24" aria-hidden><path d="M12 2v20M2 12h20M5 5l14 14M19 5 5 19" /></svg>
interface Live { id: string; text: string; tool: string | null; partial?: boolean }

export function ConnectClaude({ compact }: { compact?: boolean }) {
  const [key, setKey] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null)
  const go = async (k: string | null) => { setBusy(true); setError(null); try { useAtlas.setState({ claude: await api.claudeConnect(k) }); setKey('') } catch (e) { setError(message(e)) } setBusy(false) }
  return <form className="connect" onSubmit={e => { e.preventDefault(); void go(key.trim()) }}>
    {!compact && <><Spark /><h3>Conecte o Claude</h3><p>Converse sobre o que seus agentes estão fazendo. As respostas usam os dados desta empresa, e o Claude não pode alterar nada.</p></>}
    <label>Chave da API<input type="password" value={key} onChange={e => setKey(e.target.value)} placeholder="sk-ant-…" autoComplete="off" spellCheck={false} aria-invalid={!!error} /></label>
    {error && <p className="err" role="alert">{error}</p>}
    <button className="btn primary" disabled={busy || key.trim().length < 20}>{busy ? 'Verificando…' : 'Conectar'}</button>
    <button type="button" className="link" disabled={busy} onClick={() => void go(null)}>Usar as credenciais da API deste computador</button>
    <small>A chave é cifrada pelo Windows e só é enviada à Anthropic. Crie uma em <a href="https://platform.claude.com/settings/keys" target="_blank" rel="noreferrer">platform.claude.com</a>. O uso é cobrado pela API, separado de um plano do claude.ai. O Opus 5.6 exige retenção de dados por 30 dias.</small>
  </form>
}

export function Conversation({ sessionId, channel, hints, onProposal }: { sessionId: string; channel: ChatChannel; hints: string[]; onProposal?: (p: CompanyProposal) => void }) {
  const claude = useAtlas(s => s.claude), [items, setItems] = useState<ChatMessage[] | null>(null), [live, setLive] = useState<Live | null>(null), [busy, setBusy] = useState(false), [text, setText] = useState(''), [files, setFiles] = useState<{ token: string; name: string }[]>([]), [error, setError] = useState<string | null>(null)
  const end = useRef<HTMLDivElement>(null), box = useRef<HTMLDivElement>(null), stick = useRef(true), area = useRef<HTMLTextAreaElement>(null)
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
  useLayoutEffect(() => { if (stick.current) end.current?.scrollIntoView({ block: 'end' }) }, [items, live])
  const send = async (value = text) => {
    if (busy || (!value.trim() && !files.length)) return
    const sent = files; setBusy(true); setError(null); setText(''); setFiles([]); stick.current = true
    setItems(o => [...(o ?? []), { id: `local-${Date.now()}`, sessionId, channel, role: 'user', text: value.trim() + (sent.length ? `\n\nAnexos: ${sent.map(f => f.name).join(', ')}` : ''), createdAt: Date.now() }])
    try { await api.chatSend(sessionId, channel, value, sent.map(f => f.token)) } catch (e) { setError(message(e)); setText(t => t || value); setFiles(f => (f.length ? f : sent)); setLive(null); setBusy(false); await reload() }
  }
  if (!claude?.configured) return <ConnectClaude />
  return <div className="chat">
    <div className="talk" ref={box} onScroll={() => { const b = box.current!; stick.current = b.scrollHeight - b.scrollTop - b.clientHeight < 60 }} aria-live="polite">
      {items?.length === 0 && !live && <div className="hello"><Spark /><p>{channel === 'design' ? 'Conte o que a empresa faz. Eu pergunto o resto e monto uma proposta para você revisar.' : 'Pergunte sobre agentes, tarefas ou resultados.'}</p>{hints.map(h => <button key={h} onClick={() => void send(h)}>{h}</button>)}</div>}
      {items?.map(m => <div key={m.id} className={`msg ${m.role}`}>{m.role === 'assistant' ? <Prose text={m.text} /> : <p>{m.text}</p>}{m.error && <p className="err">{m.error}</p>}</div>)}
      {live && <div className="msg assistant">{live.text && <Prose text={live.text} />}{(live.tool || !live.text) && <p className="thinking"><Spark />{live.tool ? `Consultando ${live.tool.replaceAll('_', ' ')}` : 'Pensando'}</p>}</div>}
      {error && <p className="err" role="alert">{error}</p>}<div ref={end} />
    </div>
    <form className="composer" onSubmit={e => { e.preventDefault(); void send() }}>
      {files.length > 0 && <div className="chips">{files.map(f => <span key={f.token}>{f.name}<button type="button" onClick={() => setFiles(x => x.filter(y => y !== f))} aria-label={`Remover ${f.name}`}><X /></button></span>)}</div>}
      <textarea ref={area} value={text} onChange={e => setText(e.target.value)} rows={2} placeholder="Escreva uma mensagem" aria-label="Mensagem" onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send() } }} />
      <div><button type="button" className="icon" onClick={() => void attempt(async () => { const f = await api.pickTextFiles(); setFiles(x => [...x, ...f].slice(0, 10)) })} title="Anexar texto" aria-label="Anexar texto"><Paperclip /></button>
        <button type="button" className="icon" disabled={busy || !items?.length} onClick={() => void attempt(async () => { await api.chatClear(sessionId, channel); await reload() })} title="Limpar conversa" aria-label="Limpar conversa"><Eraser /></button>
        <select value={claude.model} disabled={busy} onChange={e => void attempt(async () => useAtlas.setState({ claude: await api.claudeModel(e.target.value) }))} aria-label="Modelo">{MODELS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
        {busy ? <button type="button" className="send" onClick={() => void api.chatCancel(sessionId, channel)} title="Parar" aria-label="Parar"><Square /></button> : <button className="send" disabled={!text.trim() && !files.length} title="Enviar (Enter)" aria-label="Enviar"><ArrowUp /></button>}</div>
    </form>
  </div>
}
export function ChatDrawer() {
  const snap = useAtlas(s => s.snap)!, claude = useAtlas(s => s.claude)
  return <aside className="drawer glass" aria-label="Chat Claude"><header className="chat-head"><Spark /><h2>Claude</h2><span className="quiet">{claude?.configured ? 'Conectado' : 'Não conectado'}</span><button className="icon" onClick={() => useAtlas.setState({ chat: false })} aria-label="Fechar chat" title="Fechar (Esc)"><X /></button></header>
    <Conversation key={snap.session.id} sessionId={snap.session.id} channel="consult" hints={['Quem está trabalhando agora e em quê?', 'Quais tarefas falharam?', 'Resuma o dia por departamento']} /></aside>
}
