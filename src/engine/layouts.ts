import type { OfficeModelId, OfficeStyle } from '../../shared/types'

/**
 * Os 12 escritórios como dados puros, medidos nas imagens de `escritorios/`.
 * Metros; origem no canto do fundo; +x desce à direita na tela, +z desce à esquerda.
 * r: 0 olha para +z, 1 para +x, 2 para −z, 3 para −x.
 */
export type ItemKind =
  | 'tv' | 'sofa' | 'armchair' | 'coffee' | 'rug' | 'pool' | 'meet' | 'counter' | 'island' | 'dining' | 'shelf' | 'side' | 'cooler' | 'fridge'
  | 'plant' | 'palm' | 'mdesk' | 'flip' | 'speaker' | 'pouf' | 'planter' | 'visitor'
  | 'poster' | 'frames' | 'wallTv' | 'whiteboard' | 'chalk' | 'cues' | 'clock' | 'sconce' | 'wallshelf'
export interface Item { k: ItemKind; x: number; z: number; r: 0 | 1 | 2 | 3; w?: number; d?: number; n?: number; v?: number }
export type PartitionKind = 'wall' | 'glass' | 'low' | 'slat'
/** Divisória reta, paralela a um eixo. door = coordenada do centro do vão. */
export interface Partition { x0: number; z0: number; x1: number; z1: number; kind: PartitionKind; door?: number }
export interface Opening { axis: 'x' | 'z'; at: number; from: number; to: number }
export interface Zone { x0: number; z0: number; x1: number; z1: number; tex: 'tile' }
export interface OfficeModel {
  id: OfficeModelId; style: OfficeStyle; poly: [number, number][]
  /** Arestas de fundo que ficam sem parede. */
  openEdges?: number[]
  windows: Opening[]; parts: Partition[]; zones: Zone[]; items: Item[]
  /** Pares de mesas; cada um comporta dois lugares frente a frente. */
  pods: [number, number][]
  lamps: [number, number][]
}

const i = (k: ItemKind, x: number, z: number, r: Item['r'] = 0, o: Partial<Item> = {}): Item => ({ k, x, z, r, ...o })
const glass = (x0: number, z0: number, x1: number, z1: number, door?: number): Partition => ({ x0, z0, x1, z1, kind: 'glass', door })
const part = (kind: PartitionKind, x0: number, z0: number, x1: number, z1: number, door?: number): Partition => ({ kind, x0, z0, x1, z1, door })
const win = (axis: 'x' | 'z', at: number, from: number, to: number): Opening => ({ axis, at, from, to })
const manager = (x: number, z: number, r: Item['r']): Item[] => {
  const f = [[0, 1], [1, 0], [0, -1], [-1, 0]][r], s = [f[1], -f[0]], back = ((r + 2) % 4) as Item['r']
  return [i('mdesk', x, z, r), ...[-0.5, 0.5].map(o => i('visitor', x + f[0] * 1.05 + s[0] * o, z + f[1] * 1.05 + s[1] * o, back))]
}

const S = 13.5
const SQUARE: [number, number][] = [[0, 0], [S, 0], [S, S], [0, S]]
const startupPods: [number, number][] = [[6.4, 6.5], [6.4, 8], [6.4, 9.5], [10.8, 6.6], [10.8, 10.6]]

const MIN: [number, number][] = [[0, 4], [4.5, 4], [4.5, 0], [12, 0], [12, 7], [14, 7], [14, 16], [0, 16]]
const minRooms = [part('wall', 0, 11, 4.3, 11), glass(4.3, 4, 4.3, 11, 9.9), glass(4.3, 11, 4.3, 16, 12.2), glass(0, 16, 4.3, 16)]
const minWin = [win('x', 0, 11.6, 14.6), win('x', 0, 5, 10), win('z', 0, 5.4, 8), win('z', 0, 9, 11.5)]

const EMP: [number, number][] = [[2, 2], [6.5, 2], [6.5, 0], [13, 0], [13, 5], [18, 5], [18, 13], [14, 13], [14, 18], [5, 18], [5, 14], [0, 14], [0, 8], [2, 8]]
const empRooms = [part('wall', 2, 8, 5, 8), glass(5, 8, 5, 14, 9), glass(0, 14, 5, 14), glass(6.5, 2, 6.5, 6), glass(6.5, 6, 13, 6, 8.4), glass(13, 0, 13, 5)]
const empMeeting = [i('meet', 2.5, 11.2, 1, { w: 3, d: 1.2, n: 3, v: 1 }), i('wallTv', 3.6, 8, 0), i('whiteboard', 1.2, 8, 0, { w: 1 }), i('palm', 0.5, 8.6), i('palm', 0.5, 13.4)]
const empNook = [i('counter', 2.31, 4.9, 1, { w: 3.8, v: 1 }), i('cooler', 2.3, 2.5, 1), i('frames', 4.6, 2, 0, { n: 3 }), i('island', 4.4, 4.7, 1, { w: 1.8, n: 2 })]
const empManager = [...manager(10.2, 2.1, 0), i('shelf', 7.7, 0.2), i('side', 6.75, 3.6, 1), i('frames', 6.5, 1.2, 1, { n: 1 }), i('palm', 12.4, 0.6), i('sconce', 9, 0), i('sconce', 11.4, 0)]

const RUR: [number, number][] = [[2, 0], [12.5, 0], [12.5, 5], [15, 5], [15, 15], [1, 15], [1, 10.5], [0, 10.5], [0, 5], [2, 5]]
const rurGlassRoom = [part('wall', 2, 5, 5.2, 5), glass(5.2, 5, 5.2, 10.4, 9.2), glass(0, 10.4, 5.2, 10.4)]

export const MODELS: Record<OfficeModelId, OfficeModel> = {
  'startup-01': {
    id: 'startup-01', style: 'startup', poly: SQUARE, zones: [], pods: startupPods, lamps: [[2.2, 5.4], [2.2, 6.2], [2.2, 7]],
    windows: [win('x', 0, 0.5, 3.2), win('x', 0, 4.6, 7.4)],
    parts: [glass(0, 3.65, 5.4, 3.65, 4.7), glass(5.4, 0, 5.4, 3.65), glass(5.4, 3.65, 9, 3.65, 8.3), glass(9, 0, 9, 3.65), glass(9, 3.65, S, 3.65, 9.8), glass(S, 0, S, 3.65)],
    items: [
      i('tv', 0.25, 10.5, 1), i('speaker', 0.3, 9.1, 1), i('coffee', 1.6, 10.5, 1), i('sofa', 3.1, 10.5, 3), i('plant', 0.5, 12.9), i('pool', 2.2, 6.2, 1), i('cues', 0, 8.6, 1), i('poster', 0, 4.1, 1, { v: 0 }), i('poster', 0, 7.9, 1, { v: 1 }),
      i('meet', 2.7, 1.9, 0, { w: 2.4, d: 1, n: 3 }), i('wallTv', 2.9, 0), i('flip', 4.8, 0.5),
      ...manager(7.2, 1.9, 0), i('shelf', 6.5, 0.2), i('plant', 8.5, 0.45), i('frames', 7.8, 0, 0, { n: 2 }),
      i('counter', 11, 0.31, 0, { w: 3, v: 1 }), i('cooler', 13, 0.3), i('island', 11.4, 2.05, 0, { w: 1.6, n: 2 }),
    ],
  },
  'startup-02': {
    id: 'startup-02', style: 'startup', poly: SQUARE, zones: [], pods: startupPods, lamps: [[1.8, 5.2], [1.8, 6], [1.8, 6.8]],
    windows: [win('x', 0, 5.2, 8), win('x', 0, 9.4, 12.6), win('z', 0, 5.6, 8.3)],
    parts: [glass(0, 8.8, 3.75, 8.8), glass(3.75, 8.8, 3.75, S, 9.7), glass(0, S, 3.75, S), glass(5.1, 0, 5.1, 3.65), glass(5.1, 3.65, 8.8, 3.65, 8), glass(8.8, 0, 8.8, 3.65)],
    items: [
      ...manager(1.8, 11.3, 1), i('shelf', 1.4, 9, 0), i('plant', 0.5, 13), i('pool', 1.9, 6, 1), i('cues', 0, 4.9, 1), i('shelf', 0.2, 3.95, 1), i('frames', 0, 8.4, 1, { n: 1 }),
      i('counter', 0.31, 1.75, 1, { w: 2.2, v: 1 }), i('counter', 1.9, 0.31, 0, { w: 2.5, v: 2 }), i('cooler', 3.5, 0.3), i('island', 2.4, 2.1, 1, { w: 1.4, n: 2 }), i('plant', 4.6, 0.5),
      i('meet', 6.95, 1.8, 0, { w: 1.8, d: 1, n: 2 }), i('flip', 8.2, 0.5), i('poster', 5.4, 0, 0, { v: 1 }),
      i('tv', 11.1, 0.25), i('rug', 11.1, 1.9, 0, { w: 3.2, d: 2.4 }), i('coffee', 11.1, 1.5), i('sofa', 11.1, 2.95, 2), i('plant', 13, 0.5), i('poster', 9.4, 0, 0, { v: 0 }),
    ],
  },
  'startup-03': {
    id: 'startup-03', style: 'startup', poly: SQUARE, zones: [], lamps: [[10.8, 9.5], [10.8, 10.3], [10.8, 11.1]],
    pods: [[2.3, 5.6], [2.3, 7.1], [6.5, 5.6], [6.4, 8.6], [6.4, 10.1]],
    windows: [win('x', 0, 5, 7.8), win('x', 0, 9.4, 12.6)],
    parts: [glass(0, 8.8, 3.75, 8.8), glass(3.75, 8.8, 3.75, S, 9.7), glass(0, S, 3.75, S), glass(5.1, 0, 5.1, 3.8), glass(5.1, 3.8, 8.9, 3.8, 8.2), glass(8.9, 0, 8.9, 3.8)],
    items: [
      i('meet', 1.9, 11.4, 1, { w: 2.4, d: 1, n: 3 }), i('whiteboard', 0, 9.05, 1, { w: 0.5 }), i('plant', 0.5, 9.3), i('flip', 3.2, 13),
      i('tv', 2, 0.25), i('rug', 1.9, 1.7, 0, { w: 3, d: 2.4 }), i('coffee', 1.9, 1.5), i('sofa', 1.9, 2.95, 2), i('shelf', 0.2, 1.4, 1), i('plant', 4.3, 0.5), i('poster', 0, 3.4, 1, { v: 1 }), i('poster', 3.8, 0, 0, { v: 0 }),
      ...manager(7, 2, 0), i('shelf', 6.3, 0.2), i('frames', 7.8, 0, 0, { n: 2 }), i('plant', 8.4, 0.5),
      i('fridge', 9.6, 0.36), i('counter', 11.4, 0.31, 0, { w: 2.6, v: 1 }), i('cooler', 13.1, 0.3), i('island', 11, 2.1, 0, { w: 1.9, n: 3 }), i('clock', 13, 0),
      i('pool', 10.8, 10.3, 1), i('plant', 13, 13),
    ],
  },
  'minimalista-01': {
    id: 'minimalista-01', style: 'minimalista', poly: MIN, zones: [], windows: minWin, lamps: [[2.2, 6.3], [2.2, 8.7], [2.2, 13.6], [11, 8.9], [12, 8.9]],
    pods: [[7.1, 12.3], [7.1, 13.8], [7.3, 6.9], [7.3, 8.4], [12, 13.4]], parts: [...minRooms, part('wall', 10.6, 7, 12, 7)],
    items: [
      ...manager(1.8, 13.8, 1), i('side', 2.3, 11.25), i('frames', 2.3, 11, 0, { n: 1 }), i('plant', 0.5, 15.4), i('plant', 4.9, 15.4),
      i('meet', 2.1, 7.6, 1, { w: 3.6, d: 1.1, n: 4 }), i('wallTv', 3, 4), i('flip', 0.8, 4.6), i('flip', 3.8, 10.5, 2),
      i('tv', 4.75, 2, 1), i('coffee', 6.1, 2, 1), i('sofa', 7.6, 2, 3), i('plant', 5, 3.7), i('plant', 5, 0.5), i('pool', 10.2, 2.4, 1), i('plant', 11.5, 0.5),
      i('counter', 12, 7.31, 0, { w: 2.5, v: 3 }), i('cooler', 13.6, 7.3), i('island', 11.8, 9, 0, { w: 2.2, n: 3 }),
    ],
  },
  'minimalista-02': {
    id: 'minimalista-02', style: 'minimalista', poly: MIN, zones: [], windows: minWin, lamps: [[2, 13], [2.2, 7.4], [6.8, 1.3], [6.8, 2.5], [10, 2.2]],
    pods: [[7.1, 12.3], [7.1, 13.8], [7.3, 6.9], [7.3, 8.4], [12, 13.8]], parts: minRooms,
    items: [
      i('tv', 2, 11.25), i('coffee', 2, 12.6), i('rug', 2, 13, 0, { w: 3, d: 2.4 }), i('sofa', 2, 14.1, 2), i('plant', 0.5, 15.4), i('plant', 0.5, 11.6),
      ...manager(2.1, 7.2, 0), i('shelf', 1.3, 4.2), i('side', 3.2, 4.23), i('flip', 0.7, 10.4), i('frames', 3.2, 4, 0, { n: 1 }),
      i('counter', 4.81, 1.8, 1, { w: 2.8, v: 3 }), i('cooler', 4.75, 3.6, 1), i('island', 6.8, 1.9, 1, { w: 2, n: 3 }),
      i('dining', 10, 2.2, 0, { w: 1.5, d: 0.95, n: 2, v: 1 }), i('plant', 11.5, 0.5), i('plant', 10.4, 5.8), i('pool', 12.2, 9.6, 1),
    ],
  },
  'minimalista-03': {
    id: 'minimalista-03', style: 'minimalista', poly: MIN, zones: [], windows: minWin, lamps: [[2.3, 12.8], [2.3, 14], [2.2, 7.4], [6.9, 2.1], [6.6, 14]],
    pods: [[7, 8.2], [11.7, 8.7], [11.7, 10.2], [11.5, 13], [11.5, 14.5]], parts: [...minRooms, glass(8, 0, 8, 4.5), glass(8, 4.5, 12, 4.5, 11.3), glass(12, 0, 12, 4.5)],
    items: [
      i('counter', 0.31, 13.6, 1, { w: 3.2, v: 3 }), i('cooler', 0.3, 11.5, 1), i('island', 2.1, 13.7, 1, { w: 1.9, n: 3 }), i('wallshelf', 2, 11),
      i('meet', 2.1, 7.6, 1, { w: 2.8, d: 1.1, n: 3, v: 1 }), i('shelf', 1.3, 4.2), i('flip', 3.7, 4.6), i('wallTv', 3, 4),
      i('pool', 6.6, 2.2, 1), i('cues', 4.5, 2.8, 1), i('poster', 4.5, 1.3, 1, { v: 2 }),
      ...manager(10, 2.1, 0), i('side', 9.2, 0.23), i('plant', 11.5, 0.5), i('plant', 10.4, 5.9), i('plant', 5, 4.6),
      i('tv', 6.6, 15.6, 2, { v: 1 }), i('rug', 6.6, 13.9, 0, { w: 3, d: 2.4 }), i('coffee', 6.6, 14.2), i('sofa', 6.6, 12.7, 0), i('plant', 4.9, 15.4),
    ],
  },
  'empresarial-01': {
    id: 'empresarial-01', style: 'empresarial', poly: EMP, zones: [], windows: [win('x', 0, 8.8, 13), win('z', 0, 9.5, 10.9), win('z', 0, 11.7, 12.2)], parts: empRooms, lamps: [],
    pods: [[7.6, 9.9], [7.6, 11.4], [7.8, 14.5], [7.8, 16], [11.6, 14.9]],
    items: [
      ...empMeeting, ...empNook, ...empManager, i('plant', 7, 7.2, 0, { v: 1 }), i('planter', 10, 8, 0, { w: 4 }),
      i('tv', 15.6, 5.25), i('speaker', 14, 5.3), i('rug', 15.2, 7, 0, { w: 3.8, d: 3 }), i('coffee', 15.1, 6.8), i('sofa', 15.1, 8.2, 2), i('sofa', 17.2, 6.9, 3), i('armchair', 13.3, 6.9, 1), i('palm', 17.5, 5.4), i('sconce', 14.2, 5), i('sconce', 17, 5),
      i('pool', 15.6, 10.9, 0), i('frames', 5, 15.6, 1, { n: 2 }), i('palm', 5.5, 17.4),
    ],
  },
  'empresarial-02': {
    id: 'empresarial-02', style: 'empresarial', poly: EMP, zones: [], windows: [win('x', 0, 8.8, 13), win('z', 0, 7.4, 8.8), win('z', 0, 11, 12.4)], lamps: [[4.4, 4.5], [4.4, 5.5]],
    parts: [...empRooms, part('low', 5.8, 13.9, 8.6, 13.9), part('low', 9.8, 12.7, 13, 12.7)],
    pods: [[7.4, 15.8], [11.4, 14.6], [11.4, 16.1], [11.8, 8.7], [11.8, 10.2]],
    items: [
      ...manager(2.2, 11.2, 1), i('shelf', 3.4, 8.2), i('side', 1.2, 8.23), i('palm', 0.5, 13.4), i('frames', 1.2, 8, 0, { n: 1 }),
      i('pool', 4.3, 5, 1), i('cues', 2, 4, 1), i('frames', 2, 6, 1, { n: 2 }), i('frames', 4.6, 2, 0, { n: 2 }), i('plant', 2.5, 2.6),
      i('meet', 9.7, 2.8, 0, { w: 3, d: 1.2, n: 3, v: 1 }), i('wallTv', 9.8, 0), i('side', 6.75, 3.6, 1), i('palm', 12.4, 0.6), i('palm', 7, 0.5),
      i('fridge', 13.5, 5.36), i('counter', 15.6, 5.31, 0, { w: 3, v: 1 }), i('cooler', 17.6, 5.3), i('island', 15.6, 7.3, 0, { w: 2.4, n: 4 }), i('palm', 17.5, 12.5), i('plant', 14.5, 12.5),
      i('tv', 7.5, 9.3, 0, { v: 1 }), i('rug', 7.5, 11, 0, { w: 3.6, d: 2.8 }), i('coffee', 7.5, 10.8), i('sofa', 7.5, 12.3, 2), i('armchair', 9.2, 10.8, 3), i('armchair', 5.9, 10.9, 1),
    ],
  },
  'empresarial-03': {
    id: 'empresarial-03', style: 'empresarial', poly: EMP, zones: [], windows: [win('x', 0, 8.8, 13), win('z', 0, 9.5, 10.9), win('z', 0, 11.7, 12.2)], parts: empRooms, lamps: [[15.4, 7.6], [15.4, 8.8]],
    pods: [[7.6, 9.4], [7.6, 10.9], [11.6, 8.7], [11.6, 10.2], [11.6, 14.8]],
    items: [
      ...empMeeting, ...empNook, ...empManager, i('fridge', 2.37, 7.45, 1), i('plant', 7, 7.2, 0, { v: 1 }),
      i('tv', 5.25, 15.8, 1), i('rug', 7, 15.8, 0, { w: 3, d: 3 }), i('coffee', 6.7, 15.8, 1), i('sofa', 8.3, 15.8, 3), i('armchair', 6.7, 14.3, 0), i('armchair', 6.7, 17.3, 2), i('palm', 5.5, 14.4), i('palm', 5.5, 17.5), i('sconce', 5, 14.6, 1),
      i('pool', 15.4, 8.3, 1), i('cues', 16, 5), i('frames', 17, 5, 0, { n: 2 }), i('cooler', 13.4, 5.3), i('side', 14.5, 5.23), i('palm', 17.5, 12.5),
    ],
  },
  'rural-01': {
    id: 'rural-01', style: 'rural', poly: RUR, openEdges: [2], zones: [{ x0: 1, z0: 10.5, x1: 5.4, z1: 15, tex: 'tile' }], windows: [win('x', 0, 6, 8), win('x', 1, 12, 13.6), win('x', 2, 1, 3.4)],
    parts: [...rurGlassRoom, glass(7.2, 0, 7.2, 3.8), part('slat', 6.6, 5.2, 6.6, 9)], lamps: [[3, 6], [3, 8], [3.4, 13], [4.4, 2.2], [9.6, 1.8]],
    pods: [[8.5, 6.6], [8.5, 8.1], [12.6, 6.6], [12.6, 8.1], [12.2, 12.2]],
    items: [
      ...manager(2, 7.7, 1), i('shelf', 3.6, 5.2), i('frames', 4.6, 5, 0, { n: 1 }), i('plant', 0.5, 9.8),
      i('counter', 1.31, 13, 1, { w: 3.4, v: 3 }), i('counter', 3.1, 10.85, 0, { w: 2.4, v: 2 }), i('cooler', 4.7, 10.8), i('dining', 3.5, 13.1, 1, { w: 1.6, d: 0.8, n: 2 }),
      i('pool', 7.6, 12.6, 1), i('meet', 4.5, 2.4, 0, { w: 2.6, d: 1, n: 3 }), i('chalk', 3.6, 0), i('wallTv', 5.6, 0), i('plant', 2.5, 0.6),
      i('tv', 9.8, 0.25), i('rug', 9.8, 1.9, 0, { w: 3.2, d: 2.4 }), i('coffee', 9.8, 1.6), i('sofa', 9.8, 3, 2), i('pouf', 11.6, 2.2), i('plant', 7.7, 0.5), i('plant', 12, 0.5),
    ],
  },
  'rural-02': {
    id: 'rural-02', style: 'rural', poly: RUR, openEdges: [2], zones: [{ x0: 7.3, z0: 0, x1: 12.5, z1: 4, tex: 'tile' }], windows: [win('x', 0, 6, 8.4), win('x', 1, 12, 13.8), win('x', 2, 1, 3.4)],
    parts: [...rurGlassRoom, glass(7.2, 0, 7.2, 3.8)], lamps: [[2.6, 7.7], [4.4, 1.8], [10.2, 2.4], [8.3, 6.1], [3.1, 12.4]],
    pods: [[7.9, 11.5], [7.9, 13], [12, 11.4], [12, 12.9], [12.2, 7]],
    items: [
      i('meet', 2.5, 7.8, 1, { w: 1.9, d: 1, n: 2 }), i('shelf', 3.6, 5.2), i('chalk', 1.1, 5), i('plant', 0.5, 9.8),
      ...manager(4.4, 1.7, 0), i('shelf', 6.1, 0.2), i('rug', 4.4, 2, 0, { w: 3.4, d: 2.6 }), i('plant', 2.5, 0.6), i('frames', 3.2, 0, 0, { n: 1 }),
      i('counter', 10, 0.31, 0, { w: 3.4, v: 3 }), i('counter', 7.55, 2.3, 1, { w: 2.2, v: 2 }), i('cooler', 12.1, 0.3), i('dining', 10.4, 2.6, 0, { w: 1.7, d: 0.8, n: 2 }),
      i('pool', 8.4, 6.4, 0), i('tv', 3.2, 10.75), i('rug', 3.1, 12.4, 0, { w: 3, d: 2.4 }), i('coffee', 3.1, 12.1), i('sofa', 3.1, 13.5, 2), i('pouf', 5.1, 13.2), i('cooler', 5, 10.8), i('plant', 1.5, 14.5),
    ],
  },
  'rural-03': {
    id: 'rural-03', style: 'rural', poly: RUR, openEdges: [2], zones: [{ x0: 2, z0: 0, x1: 8.7, z1: 4.2, tex: 'tile' }], windows: [win('x', 0, 6, 8.4), win('x', 1, 11.8, 13.8), win('z', 0, 9.6, 11.6)],
    parts: [part('wall', 0, 10.5, 5.2, 10.5), glass(5.2, 10.5, 5.2, 15, 11.6), glass(1, 15, 5.2, 15), part('wall', 2, 5, 4.9, 5), glass(6.9, 4.6, 6.9, 9)], lamps: [[3.4, 7], [5, 2.6], [2.9, 13], [8.7, 6.7], [10.6, 2.4]],
    pods: [[8.5, 11.3], [8.5, 12.8], [12.4, 10.9], [12.4, 12.4], [12.6, 6.9]],
    items: [
      ...manager(2.8, 13.1, 1), i('shelf', 3.4, 10.7), i('frames', 2, 10.5, 0, { n: 1 }), i('plant', 1.5, 14.5),
      i('tv', 3.5, 5.25), i('rug', 3.4, 7, 0, { w: 3.2, d: 2.4 }), i('coffee', 3.4, 6.7), i('sofa', 3.4, 8.2, 2), i('armchair', 1, 6.8, 1), i('plant', 0.6, 9.8), i('plant', 5.4, 5.4),
      i('meet', 8.8, 6.7, 1, { w: 2, d: 1, n: 2 }), i('fridge', 2.45, 0.4), i('counter', 5.4, 0.31, 0, { w: 4.4, v: 3 }), i('dining', 5.2, 2.6, 0, { w: 1.8, d: 0.8, n: 2 }), i('cooler', 8.1, 0.3), i('plant', 2.5, 4.4),
      i('pool', 10.6, 2.5, 1), i('chalk', 8.9, 0), i('plant', 12, 0.5),
    ],
  },
}
