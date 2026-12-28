import { ExternalLink, File, FileText, Film, FolderOpen, Image, Music, Search, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DocumentInfo, DocumentView } from '../../shared/types'
import { api, message } from '../api'
import { attempt, useAtlas } from '../store'
import { plural, stamp } from './format'
import { Empty, Loading, Prose, VirtualList } from './kit'

type Kind = 'doc' | 'image' | 'audio' | 'video' | 'other'
const KINDS: [Kind, string, React.ReactNode][] = [['doc', 'Documentos', <FileText />], ['image', 'Imagens', <Image />], ['audio', 'Áudios', <Music />], ['video', 'Vídeos', <Film />], ['other', 'Outros', <File />]]
const EXT: [Kind, RegExp][] = [['doc', /\.(md|markdown|txt|docx?|pdf|xlsx?|pptx?|csv|tsv|html?|json|ya?ml|odt|ods|srt|vtt|rtf)$/i], ['image', /\.(png|jpe?g|webp|gif|avif|bmp|svg|psd|ai)$/i], ['audio', /\.(mp3|wav|m4a|aac|og[ag]|opus|flac)$/i], ['video', /\.(mp4|m4v|mov|webm|mkv|avi)$/i]]
const kindOf = (name: string): Kind => EXT.find(([, r]) => r.test(name))?.[0] ?? 'other', ICON = new Map(KINDS.map(([k, , i]) => [k, i]))
const bytes = (n: number) => (n < 1000 ? `${n} B` : n < 1e6 ? `${Math.round(n / 1000)} KB` : n < 1e9 ? `${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB` : `${(n / 1e9).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} GB`)
const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

export function Files() {
  const current = useAtlas(s => s.snap!.session.id), sessions = useAtlas(s => s.sessions).filter(s => s.status === 'active' && s.runtime === 'claude'), [picked, setPicked] = useState<string | null>(null), id = picked && sessions.some(s => s.id === picked) ? picked : current
  const [list, setList] = useState<DocumentInfo[] | null>(null), [all, setAll] = useState(false), [kind, setKind] = useState<Kind | null>(null), [find, setFind] = useState(''), [path, setPath] = useState<string | null>(null)
  const able = sessions.some(s => s.id === id), load = useCallback(() => attempt(() => api.documents(id)).then(l => setList(l ?? [])), [id])
  useEffect(() => { if (!able) return; let t: ReturnType<typeof setTimeout> | undefined; setList(null); setPath(null); void load(); const off = api.on('work', e => { if (e.sessionId === id && e.item.kind === 'file' && e.item.state === 'done') { clearTimeout(t); t = setTimeout(() => void load(), 400) } }); return () => { clearTimeout(t); off() } }, [id, able, load])
  const base = useMemo(() => (list ?? []).filter(d => all || d.agentKey), [list, all]), count = useMemo(() => { const n = new Map<Kind, number>(); for (const d of base) n.set(kindOf(d.name), (n.get(kindOf(d.name)) ?? 0) + 1); return n }, [base])
  const shown = useMemo(() => { const q = plain(find.trim()); return base.filter(d => (!kind || kindOf(d.name) === kind) && (!q || plain(`${d.path} ${d.agent ?? ''}`).includes(q))) }, [base, kind, find])
  if (!able) return <Empty icon={<File />} title="Sem arquivos para mostrar">Os arquivos aparecem em empresas que rodam no Claude Code deste computador.</Empty>
  return <><div className="filebar">{sessions.length > 1 && <label>Sessão<select value={id} onChange={e => setPicked(e.target.value)}>{sessions.map(s => <option key={s.id} value={s.id}>{s.name ?? 'Empresa'}</option>)}</select></label>}
    <label>Mostrar<select value={all ? 'all' : 'made'} onChange={e => { setAll(e.target.value === 'all'); setKind(null) }}><option value="made">Gerados pelos agentes</option><option value="all">Toda a pasta da empresa</option></select></label>
    <label className="find"><Search /><input value={find} onChange={e => setFind(e.target.value)} placeholder="Procurar arquivo ou agente" aria-label="Procurar arquivo ou agente" /></label></div>
    {base.length > 0 && <div className="kinds" role="group" aria-label="Tipo de arquivo"><button aria-pressed={!kind} onClick={() => setKind(null)}>Todos {base.length}</button>{KINDS.filter(([k]) => count.get(k)).map(([k, t]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(kind === k ? null : k)}>{t} {count.get(k)}</button>)}</div>}
    {!list ? <Loading /> : !shown.length ? base.length ? <Empty icon={<Search />} title="Nenhum arquivo encontrado">Mude a busca ou o tipo.</Empty> : <Empty icon={<File />} title={all ? 'A pasta está vazia' : 'Nenhum arquivo gerado ainda'}>{all ? 'O que for salvo na pasta da empresa aparece aqui.' : 'Textos, imagens, áudios e vídeos que os agentes criarem aparecem aqui.'}{!all && list.length > 0 && <button className="btn" onClick={() => setAll(true)}>Ver {plural(list.length, 'arquivo', 'arquivos')} da pasta</button>}</Empty>
      : <div className={`docs ${path ? 'reading' : ''}`}><VirtualList className="doclist" items={shown} row={54} keyOf={d => d.path} render={d => <button className={`row ${path === d.path ? 'on' : ''}`} title={d.path} onClick={() => setPath(d.path)}>{ICON.get(kindOf(d.name))}<span className="two"><b>{d.name}</b><small>{[d.agent, d.path.includes('/') ? d.path.slice(0, d.path.lastIndexOf('/')) : null, bytes(d.size)].filter(Boolean).join(' · ')}</small></span><time>{stamp(d.modified)}</time></button>} />
        {path && <section className="viewer" aria-label="Arquivo"><FileHead id={id} path={path} close={() => setPath(null)} /><Preview id={id} path={path} version={list.find(d => d.path === path)?.modified} /></section>}</div>}</>
}
export function FileHead({ id, path, close }: { id: string; path: string; close?: () => void }) {
  return <header>{close && <button className="icon" onClick={close} aria-label="Fechar arquivo" title="Fechar arquivo"><X /></button>}<b className="wrap">{path}</b><button className="icon" onClick={() => void attempt(() => api.openDocument(id, path))} title="Abrir no Windows" aria-label="Abrir no Windows"><ExternalLink /></button><button className="icon" onClick={() => void attempt(() => api.showDocument(id, path))} title="Mostrar na pasta" aria-label="Mostrar na pasta"><FolderOpen /></button></header>
}
/** Mostra, toca ou exibe um arquivo da empresa. Nada do arquivo é executado. */
export function Preview({ id, path, version }: { id: string; path: string; version?: number }) {
  const [doc, setDoc] = useState<DocumentView | null>(null), [error, setError] = useState<string | null>(null), [mute, setMute] = useState(false), last = useRef('')
  useEffect(() => { let on = true; setError(null); setMute(false); if (last.current !== path) { last.current = path; setDoc(null) } api.viewDocument(id, path).then(d => on && setDoc(d), e => { if (on) { setDoc(null); setError(message(e)) } }); return () => { on = false } }, [id, path, version])
  if (error) return <p className="err pad" role="alert">{error}</p>
  if (!doc) return <Loading />
  const src = `atlas://arquivo/${id}/${encodeURIComponent(path)}?v=${doc.modified}`, broken = () => setMute(true)
  if (mute) return <Empty icon={<File />} title="O ATLAS não toca este formato">Use Abrir no Windows.</Empty>
  switch (doc.kind) {
    case 'image': return <div className="page dark"><img src={src} alt={doc.name} onError={broken} /></div>
    case 'audio': return <div className="page media"><Music /><audio key={src} controls preload="metadata" src={src} onError={broken} aria-label={doc.name} /></div>
    case 'video': return <div className="page dark media"><video key={src} controls preload="metadata" src={src} onError={broken} aria-label={doc.name} /></div>
    case 'pdf': return <iframe title={doc.name} src={`${src}#navpanes=0&view=FitH`} />
    case 'html': return <iframe title={doc.name} sandbox="" srcDoc={doc.text} />
    case 'markdown': return <div className="page"><Prose text={doc.text} /></div>
    case 'text': return <div className="page"><pre>{doc.text}</pre></div>
    default: return <Empty icon={<File />} title="Sem visualização aqui">{doc.openable ? 'Use Abrir no Windows.' : 'Use Mostrar na pasta para encontrar o arquivo.'}</Empty>
  }
}
