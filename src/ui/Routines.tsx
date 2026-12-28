import { Clock, Play, Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { RoutineInput } from '../../shared/ipc'
import type { Routine } from '../../shared/types'
import { api } from '../api'
import { attempt, toast, useAtlas } from '../store'
import { stamp } from './format'
import { Empty, Loading } from './kit'

const NEW: RoutineInput = { id: null, title: '', time: '09:00', prompt: '', on: true }
export function Routines() {
  const id = useAtlas(s => s.snap!.session.id), claude = useAtlas(s => s.snap!.session.runtime === 'claude'), [list, setList] = useState<Routine[] | null>(null), [form, setForm] = useState<RoutineInput | null>(null)
  useEffect(() => { const load = () => void attempt(() => api.routines(id)).then(x => setList(x ?? [])); load(); return api.on('chat', d => { if (d.sessionId === id && (d.kind === 'start' || d.kind === 'done')) load() }) }, [id])
  if (!claude) return <div className="scroll"><p className="quiet">Rotinas servem para empresas que rodam no Claude Code deste computador.</p></div>
  if (!list) return <Loading />
  const save = (r: RoutineInput) => attempt(async () => { setList(await api.saveRoutine(id, r)); setForm(null) })
  const now = (r: Routine) => attempt(async () => { await api.chatSend(id, 'consult', `Rotina "${r.title}"\n\n${r.prompt}`, []); useAtlas.setState({ chat: true, agentId: null }) })
  if (form) return <form className="scroll form" onSubmit={e => { e.preventDefault(); void save(form) }}>
    <label className="stack">Nome<input value={form.title} maxLength={80} autoFocus required onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Buscar vagas" /></label>
    <label className="stack">Todo dia às<input type="time" required value={form.time} onChange={e => setForm({ ...form, time: e.target.value })} /></label>
    <label className="stack">O que a empresa deve fazer<textarea rows={6} required maxLength={4000} value={form.prompt} onChange={e => setForm({ ...form, prompt: e.target.value })} placeholder="Encontre 10 vagas novas que combinam com o meu currículo e salve a lista com os links em vagas/." /></label>
    <div className="pair"><button type="button" className="btn" onClick={() => setForm(null)}>Voltar</button><button className="btn primary">Salvar rotina</button></div></form>
  return <div className="scroll"><p>Trabalhos que a empresa faz sozinha todo dia, enquanto o ATLAS está aberto. Se ele estiver fechado na hora marcada, a rotina roda quando você abrir.</p>
    {list.length ? list.map(r => <article className="routine" key={r.id}><header><b>{r.title}</b><time>{r.time}</time></header><p>{r.prompt}</p><small className="quiet">{r.lastRun ? `Última vez: ${stamp(r.lastRun)}` : 'Ainda não rodou'}</small>
      <footer><label className="check"><input type="checkbox" checked={r.on} onChange={e => void save({ id: r.id, title: r.title, time: r.time, prompt: r.prompt, on: e.target.checked })} />Ligada</label><button className="btn" onClick={() => void now(r)}><Play />Rodar agora</button><button className="btn" onClick={() => setForm({ id: r.id, title: r.title, time: r.time, prompt: r.prompt, on: r.on })}>Editar</button><button className="icon" aria-label={`Remover ${r.title}`} title="Remover" onClick={() => void attempt(async () => { setList(await api.removeRoutine(id, r.id)); toast('Rotina removida.', 'info') })}><Trash2 /></button></footer></article>)
      : <Empty icon={<Clock />} title="Nenhuma rotina">Crie uma aqui ou peça ao Claude na conversa.</Empty>}
    <button className="btn primary" onClick={() => setForm(NEW)}><Plus />Nova rotina</button></div>
}
