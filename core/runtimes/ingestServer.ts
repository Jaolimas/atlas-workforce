import { timingSafeEqual } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import { z } from 'zod'
import { EVENT_TYPES } from '../../shared/events'
import { log } from '../logger'

export const externalEvent = z.object({
  id: z.string().min(1).max(200), timestamp: z.number().int().positive().optional(), agentKey: z.string().min(1).max(256), type: z.enum(EVENT_TYPES),
  payload: z.object({ title: z.string().max(400), tool: z.string().max(200), detail: z.string().max(1000), result: z.string().max(2000), taskId: z.string().max(200), approvalId: z.string().max(200), durationMs: z.number().nonnegative(), runId: z.string().max(200) }).partial().default({}),
})
export type ExternalEvent = z.infer<typeof externalEvent>

export interface IngestHandlers {
  /** Resolve o token para a sessão dona dele, ou null. */
  sessions: () => { id: string; token: string }[]
  /** Uma promessa mantém a conexão aberta até haver decisão; `null` responde sem corpo, isto é, sem interferir. */
  hook: (sessionId: string, body: unknown, closed: Promise<void>) => Promise<object | null> | null
  events: (sessionId: string, events: ExternalEvent[]) => void
}
const MAX_BODY = 8_000_000
const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }

/** Porta de entrada local de eventos. Só escuta em 127.0.0.1 e só recebe: a única resposta com conteúdo é a decisão da pessoa sobre um pedido de aprovação. */
export class IngestServer {
  private server: Server | null = null
  port = 0
  constructor(private h: IngestHandlers) {}

  async listen(preferred: number): Promise<number> {
    for (let p = preferred; p < preferred + 10; p++) {
      try { await this.tryListen(p); this.port = p; return p } catch (e: any) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e }
    }
    throw new Error('Nenhuma porta local livre para receber eventos.')
  }
  close() { this.server?.close(); this.server?.closeAllConnections() }

  private tryListen(port: number) {
    return new Promise<void>((ok, fail) => {
      const s = createServer((req, res) => {
        const end = (code: number) => { if (!res.headersSent) { res.writeHead(code, { connection: 'close' }); res.end() } }
        // Navegadores sempre mandam Origin; agentes locais não. Host fixo barra DNS rebinding.
        if (req.method !== 'POST' || req.headers.origin || !/^(127\.0\.0\.1|localhost):\d+$/.test(req.headers.host ?? '')) { req.resume(); return end(403) }
        const m = /^\/(hooks|v1)\/([\w-]{20,64})(\/events)?$/.exec(req.url ?? '')
        const owner = m && this.h.sessions().find(x => same(x.token, m[2]))
        if (!m || !owner || (m[1] === 'v1') !== !!m[3]) { req.resume(); return end(404) }
        const chunks: Buffer[] = []; let size = 0
        req.on('data', (c: Buffer) => { size += c.length; if (size > MAX_BODY) { chunks.length = 0; end(413); req.destroy() } else chunks.push(c) })
        req.on('error', () => {})
        req.on('end', () => {
          try {
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'))
            if (m[1] === 'hooks') {
              const wait = this.h.hook(owner.id, body, new Promise(r => res.once('close', () => { if (!res.writableEnded) r() })))
              if (!wait) return end(204)
              void wait.then(d => { if (!d) return end(204); if (!res.headersSent && !res.destroyed) { res.writeHead(200, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify(d)) } })
              return
            }
            this.h.events(owner.id, z.array(externalEvent).min(1).max(500).parse(Array.isArray(body) ? body : [body]))
            end(204)
          } catch (e) { log('warn', 'Evento recusado', e instanceof z.ZodError ? e.issues[0]?.message : e); end(400) }
        })
      })
      s.once('error', fail)
      s.listen(port, '127.0.0.1', () => { s.off('error', fail); s.on('error', e => log('error', 'Servidor de eventos', e)); this.server = s; ok() })
    })
  }
}
