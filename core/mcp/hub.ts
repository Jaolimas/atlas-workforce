import type { McpServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { CallToolRequestSchema, ListToolsRequestSchema, type Tool } from '@modelcontextprotocol/sdk/types.js'
import { existsSync } from 'node:fs'
import type { ConnectorInfo } from '../../shared/types'
import type { AccountConnector } from '../claude/account'
import { UserError } from '../errors'
import { log, redact } from '../logger'
import type { Repository } from '../repository'
import { carrier, CATALOG, connector, type Connector } from './catalog'
import { Callback, VaultProvider, type SecretStore } from './oauth'
import { higgsfieldTools, testHiggsfield } from './higgsfield'
import { postgresTools, testPostgres } from './postgres'

interface Link { client: Client; tools: Tool[]; close: () => void }
interface Access { auth?: VaultProvider; headers?: Record<string, string> }
interface Status { state: ConnectorInfo['state']; error: string | null; detail: string | null; tools: number }
export interface Gear { servers: Record<string, McpServerConfig>; names: string[]; readOnly: Set<string>; folders: string[]; failed: string[]; close: () => void }

const HIGGSFIELD = [['modelos', true], ['modelo', true], ['estimar', true], ['acompanhar', true], ['enviar_arquivo', false], ['gerar', false]] as const
const OFF: Status = { state: 'off', error: null, detail: null, tools: 0 }
const LOGIN_WAIT = 5 * 60_000, clean = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_')
const why = (e: unknown) => (e instanceof UserError ? e.message : e instanceof UnauthorizedError || /401|unauthori[sz]ed|invalid_grant/i.test(String(e)) ? 'O serviço recusou o acesso. Conecte de novo.' : /fetch failed|ENOTFOUND|ECONN|timed? ?out|abort/i.test(String(e)) ? 'Não foi possível falar com o serviço. Verifique sua internet.' : 'O serviço não respondeu como esperado. Tente de novo; os detalhes estão no log.')

/** Um conector com endereço oficial só vale por ele: o nome é livre e pode apontar para outro lugar. */
const matches = (c: Connector, x: AccountConnector) => x.connected && (c.url ? x.config.url.split('?')[0].replace(/\/+$/, '') === c.url : x.name === c.claude)

export interface HubHost { secrets: SecretStore; openUrl: (url: string) => void; pickFolder: (title: string) => Promise<string | null>; account: () => Promise<AccountConnector[]>; fetch?: typeof fetch }

/**
 * Cliente MCP do ATLAS. As contas são da pessoa e valem para o aplicativo; cada empresa usa só as que ela ligar.
 * Os agentes recebem uma ponte dentro do processo principal: nunca veem tokens nem chaves.
 */
export class ConnectionHub {
  onChange: () => void = () => {}
  private status = new Map<string, Status>()
  private busy = new Map<string, AbortController>()
  constructor(private repo: Repository, private host: HubHost) {
    for (const [id, detail] of Object.entries(this.saved())) this.status.set(id, { ...OFF, state: 'ready', detail: detail || null })
  }
  /** Contas já conectadas. Guarda só o que não é segredo: a pasta escolhida ou vazio. */
  private saved() { return this.repo.setting<Record<string, string>>('conexoes') ?? {} }
  private save(id: string, detail: string | null) { const s = this.saved(); if (detail === null) delete s[id]; else s[id] = detail; this.repo.setSetting('conexoes', s) }
  private seen: { at: number; list: Promise<AccountConnector[]> } | null = null
  /** Perguntar à conta leva alguns segundos: para montar as ferramentas, a última resposta vale por dez minutos. */
  private account(fresh: boolean) { if (fresh || !this.seen || Date.now() - this.seen.at > 600_000) { const list = this.host.account(); this.seen = { at: Date.now(), list }; list.catch(() => { this.seen = null }) } return this.seen.list }
  private put(id: string, s: Partial<Status>) { this.status.set(id, { ...(this.status.get(id) ?? OFF), ...s }); this.onChange() }

  used(session: string): string[] { return this.repo.setting<string[]>(`conexoes:${session}`) ?? [] }
  use(session: string, id: string, on: boolean) { if (!connector(id)) throw new UserError('Conexão desconhecida.'); this.repo.setSetting(`conexoes:${session}`, [...new Set([...this.used(session).filter(x => x !== id), ...(on ? [id] : [])])]); this.onChange() }
  list(session: string): ConnectorInfo[] {
    const used = this.used(session)
    return CATALOG.map(c => {
      const s: Status = c.route === 'builtin' ? { ...OFF, state: 'ready' } : this.status.get(carrier(c).id) ?? OFF
      return { id: c.id, name: c.name, group: c.group, about: c.about, route: c.route, steps: c.steps, use: c.use ?? [], note: c.note ?? null, link: c.link ?? null, field: c.field ?? null, ...s, used: c.route === 'builtin' || used.includes(c.id) }
    })
  }
  ready(session: string, id: string) { const c = this.list(session).find(x => x.id === id); return !!c && c.used && c.state === 'ready' }

  /** Conecta e liga na empresa. A promessa termina quando a pessoa conclui, desiste ou o tempo acaba. */
  async connect(session: string, id: string, secret?: string) {
    const c = connector(id); if (!c || c.route === 'builtin') throw new UserError('Conexão desconhecida.')
    const real = carrier(c)
    if (secret === undefined && this.status.get(real.id)?.state === 'ready') { this.use(session, id, true); return }
    this.cancel(real.id)
    const abort = new AbortController(); this.busy.set(real.id, abort); this.put(real.id, { ...OFF, state: 'connecting' })
    try {
      const r = real.route === 'folder' ? await this.folder(real) : real.route === 'claude' ? await this.viaClaude(real, abort.signal) : real.route === 'key' ? await this.viaKey(real, secret) : await this.viaLogin(real, abort.signal)
      if (this.busy.get(real.id) !== abort) return
      if (!r) { this.put(real.id, OFF); return }
      this.save(real.id, r.detail ?? ''); this.put(real.id, { state: 'ready', error: null, detail: r.detail, tools: r.tools }); this.use(session, id, true)
    } catch (e) {
      if (this.busy.get(real.id) !== abort) return
      if (abort.signal.aborted) this.put(real.id, OFF); else { if (!(e instanceof UserError)) log('warn', `Conexão ${real.id} falhou`, e); this.put(real.id, { ...OFF, state: 'error', error: why(e) }) }
    } finally { if (this.busy.get(real.id) === abort) this.busy.delete(real.id) }
  }
  cancel(id: string) { const c = connector(id); if (!c) return; const a = this.busy.get(carrier(c).id); if (a) { this.busy.delete(carrier(c).id); a.abort(); this.put(carrier(c).id, OFF) } }
  /** Esquece a conta neste computador. Em serviços de terceiros, a autorização dada lá continua existindo. */
  async remove(id: string) {
    const c = connector(id); if (!c) throw new UserError('Conexão desconhecida.')
    const real = carrier(c); this.cancel(real.id); await this.host.secrets.clear(real.id); this.save(real.id, null); this.put(real.id, OFF)
  }
  stop() { for (const a of this.busy.values()) a.abort(); this.busy.clear() }

  private async folder(c: Connector) { const p = await this.host.pickFolder(c.name); return p ? { detail: p, tools: 0 } : null }
  private async viaClaude(c: Connector, signal: AbortSignal) {
    const find = async () => (await this.account(true)).find(x => matches(c, x))
    let hit = await find()
    if (!hit) {
      this.host.openUrl('https://claude.ai/settings/connectors')
      for (const end = Date.now() + LOGIN_WAIT; !hit && Date.now() < end;) { await new Promise<void>(r => { const t = setTimeout(r, 6000); signal.addEventListener('abort', () => { clearTimeout(t); r() }, { once: true }) }); if (signal.aborted) return null; hit = await find() }
      if (!hit) throw new UserError(`O ${c.name} ainda não aparece na sua conta do Claude. Conclua lá e tente de novo.`)
    }
    return { detail: null, tools: hit.tools.length }
  }
  private async viaKey(c: Connector, secret?: string) {
    if (!secret) throw new UserError('Preencha o campo para conectar.')
    if (c.id === 'postgres') { await testPostgres(secret); await this.host.secrets.set(c.id, secret); return { detail: null, tools: 1 } }
    if (c.id === 'openhiggsfield') { await this.host.secrets.set(c.id, await testHiggsfield(secret, this.host.fetch)); return { detail: null, tools: HIGGSFIELD.length } }
    if (c.id === 'github') {
      secret = secret.trim()
      if (!/^(github_pat_|gh[po]_)\w{20,}$/.test(secret)) throw new UserError('Isso não parece um token do GitHub. Ele começa com github_pat_ e precisa ser copiado inteiro.')
    }
    const l = await this.dial(c, { headers: { Authorization: `Bearer ${secret}` } }); l.close(); await this.host.secrets.set(c.id, secret)
    return { detail: null, tools: l.tools.length }
  }
  private async viaLogin(c: Connector, signal: AbortSignal) {
    const back = new Callback(), stop = () => back.close(new UserError('Conexão cancelada.')), timer = setTimeout(() => back.close(new UserError('O tempo para permitir o acesso acabou. Tente de novo.')), LOGIN_WAIT)
    signal.addEventListener('abort', stop, { once: true })
    try {
      const url = await back.listen()
      await this.host.secrets.clear(c.id) // o registro anterior vale só para a porta antiga
      const auth = new VaultProvider(this.host.secrets, c.id, url, this.host.openUrl); back.expected = auth.nonce
      const first = this.transport(c, { auth }); let l: Link
      try { l = await this.dial(c, { auth }, first) } catch (e) {
        if (!(e instanceof UnauthorizedError)) throw e
        const code = await back.code
        await first.finishAuth(code) // o mesmo transporte já sabe onde o serviço faz o login
        l = await this.dial(c, { auth })
      }
      l.close(); return { detail: null, tools: l.tools.length }
    } finally { clearTimeout(timer); signal.removeEventListener('abort', stop); back.close() }
  }

  private transport(c: Connector, o: Access) { return new StreamableHTTPClientTransport(new URL(c.url!), { authProvider: o.auth, requestInit: { headers: o.headers }, fetch: this.host.fetch }) }
  private async dial(c: Connector, o: Access, transport = this.transport(c, o)): Promise<Link> {
    const client = new Client({ name: 'ATLAS', version: '1' })
    client.onerror = e => { if (!/abort/i.test(e.message)) log('warn', `Conexão ${c.id}`, redact(e.message)) }
    await client.connect(transport, { timeout: 30_000 })
    const tools: Tool[] = []; let cursor: string | undefined
    do { const p = await client.listTools({ cursor }, { timeout: 30_000 }); tools.push(...p.tools); cursor = p.nextCursor } while (cursor && tools.length < 300)
    return { client, tools, close: () => void client.close().catch(() => {}) }
  }

  /** Monta as ferramentas das conexões ligadas nesta empresa. Uma que falhe é avisada, sem parar as outras. */
  async gear(session: string, root: string | null = null): Promise<Gear> {
    const stop = new AbortController()
    const g: Gear = { servers: {}, names: [], readOnly: new Set(), folders: [], failed: [], close: () => {} }, open: Link[] = []
    const all = [...new Set(this.used(session).map(id => connector(id)).filter(c => !!c).map(c => carrier(c)))].filter(c => this.status.get(c.id)?.state === 'ready')
    const add = (id: string, tools: { name: string; read: boolean }[]) => { for (const t of tools) { const n = `mcp__${id}__${clean(t.name)}`; g.names.push(n); if (t.read) g.readOnly.add(n) } }
    const account = all.some(c => c.route === 'claude') ? this.account(false).catch(() => [] as AccountConnector[]) : Promise.resolve([])
    await Promise.all(all.map(async c => {
      try {
        if (c.route === 'folder') { const p = this.saved()[c.id]; if (p && existsSync(p)) g.folders.push(p); else throw new UserError('A pasta não existe mais.') }
        else if (c.route === 'claude') { const hit = (await account).find(x => matches(c, x)); if (!hit) throw new UserError(`O ${c.name} não está mais conectado na sua conta do Claude.`); g.servers[c.id] = hit.config as unknown as McpServerConfig; add(c.id, hit.tools.map(t => ({ name: t.name, read: t.readOnly }))) }
        else {
          const secret = c.route === 'key' ? await this.host.secrets.get(c.id) : null
          if (c.route === 'key' && !secret) throw new UserError('A chave não está mais disponível. Conecte de novo.')
          if (c.id === 'postgres') { g.servers[c.id] = postgresTools(secret!); add(c.id, [{ name: 'consultar', read: true }]); return }
          if (c.id === 'openhiggsfield') { g.servers[c.id] = higgsfieldTools(secret!, root, stop.signal, this.host.fetch); add(c.id, HIGGSFIELD.map(([name, read]) => ({ name, read }))); return }
          const l = await this.dial(c, secret ? { headers: { Authorization: `Bearer ${secret}` } } : { auth: new VaultProvider(this.host.secrets, c.id, 'http://127.0.0.1/callback', null) })
          open.push(l); g.servers[c.id] = bridge(c.id, l) as unknown as McpServerConfig; add(c.id, l.tools.map(t => ({ name: t.name, read: t.annotations?.readOnlyHint === true })))
        }
      } catch (e) { if (!(e instanceof UserError)) log('warn', `Conexão ${c.id} indisponível`, e); g.failed.push(c.name); this.put(c.id, { state: 'error', error: why(e) }) }
    }))
    g.close = () => { stop.abort(); for (const l of open) l.close() }
    return g
  }
}

/** Repassa as ferramentas de um serviço conectado, sem repassar a credencial. */
function bridge(name: string, l: Link) {
  const s = new Server({ name, version: '1' }, { capabilities: { tools: {} } })
  s.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: l.tools.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) }))
  s.setRequestHandler(CallToolRequestSchema, async r => (await l.client.callTool({ name: r.params.name, arguments: r.params.arguments }, undefined, { timeout: 180_000 })) as never)
  return { type: 'sdk' as const, name, instance: s }
}
