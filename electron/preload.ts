import { contextBridge, ipcRenderer } from 'electron'
import { CHANNELS, type AtlasEvents, type IpcResult } from '../shared/ipc'

const api = Object.fromEntries(CHANNELS.map(c => [c, async (...args: unknown[]) => {
  const r = (await ipcRenderer.invoke(`atlas:${c}`, args)) as IpcResult<unknown>
  if (!r.ok) throw new Error(r.error)
  return r.value
}]))
const EVENTS = ['update', 'sessions', 'chat', 'proposal', 'loginUrl', 'claude', 'updater', 'cards', 'work', 'browser', 'connections'] as const
contextBridge.exposeInMainWorld('atlas', {
  ...api,
  on: <K extends keyof AtlasEvents>(name: K, fn: (v: AtlasEvents[K]) => void) => {
    if (!EVENTS.includes(name)) throw new Error('Evento desconhecido')
    const h = (_: unknown, v: AtlasEvents[K]) => fn(v)
    ipcRenderer.on(`atlas:on:${name}`, h)
    return () => { ipcRenderer.off(`atlas:on:${name}`, h) }
  },
})
