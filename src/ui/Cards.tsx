import { useEffect, useRef, useState } from 'react'
import { Check, PenLine } from 'lucide-react'
import type { Card, CardReply, QuestionItem, ReviewStage } from '../../shared/types'
import { api } from '../api'
import { attempt, useAtlas } from '../store'
import { FileHead, Preview } from './Files'
import { Connector, FilePick, LinkSend, useConnections } from './Connections'

export function useCards(sessionId: string) {
  const [cards, setCards] = useState<Card[]>([])
  useEffect(() => { let on = true; void attempt(() => api.cards(sessionId)).then(c => on && c && setCards(c)); const off = api.on('cards', e => { if (e.sessionId === sessionId) setCards(e.cards) }); return () => { on = false; off() } }, [sessionId])
  return cards
}
/** Pedidos que o agente faz no meio do trabalho. Ele espera a resposta. */
export function CardView({ c, sessionId }: { c: Card; sessionId: string }) {
  const who = useAtlas(s => s.snap?.agents.find(a => a.key === c.agentKey)?.name), answer = (r: CardReply | null, t: string[] = []) => api.answerCard(sessionId, c.id, r, t), skip = <button className="link" onClick={() => void attempt(() => answer(null))}>Agora não</button>
  return <section className="card" aria-label="Pedido do agente">{who && <small className="quiet">{who} precisa de você</small>}
    {c.kind === 'question' ? <Questions list={c.questions} send={a => attempt(() => answer({ answers: a }))} skip={skip} />
      : c.kind === 'document' ? <><b>{c.title}</b><p>{c.reason}</p>{c.want === 'link' && <LinkSend label="Cole o link" send={l => answer({ links: l })} />}<FilePick folder={c.want === 'folder'} clearable={false} send={async t => { await answer({}, t) }} />{c.want !== 'link' && <LinkSend send={l => answer({ links: l })} />}{skip}</>
      : c.kind === 'review' ? <Review c={c} sessionId={sessionId} send={answer} skip={skip} />
      : <Connect id={c.connector} sessionId={sessionId} reason={c.reason} done={() => void attempt(() => answer({}))} skip={skip} />}</section>
}
const show = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'nearest' })
const STAGE: Record<ReviewStage, string> = { roteiro: 'Avalie o roteiro', imagem: 'Avalie a imagem', audio: 'Avalie o áudio', video: 'Avalie o vídeo', final: 'Avalie a versão final', outro: 'Avalie o resultado' }
function Review({ c, sessionId, send, skip }: { c: Extract<Card, { kind: 'review' }>; sessionId: string; send: (r: CardReply) => Promise<void>; skip: React.ReactNode }) {
  const [fix, setFix] = useState(false), [text, setText] = useState(''), [busy, setBusy] = useState(false), go = (r: CardReply) => { setBusy(true); void attempt(() => send(r)).finally(() => setBusy(false)) }
  return <div className="review"><small className="review-stage">{STAGE[c.stage]}</small><b>{c.title}</b>{c.summary && <p>{c.summary}</p>}
    {c.files.map(f => <div key={f} className="viewer"><FileHead id={sessionId} path={f} /><Preview id={sessionId} path={f} /></div>)}
    {fix ? <form ref={show} onSubmit={e => { e.preventDefault(); go({ verdict: 'changes', comment: text }) }}><label>O que precisa mudar<textarea rows={3} maxLength={4000} autoFocus value={text} onChange={e => setText(e.target.value)} /></label><div className="pair"><button className="btn primary" disabled={busy || !text.trim()}>Enviar ajustes</button><button type="button" className="btn" onClick={() => setFix(false)}>Voltar</button></div></form>
      : <div className="pair"><button className="btn primary" disabled={busy} onClick={() => go({ verdict: 'approved' })}><Check />Aprovar</button><button className="btn" disabled={busy} onClick={() => setFix(true)}><PenLine />Pedir ajustes</button>{skip}</div>}</div>
}
function Connect({ id, sessionId, reason, done, skip }: { id: string; sessionId: string; reason: string; done: () => void; skip: React.ReactNode }) {
  const c = useConnections(sessionId)?.find(x => x.id === id), ready = !!c && c.used && c.state === 'ready', sent = useRef(false)
  useEffect(() => { if (ready && !sent.current) { sent.current = true; done() } }, [ready, done])
  return <>{c && <Connector c={c} sessionId={sessionId} need={{ reason }} start />}{!ready && skip}</>
}
function Questions({ list, send, skip }: { list: QuestionItem[]; send: (a: Record<string, string>) => Promise<unknown>; skip: React.ReactNode }) {
  const [a, setA] = useState<Record<string, { picked: string[]; text: string }>>({}), [busy, setBusy] = useState(false), of = (q: QuestionItem) => a[q.question] ?? { picked: [], text: '' }, value = (q: QuestionItem) => [...of(q).picked, of(q).text.trim()].filter(Boolean).join(', ')
  const put = (q: QuestionItem, p: Partial<{ picked: string[]; text: string }>) => setA(x => ({ ...x, [q.question]: { ...of(q), ...p } }))
  return <form onSubmit={e => { e.preventDefault(); setBusy(true); void send(Object.fromEntries(list.map(q => [q.question, value(q)]))).finally(() => setBusy(false)) }}>{list.map(q => <fieldset key={q.question}><legend>{q.question}</legend>
    <div className="picks">{q.options.map(o => { const on = of(q).picked.includes(o.label); return <button type="button" key={o.label} title={o.description} className={on ? 'on' : ''} aria-pressed={on} onClick={() => put(q, { picked: on ? of(q).picked.filter(x => x !== o.label) : q.multi ? [...of(q).picked, o.label] : [o.label] })}>{o.label}</button> })}</div>
    <input value={of(q).text} maxLength={1500} onChange={e => put(q, { text: e.target.value })} placeholder="Outra resposta" aria-label={`Outra resposta: ${q.question}`} /></fieldset>)}
    <div className="pair"><button className="btn primary" disabled={busy || list.some(q => !value(q))}>Responder</button>{skip}</div></form>
}
