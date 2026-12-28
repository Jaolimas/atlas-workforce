/** Só para desenvolvimento: abre um escritório sem banco nem Electron. ?style=rural&floors=3&agents=10&view=floor&floor=1&state=mix */
import { assignSeeds } from '../shared/appearance'
import { officeModelFor, type Agent, type AgentStatus, type Department, type OfficeStyle, type OperationalState, type Snapshot } from '../shared/types'
import { Engine } from './engine/engine'

const q = new URLSearchParams(location.search), style = (q.get('style') ?? 'startup') as OfficeStyle, floors = +(q.get('floors') ?? 3), per = +(q.get('agents') ?? 10), mix: OperationalState[] = ['working', 'working', 'idle', 'working', 'waiting', 'idle', 'working', 'error', 'working', 'disconnected', 'working']
const departments = Array.from({ length: floors }, (_, i) => ({ id: `d${i}`, floor: i + 1, officeModel: officeModelFor(style, i + 1), name: `Depto ${i + 1}` }) as Department)
const seeds = assignSeeds(departments.flatMap(d => Array.from({ length: per + 1 }, (_, i) => `${d.id}-${i}`)))
const agents = [...seeds].map(([id, appearanceSeed]) => { const [d, i] = id.split('-'); return { id, departmentId: d, isManager: i === '0', seat: +i, appearanceSeed, name: id } as Agent })
const st = q.get('state') ?? 'mix', status = agents.map((a, i) => ({ agentId: a.id, state: st === 'mix' ? mix[i % mix.length] : st }) as AgentStatus)
const e = new Engine(document.querySelector('canvas')!); e.load({ departments, agents, status } as Snapshot)
e.setView((q.get('view') ?? 'floor') as 'floor', `d${+(q.get('floor') ?? 1) - 1}`); e.onDiagnostics = d => ((window as any).diag = d); e.onPick = id => e.select(id)
Object.assign(window, { engine: e })
