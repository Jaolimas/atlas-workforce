import { Activity, Building, Building2, ClipboardCheck, Clock, Files, PenLine, History, LayoutDashboard, Layers, LayoutGrid, Network, Plug, Plus, Settings2, Users, X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { STATE_LABEL } from '../../shared/types'
import type { ViewMode } from '../engine/engine'
import { dismiss, newSession, openAgent, openSession, stepFloor, toggleSection, useAtlas, type Section } from '../store'
import { AgentDrawer } from './AgentDrawer'
import { ChatDrawer, Spark } from './Chat'
import { plural } from './format'
import { FirstRun } from './Connect'
import { useCards } from './Cards'
import { Loading } from './kit'
import { Onboarding } from './Onboarding'
import { Panel, SECTION_TITLE } from './Panels'
import { Settings } from './Settings'
import { getEngine, Stage } from './Stage'
import { UpdateButton } from './Update'
import { Usage } from './Usage'

const NAV: [Section, ReactNode][] = [['overview', <LayoutDashboard />], ['company', <Building2 />], ['departments', <Network />], ['agents', <Users />], ['approvals', <ClipboardCheck />], ['work', <PenLine />], ['files', <Files />], ['connections', <Plug />], ['routines', <Clock />], ['activity', <Activity />], ['history', <History />]]
const MODES: [ViewMode, string, ReactNode][] = [['building', 'Prédio completo', <Building />], ['floor', 'Andar selecionado', <Layers />], ['global', 'Visão global', <LayoutGrid />]]

export function App() {
  const ready = useAtlas(s => s.ready), fatal = useAtlas(s => s.fatal), snap = useAtlas(s => s.snap), draftId = useAtlas(s => s.draftId), agentId = useAtlas(s => s.agentId), chat = useAtlas(s => s.chat), settings = useAtlas(s => s.settings), loading = useAtlas(s => s.loading), tier = useAtlas(s => s.diag?.tier), calm = useAtlas(s => s.prefs.reduceMotion), wide = useAtlas(s => s.section === 'work' || s.section === 'files'), first = useAtlas(s => !!s.claude && !s.claude.source && !s.prefs.claudeLater)
  useEffect(() => { if (ready) { const s = document.getElementById('splash'); s?.classList.add('off'); setTimeout(() => s?.remove(), 400) } }, [ready])
  useEffect(() => { const c = document.documentElement.classList; c.toggle('flat', tier === 'baixa'); c.toggle('calm', calm) }, [tier, calm])
  useEffect(shortcuts, [])
  if (!ready) return null
  if (fatal) return <div className="empty over"><b>O ATLAS não conseguiu carregar</b><p>{fatal}</p><button className="btn" onClick={() => location.reload()}>Tentar de novo</button></div>
  return <>
    <TitleBar />
    {first ? <FirstRun /> : draftId ? <Onboarding key={draftId} draftId={draftId} /> : !snap && !loading ? <Welcome /> : <>
      <Stage /><Side /><Panel />{snap && !wide && <><ModeBar /><StatusBar /></>}
      {snap && agentId && <AgentDrawer key={agentId} id={agentId} />}{snap && chat && !agentId && <ChatDrawer />}{loading && <div className="veil"><Loading label="Abrindo a empresa" /></div>}
    </>}
    {settings && <Settings />}<Toasts />
  </>
}
function TitleBar() {
  const sessions = useAtlas(s => s.sessions), snap = useAtlas(s => s.snap), draftId = useAtlas(s => s.draftId), loading = useAtlas(s => s.loading)
  return <div className="titlebar"><img src="./icon.svg" alt="" /><b>ATLAS</b><nav aria-label="Sessões">{sessions.map((s, i) => { const on = draftId ? s.id === draftId : s.id === snap?.session.id; return <button key={s.id} className={on ? 'on' : ''} aria-current={on} disabled={loading} title={`${s.name ?? 'Empresa em criação'} (Ctrl ${i + 1})`} onClick={() => (s.status === 'draft' ? useAtlas.setState({ draftId: s.id }) : (!on || draftId) && void openSession(s.id))}><i />{s.name ?? 'Em criação'}</button> })}{sessions.length > 0 && sessions.length < 3 && <button className="icon" onClick={() => void newSession()} title="Nova empresa" aria-label="Nova empresa"><Plus /></button>}</nav>{snap?.session.runtime === 'demo' && !draftId && <em className="demo-badge">DEMONSTRAÇÃO</em>}</div>
}
function Side() {
  const section = useAtlas(s => s.section), chat = useAtlas(s => s.chat && !s.agentId), pending = useAtlas(s => s.metrics?.approvalsPending ?? 0), snapId = useAtlas(s => s.snap?.session.id)
  return <nav className="side glass" aria-label="Principal">{NAV.map(([id, icon]) => <button key={id} className={section === id ? 'on' : ''} aria-pressed={section === id} onClick={() => toggleSection(id)}>{icon}<span>{SECTION_TITLE[id]}</span>{id === 'approvals' && pending > 0 && <em>{pending}</em>}</button>)}
    <hr /><button className={chat ? 'on' : ''} aria-pressed={chat} onClick={() => useAtlas.setState(s => ({ chat: !(s.chat && !s.agentId), agentId: null }))}><Spark /><span>Chat Claude</span>{snapId && <Waiting id={snapId} />}</button><button className={section === 'sessions' ? 'on' : ''} aria-pressed={section === 'sessions'} onClick={() => toggleSection('sessions')}><Layers /><span>Sessões</span></button>
    <div className="grow" /><button onClick={() => useAtlas.setState({ settings: true })}><Settings2 /><span>Configurações</span></button><UpdateButton /></nav>
}
/** Pedidos e avaliações que esperam na conversa. */
function Waiting({ id }: { id: string }) { const n = useCards(id).length; return n ? <em aria-label={`${n} esperando você`}>{n}</em> : null }
function ModeBar() {
  const mode = useAtlas(s => s.mode), section = useAtlas(s => s.section), drawer = useAtlas(s => !!s.agentId || s.chat), m = useAtlas(s => s.metrics)
  return <div className="modebar" style={{ left: 236 + (section ? 388 : 0), right: drawer ? 408 : 24 }}><Usage /><div className="glass seg-bar" role="group" aria-label="Modo de visualização">{MODES.map(([id, t, icon], i) => <button key={id} aria-pressed={mode === id} className={mode === id ? 'on' : ''} onClick={() => useAtlas.setState({ mode: id })} title={`${t} (${i + 1})`}>{icon}<span>{t}</span></button>)}</div>
    {mode === 'global' && m && <div className="glass metrics">{(['working', 'waiting', 'idle', 'error', 'disconnected'] as const).map(s => <span key={s} className={s}><b>{m[s]}</b>{STATE_LABEL[s].toLowerCase()}</span>)}<span><b>{m.tasksRunning}</b>em execução</span><span><b>{m.tasksCompleted}</b>concluídas</span><span className="asking"><b>{m.approvalsPending}</b>aprovações</span></div>}</div>
}
function StatusBar() {
  const { departments, agents, session } = useAtlas(s => s.snap)!, mode = useAtlas(s => s.mode), floorId = useAtlas(s => s.floorId), status = useAtlas(s => s.status), diag = useAtlas(s => s.diag)
  const d = mode === 'floor' ? departments.find(x => x.id === floorId) : null, team = d ? agents.filter(a => a.departmentId === d.id) : agents, busy = team.filter(a => status[a.id]?.state === 'working').length
  const left = useAtlas(s => 236 + (s.section ? 388 : 0)), right = useAtlas(s => (s.agentId || s.chat ? 408 : 24))
  const link = session.runtime === 'demo' ? ['demo', 'SIMULADO'] : session.link.state !== 'connected' ? ['bad', 'SEM CONEXÃO'] : session.runtime === 'claude' && !session.link.hooks ? ['bad', 'TEMPO REAL DESLIGADO'] : ['ok', 'CONECTADO']
  return <div className="dock" style={{ left, right }}><div className="statusbar glass mono"><span>{d ? `ANDAR ${d.floor} · ${d.name.toUpperCase()}` : plural(departments.length, 'ANDAR', 'ANDARES')}</span><span>AGENTES <b>{busy}/{team.length}</b> TRABALHANDO</span><span>GERENTES <b>{team.filter(a => a.isManager).length}</b></span><button className={link[0]} onClick={() => useAtlas.setState({ section: 'company' })} title={session.link.detail}><i />{link[1]}</button>{diag && <span className="fps">{diag.fps} FPS</span>}</div></div>
}
function Welcome() {
  return <main className="welcome"><div><h1>Sua empresa de agentes, em um prédio.</h1><p>Cada departamento vira um andar e cada agente, um personagem com mesa própria. Quando ele trabalha de verdade, você vê.</p><button className="btn primary" onClick={() => void newSession()}>Criar empresa</button></div><img src="./welcome.jpg" alt="Prédio do ATLAS com três departamentos" /><UpdateButton floating /></main>
}
function Toasts() { const list = useAtlas(s => s.toasts); return <div className="toasts" role="status">{list.map(t => <div key={t.id} className={`glass ${t.tone}`}><p>{t.text}</p><button className="icon" onClick={() => dismiss(t.id)} aria-label="Dispensar"><X /></button></div>)}</div> }

function shortcuts() {
  const h = (e: KeyboardEvent) => {
    const s = useAtlas.getState(), set = useAtlas.setState, el = e.target as HTMLElement, typing = /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)
    if (s.settings || document.querySelector('dialog[open]')) return
    if (e.ctrlKey) {
      const k = e.key.toLowerCase()
      if (k === ',') { set({ settings: true }); e.preventDefault() }
      else if (s.draftId || !s.snap) return
      else if (k === 'k') { set({ section: 'agents' }); setTimeout(() => document.querySelector<HTMLInputElement>('.search input')?.focus()); e.preventDefault() }
      else if (k === 'j') { set({ chat: !(s.chat && !s.agentId), agentId: null }); e.preventDefault() }
      else if (/^[123]$/.test(k)) { const t = s.sessions[+k - 1]; if (t?.status === 'active' && t.id !== s.snap.session.id) void openSession(t.id) }
      return
    }
    if (!s.snap || s.draftId || e.altKey) return
    if (e.key === 'Escape') { if (typing) el.blur(); else if (s.agentId) openAgent(null); else if (s.chat) set({ chat: false }); else if (s.section) set({ section: null }); else if (s.mode === 'floor') set({ mode: 'building' }); return }
    if (typing) return
    const g = getEngine(), onScene = el.tagName === 'CANVAS' || el === document.body
    switch (e.key) {
      case '1': set({ mode: 'building' }); break; case '2': set({ mode: 'floor' }); break; case '3': set({ mode: 'global' }); break
      case 'PageUp': stepFloor(1); break; case 'PageDown': stepFloor(-1); break
      case 'q': case 'Q': g?.rotate(-1); break; case 'e': case 'E': g?.rotate(1); break
      case '+': case '=': g?.zoomBy(1.25); break; case '-': g?.zoomBy(0.8); break
      case 'r': case 'R': case 'Home': g?.resetCamera(); break
      case 'f': case 'F': if (s.agentId) { openAgent(s.agentId, true); g?.followAgent(s.camera.following ? null : s.agentId) } break
      case 'ArrowLeft': if (onScene) g?.panBy(70, 0); break; case 'ArrowRight': if (onScene) g?.panBy(-70, 0); break; case 'ArrowUp': if (onScene) g?.panBy(0, 70); break; case 'ArrowDown': if (onScene) g?.panBy(0, -70); break
      default: return
    }
    if (onScene || e.key.startsWith('Page')) e.preventDefault()
  }
  addEventListener('keydown', h); return () => removeEventListener('keydown', h)
}
