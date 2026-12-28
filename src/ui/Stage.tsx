import { ChevronDown, ChevronUp, Crosshair, Minus, Plus, RotateCcw, RotateCw, ScanLine } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { STATE_LABEL } from '../../shared/types'
import { Engine, type Hover } from '../engine/engine'
import { hasUsage, goFloor, openAgent, stepFloor, useAtlas } from '../store'
import { StateDot } from './kit'

let engine: Engine | null = null
export const getEngine = () => engine

/** O motor vive fora do React: mudanças de estado dos agentes vão direto da store para a GPU. */
export function Stage() {
  const canvas = useRef<HTMLCanvasElement>(null), [hover, setHover] = useState<Hover | null>(null), [failed, setFailed] = useState(false)
  const snap = useAtlas(s => s.snap), mode = useAtlas(s => s.mode), floorId = useAtlas(s => s.floorId)
  useEffect(() => {
    let e: Engine
    try { e = engine = new Engine(canvas.current!) } catch { setFailed(true); return }
    Object.assign(window, { atlasEngine: e })
    e.onHover = setHover; e.onPick = id => openAgent(id); e.onFloor = goFloor
    e.onCamera = c => { const o = useAtlas.getState().camera; if (o.moved !== c.moved || o.following !== c.following) useAtlas.setState({ camera: c }) }
    e.onDiagnostics = diag => useAtlas.setState({ diag })
    const sync = (s: ReturnType<typeof useAtlas.getState>, p?: ReturnType<typeof useAtlas.getState>) => {
      if (!p || s.prefs.quality !== p.prefs.quality) e.setQuality(s.prefs.quality)
      if (!p || s.prefs.reduceMotion !== p.prefs.reduceMotion) e.setCalm(s.prefs.reduceMotion || matchMedia('(prefers-reduced-motion:reduce)').matches)
      if (s.snap && s.snap.company.id !== p?.snap?.company.id) { e.load({ ...s.snap, status: Object.values(s.status) }); e.setView(s.mode, s.floorId) }
      else if (p && (s.mode !== p.mode || s.floorId !== p.floorId)) e.setView(s.mode, s.floorId)
      if (p && s.status !== p.status && s.snap) e.setStatus(Object.values(s.status).filter(x => p.status[x.agentId] !== x))
      if (!p || s.approvals !== p.approvals) e.setApprovals(s.approvals.filter(a => a.status === 'pending' && a.agentId).map(a => a.agentId!))
      if (s.agentId !== p?.agentId) e.select(s.agentId)
      const narrow = innerWidth < 1240, drawer = !!s.agentId || s.chat
      e.setInsets({ left: 236 + (s.section && !(narrow && drawer) ? 388 : 0), right: drawer ? 408 : 24, top: (s.mode === 'global' ? 136 : 98) + (hasUsage(s) ? 72 : 0), bottom: 56 })
    }
    sync(useAtlas.getState()); const off = useAtlas.subscribe(sync), size = () => sync(useAtlas.getState(), useAtlas.getState()); addEventListener('resize', size)
    return () => { off(); removeEventListener('resize', size); e.dispose(); engine = null }
  }, [])
  const floors = snap?.departments ?? []
  return <div className="stage">
    <canvas ref={canvas} tabIndex={0} aria-label="Prédio da empresa em 3D. Use a lista de agentes para uma alternativa em texto." />
    {failed && <div className="empty over"><b>O 3D não pôde iniciar</b><p>Sua placa de vídeo ou driver não oferece WebGL 2. Os painéis continuam funcionando.</p></div>}
    <div className={`labels in-${mode}`}>{floors.map(d => <FloorLabel key={d.id} id={d.id} name={d.name} floor={d.floor} on={mode === 'floor' && d.id === floorId} />)}</div>
    {hover && <Tip hover={hover} />}
    {snap && <CameraBar many={floors.length > 1} />}
  </div>
}
function FloorLabel({ id, name, floor, on }: { id: string; name: string; floor: number; on: boolean }) {
  const working = useAtlas(s => { let n = 0; for (const a of s.agents.values()) if (a.departmentId === id && s.status[a.id]?.state === 'working') n++; return n })
  return <button ref={el => { engine?.setLabel(id, el); return () => engine?.setLabel(id, null) }} className={`floor-label ${on ? 'on' : ''}`} onClick={() => goFloor(id)} title={`Abrir ${name}`}><b>{floor}</b><span>{name}</span>{working > 0 && <em>{working}</em>}</button>
}
function Tip({ hover }: { hover: Hover }) {
  const a = useAtlas(s => s.agents.get(hover.agentId)), st = useAtlas(s => s.status[hover.agentId]), dept = useAtlas(s => s.snap?.departments.find(d => d.id === a?.departmentId)?.name)
  if (!a || !st) return null
  // A etiqueta fica sempre na área livre, sem passar por baixo dos painéis.
  const free = (window as { atlasEngine?: Engine }).atlasEngine?.freeArea ?? { left: 0, right: innerWidth }, low = hover.y > innerHeight - 200
  const x = Math.max(free.left + 8, hover.x + 276 > free.right - 8 ? hover.x - 276 : hover.x + 16)
  return <div className="tip glass" style={{ transform: `translate(${x}px,${low ? hover.y - 130 : hover.y + 14}px)` }}><b>{a.name}</b><span>{a.role}</span><span>{dept}</span><hr /><span className="state"><StateDot state={st.state} />{STATE_LABEL[st.state]}</span>{st.task && <p>{st.task}</p>}</div>
}
function CameraBar({ many }: { many: boolean }) {
  const camera = useAtlas(s => s.camera), mode = useAtlas(s => s.mode)
  return <div className="cambar glass" role="toolbar" aria-label="Câmera">
    {many && <><button className="icon" onClick={() => stepFloor(1)} title="Andar de cima (Page Up)" aria-label="Andar de cima"><ChevronUp /></button><button className="icon" onClick={() => stepFloor(-1)} title="Andar de baixo (Page Down)" aria-label="Andar de baixo" disabled={mode !== 'floor'}><ChevronDown /></button><hr /></>}
    <button className="icon" onClick={() => engine?.zoomBy(1.3)} title="Aproximar (+)" aria-label="Aproximar"><Plus /></button><button className="icon" onClick={() => engine?.zoomBy(1 / 1.3)} title="Afastar (−)" aria-label="Afastar"><Minus /></button>
    <button className="icon" onClick={() => engine?.rotate(-1)} title="Girar à esquerda (Q)" aria-label="Girar à esquerda"><RotateCcw /></button><button className="icon" onClick={() => engine?.rotate(1)} title="Girar à direita (E)" aria-label="Girar à direita"><RotateCw /></button>
    <hr />{camera.following && <button className="icon on" onClick={() => engine?.followAgent(null)} title="Parar de seguir (F)" aria-label="Parar de seguir"><Crosshair /></button>}
    <button className="icon" onClick={() => engine?.resetCamera()} title="Voltar à posição original (R)" aria-label="Voltar à posição original" disabled={!camera.moved && !camera.following}><ScanLine /></button>
  </div>
}
