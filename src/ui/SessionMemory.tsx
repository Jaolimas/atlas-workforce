import { Brain } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SessionMemory as Data } from '../../shared/types'
import { api, message } from '../api'
import { attempt } from '../store'
import { stamp } from './format'
import { Dialog, Loading, Prose } from './kit'

/** O memory.md de uma sessão. Só leitura: quem anota é o Claude, e a pessoa pede pela conversa. */
export function MemoryButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false)
  return <><button className="icon" onClick={() => setOpen(true)} title="Memória desta sessão" aria-label={`Memória de ${name}`}><Brain /></button>{open && <MemoryDialog id={id} name={name} onClose={() => setOpen(false)} />}</>
}
function MemoryDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [m, setM] = useState<Data | null>(null), [error, setError] = useState<string | null>(null)
  useEffect(() => { let on = true; const load = () => void api.sessionMemory(id).then(x => on && setM(x), e => on && setError(message(e))); load(); const off = api.on('chat', d => { if (d.sessionId === id && (d.kind === 'done' || d.kind === 'error')) load() }); return () => { on = false; off() } }, [id])
  return <Dialog title={`Memória de ${name}`} onClose={onClose}>
    <p className="quiet">O Claude lembra disto só nesta sessão. Para mudar, peça na conversa: “lembre que…” ou “esqueça que…”.</p>
    {error ? <p className="err" role="alert">{error}</p> : !m ? <Loading label="Lendo memory.md" /> : <>
      <div className="memory-notes">{m.notes ? <Prose text={m.notes} /> : <p className="quiet">Nada anotado ainda. O Claude anota decisões e preferências enquanto vocês conversam.</p>}</div>
      <p className="quiet">{m.messages ? `O arquivo também guarda ${m.messages === 1 ? 'a última mensagem' : `as últimas ${m.messages} mensagens`} da conversa.` : 'A conversa desta sessão também fica no arquivo.'}{m.updatedAt && ` Atualizado em ${stamp(m.updatedAt)}.`}</p>
      <footer><button className="btn" onClick={() => void attempt(() => api.openSessionMemory(id))}>Abrir memory.md</button></footer></>}
  </Dialog>
}
