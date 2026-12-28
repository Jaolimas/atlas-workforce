import { ArrowLeft, ArrowRight, ExternalLink, FileText, FolderOpen, Globe, House, PenLine, RotateCw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BrowserState, DocumentInfo, DocumentView, WorkItem } from '../../shared/types'
import { api, message } from '../api'
import { attempt, useAtlas, type WorkTab } from '../store'
import { stamp } from './format'
import { Empty, Loading, Prose } from './kit'

const TABS: [WorkTab, string][] = [['now', 'Escrevendo agora'], ['docs', 'Documentos'], ['web', 'Navegador']]
export function Work() {
  const tab = useAtlas(s => s.workTab), id = useAtlas(s => s.snap!.session.id), claude = useAtlas(s => s.snap!.session.runtime === 'claude')
  return <><div className="tabs" role="tablist">{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => useAtlas.setState({ workTab: k })}>{t}</button>)}</div>
    {!claude ? <Empty icon={<FileText />} title="Sem trabalho para mostrar">Documentos e navegador aparecem em empresas que rodam no Claude Code deste computador.</Empty> : tab === 'now' ? <Now id={id} /> : tab === 'docs' ? <Documents id={id} /> : <Web id={id} />}</>
}
const useNames = () => { const agents = useAtlas(s => s.snap!.agents); return useMemo(() => { const m = new Map(agents.map(a => [a.key, a.name])); return (k: string | null) => (k ? m.get(k) ?? 'Outro agente' : null) }, [agents]) }

const STATE: Record<WorkItem['state'], string> = { writing: 'Escrevendo', waiting: 'Pronto para gravar', done: 'Concluído', failed: 'Não gravado' }
function Now({ id }: { id: string }) {
  const [items, setItems] = useState<Map<string, WorkItem> | null>(null), name = useNames()
  useEffect(() => { let on = true; void attempt(() => api.work(id)).then(l => on && setItems(m => new Map([...(l ?? []).map(i => [i.id, i] as const), ...(m ?? [])]))); const off = api.on('work', e => { if (e.sessionId === id) setItems(m => new Map(m).set(e.item.id, e.item)) }); return () => { on = false; off() } }, [id])
  if (!items) return <Loading />
  const list = [...items.values()].filter(i => i.text.trim() || i.path).sort((a, b) => b.at - a.at).slice(0, 30)
  if (!list.length) return <Empty icon={<PenLine />} title="Ninguém está escrevendo">Quando um agente escrever uma mensagem ou um documento, o texto aparece aqui.</Empty>
  return <div className="scroll">{list.map(i => <Writing key={i.id} i={i} who={name(i.agentKey) ?? 'Outro agente'} />)}<p className="footnote">O texto de quem coordena aparece enquanto é digitado. O de um agente da equipe aparece inteiro, quando ele termina de escrever.</p></div>
}
function Writing({ i, who }: { i: WorkItem; who: string }) {
  const box = useRef<HTMLDivElement>(null), live = i.state === 'writing'
  useEffect(() => { if (live && box.current) box.current.scrollTop = box.current.scrollHeight }, [i.text, live])
  return <article className={`writing ${i.state}`}><header>{i.kind === 'file' ? <FileText /> : <PenLine />}<span className="two"><b>{who}</b><small className="mono">{i.path ?? 'Mensagem'}</small></span><span className="state-text">{live && <span className="spin" />}{i.kind === 'message' && i.state === 'done' ? 'Enviada' : STATE[i.state]}</span></header><div className="paper" ref={box} tabIndex={0}>{i.kind === 'message' || i.path?.endsWith('.md') ? <Prose text={i.text} /> : <pre>{i.text}</pre>}{live && <i className="caret" />}</div></article>
}

function Documents({ id }: { id: string }) {
  const [list, setList] = useState<DocumentInfo[] | null>(null), [path, setPath] = useState<string | null>(null), [doc, setDoc] = useState<DocumentView | null>(null), [error, setError] = useState<string | null>(null), name = useNames()
  const load = useCallback(() => attempt(() => api.documents(id)).then(l => setList(l ?? [])), [id])
  useEffect(() => { void load(); const off = api.on('work', e => { if (e.sessionId === id && e.item.kind === 'file' && e.item.state === 'done') void load() }); return off }, [id, load])
  const stampOf = list?.find(d => d.path === path)?.modified
  useEffect(() => { if (!path) { setDoc(null); return } let on = true; setError(null); api.viewDocument(id, path).then(d => on && setDoc(d), e => { if (on) { setDoc(null); setError(message(e)) } }); return () => { on = false } }, [id, path, stampOf])
  if (!list) return <Loading />
  if (!list.length) return <Empty icon={<FileText />} title="Nenhum documento ainda">O que os agentes gravarem na pasta da empresa aparece aqui.</Empty>
  return <div className={`docs ${path ? 'reading' : ''}`}><div className="scroll doclist">{list.map(d => <button key={d.path} className={`row ${path === d.path ? 'on' : ''}`} onClick={() => setPath(d.path)}><FileText /><span className="two"><b>{d.name}</b><small>{name(d.agentKey) ?? (d.path.includes('/') ? d.path.slice(0, d.path.lastIndexOf('/')) : 'Pasta da empresa')}</small></span><time>{stamp(d.modified)}</time></button>)}</div>
    {path && <section className="viewer" aria-label="Documento"><header><button className="icon" onClick={() => setPath(null)} aria-label="Fechar documento" title="Fechar documento"><X /></button><b className="wrap">{path}</b>{doc?.openable && <button className="icon" onClick={() => void attempt(() => api.openDocument(id, path))} title="Abrir no Windows" aria-label="Abrir no Windows"><ExternalLink /></button>}<button className="icon" onClick={() => void attempt(() => api.showDocument(id, path))} title="Mostrar na pasta" aria-label="Mostrar na pasta"><FolderOpen /></button></header>
      {error ? <p className="err pad" role="alert">{error}</p> : !doc ? <Loading /> : doc.kind === 'image' ? <div className="page dark"><img src={doc.text} alt={doc.name} /></div> : doc.kind === 'html' ? <iframe title={doc.name} sandbox="" srcDoc={doc.text} /> : doc.kind === 'markdown' ? <div className="page"><Prose text={doc.text} /></div> : doc.kind === 'text' ? <div className="page"><pre>{doc.text}</pre></div> : <Empty icon={<FileText />} title="Sem visualização aqui">{doc.openable ? 'Este tipo de arquivo abre no programa padrão do Windows.' : 'Use Mostrar na pasta para encontrar o arquivo.'}</Empty>}</section>}</div>
}

function Web({ id }: { id: string }) {
  const [s, setS] = useState<BrowserState | null>(null), [text, setText] = useState(''), [editing, setEditing] = useState(false), hole = useRef<HTMLDivElement>(null), name = useNames(), covered = useAtlas(x => x.settings || x.loading), shown = !!s?.open && !s.error && !covered
  const take = useCallback((v: BrowserState) => { setS(v) }, [])
  useEffect(() => { void attempt(() => api.browser(id)).then(v => v && take(v)); return api.on('browser', e => { if (e.sessionId === id) take(e.state) }) }, [id, take])
  useEffect(() => { if (!editing) setText(s?.url ?? '') }, [s?.url, editing])
  // A página é uma aba de verdade, desenhada pelo Electron sobre este espaço: a posição dela segue a do painel.
  useEffect(() => {
    if (!shown) return
    let last = ''; const sync = () => { const r = hole.current?.getBoundingClientRect(); if (!r) return; const v = { x: Math.max(0, r.x), y: Math.max(0, r.y), width: r.width, height: r.height }, k = JSON.stringify(v); if (k !== last) { last = k; void api.browserFrame(id, v).catch(() => {}) } }
    const first = setTimeout(sync, 340), t = setInterval(sync, 400); return () => { clearTimeout(first); clearInterval(t); void api.browserFrame(id, null).catch(() => {}) }
  }, [shown, id])
  const go = (to: string) => void attempt(() => api.browserGo(id, to)).then(v => v && take(v))
  return <div className="web"><form className="webbar" onSubmit={e => { e.preventDefault(); if (text.trim()) { setEditing(false); go(text) } }}>
    <button type="button" className="icon" disabled={!s?.back} onClick={() => go(':voltar')} aria-label="Voltar" title="Voltar"><ArrowLeft /></button><button type="button" className="icon" disabled={!s?.forward} onClick={() => go(':avancar')} aria-label="Avançar" title="Avançar"><ArrowRight /></button><button type="button" className="icon" disabled={!s?.open} onClick={() => go(':recarregar')} aria-label={s?.loading ? 'Parar' : 'Recarregar'} title={s?.loading ? 'Parar' : 'Recarregar'}>{s?.loading ? <X /> : <RotateCw />}</button><button type="button" className="icon" onClick={() => go(':inicio')} aria-label="Google" title="Google"><House /></button>
    <input value={text} onFocus={e => { setEditing(true); e.target.select() }} onBlur={() => setEditing(false)} onChange={e => setText(e.target.value)} placeholder="Pesquise no Google ou digite um endereço" aria-label="Endereço ou pesquisa" spellCheck={false} /></form>
    {s?.agent && <p className="driver" role="status"><span className="spin" />{name(s.agent)} está usando o navegador</p>}
    <div className="hole" ref={hole}>{s?.error ? <Empty icon={<Globe />} title={s.error} /> : !s?.open && <Empty icon={<Globe />} title="Navegador da empresa">Aqui você vê os sites que os agentes abrem e pode navegar também. Se um site pedir senha, entre você: os agentes não preenchem senhas.<button className="btn" onClick={() => go(':inicio')}>Abrir o Google</button></Empty>}</div></div>
}
