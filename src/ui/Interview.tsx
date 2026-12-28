import { ArrowLeft, ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { CompanyProposal, Interview as Data, InterviewQuestion, InterviewStep } from '../../shared/types'
import { asLink, splitLinks } from '../../shared/links'
import { api, message } from '../api'
import { useAtlas } from '../store'
import { ConnectClaude } from './Connect'
import { FilePick, LinkField } from './Connections'
import { Loading } from './kit'

interface Draft { picked: string[]; text: string; /** Texto do campo de links. */ links: string; /** Arquivos e pastas já enviados. */ files: string[] }
const SENT = 'Enviado: '
const join = (d: Draft) => [...d.picked, d.text.trim(), ...splitLinks(d.links).links, d.files.length ? SENT + d.files.join(' | ') : ''].filter(Boolean).join('\n')
const split = (q: InterviewQuestion, s: string | undefined): Draft => {
  const parts = (s ?? '').split('\n'), sends = q.document || q.link, sent = sends ? parts.find(p => p.startsWith(SENT)) : undefined, links = sends ? parts.filter(p => asLink(p) === p) : []
  return { picked: q.options.filter(o => parts.includes(o)), links: links.join('\n'), files: sent?.slice(SENT.length).split(' | ') ?? [], text: parts.filter(p => !q.options.includes(p) && p !== sent && !links.includes(p)).join('\n') }
}

/** Entrevista da skill criacao-empresa-agentes: poucas perguntas por vez, com respostas prontas e espaço para escrever. */
export function Interview({ draftId, onDone, onExit }: { draftId: string; onDone: (p: CompanyProposal) => void; onExit: () => void }) {
  const ok = useAtlas(s => s.claude?.configured), [data, setData] = useState<Data | null>(null), [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null)
  useEffect(() => { api.interview(draftId).then(setData, e => setError(message(e))); return () => void api.interviewCancel(draftId) }, [draftId])
  if (!ok) return <div className="design glass"><ConnectClaude /></div>
  if (!data) return error ? <p className="err" role="alert">{error}</p> : <Loading label="Abrindo a entrevista" />
  const n = data.steps.length, step = data.steps[n - 1]
  const send = async (answers: Record<string, string>, finish: boolean) => {
    setBusy(finish ? 'O Claude está montando sua empresa' : 'O Claude está lendo suas respostas'); setError(null)
    try { const r = await api.interviewAnswer(draftId, answers, finish); setData(r.interview); if (r.proposal) onDone(r.proposal) } catch (e) { setError(message(e)); await api.interview(draftId).then(setData, () => {}) }
    setBusy(null)
  }
  const back = async () => { if (n === 1) return onExit(); setError(null); try { setData(await api.interviewBack(draftId)) } catch (e) { setError(message(e)) } }
  if (busy) return <div className="ask"><Loading label={busy} /><button className="btn center" onClick={() => void api.interviewCancel(draftId)}>Interromper</button></div>
  return <Step key={`${n}:${step.title}`} draftId={draftId} step={step} n={n} max={data.maxSteps} error={error} send={send} back={() => void back()} />
}

function Step({ draftId, step, n, max, error, send, back }: { draftId: string; step: InterviewStep; n: number; max: number; error: string | null; send: (a: Record<string, string>, finish: boolean) => Promise<void>; back: () => void }) {
  const [a, setA] = useState<Record<string, Draft>>(() => Object.fromEntries(step.questions.map(q => [q.id, split(q, step.answers?.[q.id])])))
  const put = (id: string, d: Partial<Draft>) => setA(x => ({ ...x, [id]: { ...x[id], ...d } }))
  const toggle = (q: InterviewQuestion, o: string) => { const p = a[q.id].picked, on = p.includes(o); put(q.id, { picked: on ? p.filter(x => x !== o) : q.multi ? [...p, o] : [o] }) }
  const [bad, setBad] = useState<Record<string, string | null>>({})
  const go = (finish: boolean) => { const wrong = Object.fromEntries(step.questions.map(q => [q.id, splitLinks(a[q.id].links).bad])); setBad(wrong); if (!Object.values(wrong).some(Boolean)) void send(values(), finish) }
  const values = () => Object.fromEntries(step.questions.map(q => [q.id, join(a[q.id])]))
  const missing = n === 1 && (!join(a.q1) || !join(a.q4)), empty = step.questions.every(q => !join(a[q.id]))
  return <form className="ask interview" onSubmit={e => { e.preventDefault(); if (!missing) go(false) }}>
    <p className="quiet">{n === 1 ? 'Primeira etapa. As próximas dependem das áreas que você escolher.' : `Etapa ${n}, de no máximo ${max}`}</p><h1>{step.title}</h1>
    {step.summary && <div className="notice"><b>Até aqui</b><p>{step.summary}</p></div>}
    {step.questions.map((q, i) => <fieldset key={q.id}><legend>{q.text}</legend>{q.hint && <p className="quiet" id={`${q.id}-h`}>{q.hint}</p>}
      {q.document && <FilePick folder={/pasta|skill/i.test(q.text)} done={a[q.id].files} send={async t => { const files = await api.interviewFiles(draftId, q.id, t, []); put(q.id, { files }); return files }} />}
      {(q.document || q.link) && <LinkField label={q.link ? 'Cole o link aqui. Pode ser mais de um.' : 'Ou cole um link'} value={a[q.id].links} bad={bad[q.id]} onChange={links => { put(q.id, { links }); setBad(b => ({ ...b, [q.id]: null })) }} />}
      {q.options.length > 0 && <div className="picks">{q.options.map(o => { const on = a[q.id].picked.includes(o); return <button type="button" key={o} className={on ? 'on' : ''} aria-pressed={on} onClick={() => toggle(q, o)}>{o}</button> })}</div>}
      <textarea rows={q.options.length ? 1 : 2} maxLength={3000} autoFocus={i === 0 && !q.options.length} value={a[q.id].text} onChange={e => put(q.id, { text: e.target.value })} placeholder={q.document || q.link ? 'Se não tiver agora, ou quiser explicar algo, escreva aqui' : q.options.length ? 'Outra resposta ou detalhes' : 'Sua resposta'} aria-label={q.text} aria-describedby={q.hint ? `${q.id}-h` : undefined} /></fieldset>)}
    {error && <p className="err" role="alert">{error}</p>}
    <footer><button type="button" className="btn" onClick={back}><ArrowLeft />Voltar</button><span className="grow" />
      {n > 1 && <button type="button" className="btn" onClick={() => go(true)}>Montar a empresa agora</button>}
      <button className="btn primary" disabled={missing}>{empty && n > 1 ? 'Pular' : 'Continuar'}<ArrowRight /></button></footer>
    {missing && <p className="quiet right">Conte o que a empresa faz e escolha pelo menos uma área.</p>}
  </form>
}
