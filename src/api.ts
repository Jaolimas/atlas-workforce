import type { AtlasApi, AtlasEvents } from '../shared/ipc'

declare global { interface Window { atlas: AtlasApi & { on<K extends keyof AtlasEvents>(name: K, fn: (v: AtlasEvents[K]) => void): () => void } } }
export const api = window.atlas
export const message = (e: unknown) => (e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
