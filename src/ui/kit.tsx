import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type UIEvent } from 'react'
import { appearanceFromSeed } from '../../shared/appearance'
import { STATE_LABEL, type OperationalState } from '../../shared/types'
import { FH, forge, FW } from '../engine/forge'
import { STATE_VAR } from './format'

const faces = new Map<number, HTMLCanvasElement>()
function face(seed: number) {
  let c = faces.get(seed)
  if (!c) { c = document.createElement('canvas'); c.width = FW; c.height = FH; c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(forge(appearanceFromSeed(seed), 'stand', 1)), FW, FH), 0, 0); if (faces.size > 400) faces.clear(); faces.set(seed, c) }
  return c
}
/** Retrato do personagem, desenhado pela mesma forja do prédio. */
export function Avatar({ seed, size = 34, body = false }: { seed: number; size?: number; body?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useLayoutEffect(() => { const g = ref.current!.getContext('2d')!; g.imageSmoothingEnabled = false; g.clearRect(0, 0, 60, 94); if (body) g.drawImage(face(seed), 0, 0); else g.drawImage(face(seed), 13, 25, 34, 34, 0, 0, 34, 34) }, [seed, body])
  return <canvas ref={ref} className={body ? 'avatar body' : 'avatar'} width={body ? FW : 34} height={body ? FH : 34} style={{ width: size, height: body ? (size * FH) / FW : size }} aria-hidden />
}
export const StateDot = ({ state }: { state: OperationalState }) => <i className={`dot ${state}`} style={{ background: STATE_VAR[state] }} />
export const StateTag = ({ state }: { state: OperationalState }) => <span className="state"><StateDot state={state} />{STATE_LABEL[state]}</span>
export function Empty({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) { return <div className="empty">{icon}<b>{title}</b>{children && <p>{children}</p>}</div> }
export const Loading = ({ label = 'Carregando' }: { label?: string }) => <div className="empty" role="status"><span className="spin" /><p>{label}</p></div>

/** Lista com altura de linha fixa: só o que aparece na tela existe no DOM. */
export function VirtualList<T>({ items, row, render, onEnd, keyOf, className = '' }: { items: T[]; row: number; render: (t: T, i: number) => ReactNode; onEnd?: () => void; keyOf: (t: T) => string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null), [view, setView] = useState({ top: 0, h: 600 })
  useEffect(() => { const el = ref.current!, o = new ResizeObserver(() => setView(v => ({ ...v, h: el.clientHeight }))); o.observe(el); return () => o.disconnect() }, [])
  const a = Math.max(0, Math.floor(view.top / row) - 4), b = Math.min(items.length, Math.ceil((view.top + view.h) / row) + 4)
  useEffect(() => { if (onEnd && b >= items.length - 6) onEnd() }, [b, items.length, onEnd])
  const scroll = (e: UIEvent<HTMLDivElement>) => { const top = e.currentTarget.scrollTop; setView(v => (Math.abs(v.top - top) < 1 ? v : { ...v, top })) }
  return <div ref={ref} className={`vlist ${className}`} onScroll={scroll} tabIndex={-1}><div style={{ height: items.length * row, position: 'relative' }}>{items.slice(a, b).map((t, i) => <div key={keyOf(t)} style={{ position: 'absolute', top: (a + i) * row, height: row, left: 0, right: 0 }}>{render(t, a + i)}</div>)}</div></div>
}
export function Dialog({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className={`glass dialog ${wide ? 'wide' : ''}`} aria-label={title} onCancel={e => { e.preventDefault(); onClose() }} onMouseDown={e => { if (e.target === ref.current) onClose() }}><div className="dialog-in"><header><h2>{title}</h2><button className="icon" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">✕</button></header>{children}</div></dialog>
}
/** Markdown mínimo e seguro: gera nós do React, nunca HTML. */
export function Prose({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https:\/\/[^\s)]+\)|https:\/\/[^\s<>|)\]]+[^\s<>|)\].,;:!?])/g).map((p, i) => {
    if (p.startsWith('**') && p.length > 4) return <strong key={i}>{inline(p.slice(2, -2))}</strong>
    if (p.startsWith('`') && p.length > 2) return <code key={i}>{p.slice(1, -1)}</code>
    const a = /^\[([^\]]+)\]\((https:.+)\)$/.exec(p), url = a?.[2] ?? (/^https:\/\/\S+$/.test(p) ? p : null)
    return url ? <a key={i} href={url} title={url} target="_blank" rel="noreferrer">{a?.[1] ?? p}</a> : p
  })
  const cells = (r: string) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replaceAll('\\|', '|'))
  const out: ReactNode[] = [], lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (l.startsWith('```')) { const body: string[] = []; while (++i < lines.length && !lines[i].startsWith('```')) body.push(lines[i]); out.push(<pre key={i}>{body.join('\n')}</pre>); continue }
    const li = /^\s*(?:[-*]|\d+\.)\s+(.*)/.exec(l)
    if (li) { const items = [li[1]], ordered = /^\s*\d/.test(l); let m; while (i + 1 < lines.length && (m = /^\s*(?:[-*]|\d+\.)\s+(.*)/.exec(lines[i + 1]))) { items.push(m[1]); i++ } const kids = items.map((t, k) => <li key={k}>{inline(t)}</li>); out.push(ordered ? <ol key={i}>{kids}</ol> : <ul key={i}>{kids}</ul>); continue }
    const h = /^(#{1,4})\s+(.*)/.exec(l); if (h) { out.push(<h4 key={i}>{inline(h[2])}</h4>); continue }
    if (/^\s*\|.*\|\s*$/.test(l)) { const rows: string[] = [l]; while (i + 1 < lines.length && /^\s*\|/.test(lines[i + 1])) rows.push(lines[++i]); 
      const head = rows[1] && /^[\s|:-]+$/.test(rows[1]) ? cells(rows[0]) : null
      out.push(<div key={i} className="tablewrap"><table>{head && <thead><tr>{head.map((c, k) => <th key={k}>{inline(c)}</th>)}</tr></thead>}<tbody>{rows.slice(head ? 2 : 0).map((r, k) => <tr key={k}>{cells(r).map((c, n) => <td key={n}>{inline(c)}</td>)}</tr>)}</tbody></table></div>); continue
    }
    if (l.trim()) out.push(<p key={i}>{inline(l)}</p>)
  }
  return <div className="prose">{out}</div>
}
export function useNow(ms = 1000) { const [n, set] = useState(Date.now); useEffect(() => { const t = setInterval(() => { if (!document.hidden) set(Date.now()) }, ms); return () => clearInterval(t) }, [ms]); return n }
