import { ArrowLeft, ArrowRight, FileText, Globe, House, PenLine, RotateCw, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { BrowserState, WorkItem } from '../../shared/types'
import { api } from '../api'
import { attempt, useAtlas, type WorkTab } from '../store'
import { Empty, Loading, Prose } from './kit'

const TABS: [WorkTab, string][] = [['now', 'Escrevendo agora'], ['web', 'Navegador']]
export function Work() {
  const tab = useAtlas(s => s.workTab), id = useAtlas(s => s.snap!.session.id), claude = useAtlas(s => s.snap!.session.runtime === 'claude')
  return <><div className="tabs" role="tablist">{TABS.map(([k, t]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => useAtlas.setState({ workTab: k })}>{t}</button>)}</div>
    {!claude ? <Empty icon={<FileText />} title="Sem trabalho para mostrar">O texto e o navegador aparecem em empresas que rodam no Claude Code deste computador.</Empty> : tab === 'now' ? <Now id={id} /> : <Web id={id} />}</>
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
  return <article className={`writing ${i.state}`}><header>{i.kind === 'file' ? <FileText /> : <PenLine />}<span className="two"><b>{who}</b><small className="mono">{i.path ?? 'Mensagem'}</small></span><span className="state-text">{live && <span className="spin" />}{i.kind === 'message' && i.state === 'done' ? 'Enviada' : STATE[i.state]}</span></header>{(i.text || live) && <div className="paper" ref={box} tabIndex={0}>{i.kind === 'message' || i.path?.endsWith('.md') ? <Prose text={i.text} /> : <pre>{i.text}</pre>}{live && <i className="caret" />}</div>}</article>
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
