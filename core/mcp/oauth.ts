import { randomBytes } from 'node:crypto'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import type { OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js'
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from '@modelcontextprotocol/sdk/shared/auth.js'
import { UserError } from '../errors'

/** Cofre do sistema operacional, implementado no processo principal. */
export interface SecretStore { get(name: string): Promise<string | null>; set(name: string, value: string): Promise<void>; clear(name: string): Promise<void> }
interface Saved { client?: OAuthClientInformationMixed; tokens?: OAuthTokens }

/** Login oficial do MCP (OAuth com PKCE e registro dinâmico). Os tokens só existem cifrados no cofre e no processo principal. */
export class VaultProvider implements OAuthClientProvider {
  private verifier = ''
  readonly nonce = randomBytes(24).toString('base64url')
  constructor(private store: SecretStore, private name: string, readonly redirectUrl: string, private open: ((url: string) => void) | null) {}
  get clientMetadata(): OAuthClientMetadata { return { client_name: 'ATLAS', redirect_uris: [this.redirectUrl], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' } }
  private async read(): Promise<Saved> { try { return JSON.parse((await this.store.get(this.name)) ?? '{}') } catch { return {} } }
  private async save(p: Saved) { await this.store.set(this.name, JSON.stringify({ ...(await this.read()), ...p })) }
  state() { return this.nonce }
  async clientInformation() { return (await this.read()).client }
  async saveClientInformation(client: OAuthClientInformationMixed) { await this.save({ client }) }
  async tokens() { return (await this.read()).tokens }
  async saveTokens(tokens: OAuthTokens) { await this.save({ tokens }) }
  redirectToAuthorization(u: URL) {
    // Sem uma pessoa esperando, uma credencial vencida vira erro, nunca uma janela inesperada.
    if (!this.open) throw new UserError('O acesso venceu. Conecte de novo.')
    if (u.protocol !== 'https:' && !/^(127\.0\.0\.1|localhost)$/.test(u.hostname)) throw new UserError('O serviço devolveu um endereço de login inseguro.')
    this.open(u.href)
  }
  saveCodeVerifier(v: string) { this.verifier = v }
  codeVerifier() { return this.verifier }
  async invalidateCredentials(scope: 'all' | 'client' | 'tokens' | 'verifier' | 'discovery') {
    if (scope === 'all') await this.store.clear(this.name)
    else if (scope === 'client') await this.save({ client: undefined })
    else if (scope === 'tokens') await this.save({ tokens: undefined })
  }
}

const page = (t: string, p: string) => `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>ATLAS</title><body style="font:17px system-ui;background:#14161a;color:#ece9e3;display:grid;place-content:center;height:100vh;margin:0;text-align:center"><h1 style="font-weight:500">${t}</h1><p>${p}</p></body></html>`
/** Recebe a volta do navegador só neste computador, uma única vez, e confere se é a mesma tentativa. */
export class Callback {
  private server: Server | null = null
  private settle: { ok: (code: string) => void; no: (e: Error) => void } | null = null
  readonly code = new Promise<string>((ok, no) => { this.settle = { ok, no } })
  constructor() { this.code.catch(() => {}) }
  async listen(): Promise<string> {
    this.server = createServer((q, r) => {
      const u = new URL(q.url ?? '/', 'http://127.0.0.1'); r.setHeader('content-type', 'text/html; charset=utf-8'); r.setHeader('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'")
      if (u.pathname !== '/callback' || q.method !== 'GET') { r.statusCode = 404; r.end(); return }
      if (!this.expected || u.searchParams.get('state') !== this.expected) { r.statusCode = 400; r.end(page('Este link não vale', 'Volte ao ATLAS e tente conectar de novo.')); return }
      const code = u.searchParams.get('code')
      r.end(code ? page('Tudo certo', 'Pode fechar esta aba e voltar ao ATLAS.') : page('Acesso não permitido', 'Volte ao ATLAS para tentar de novo.'))
      if (code) this.settle!.ok(code); else this.settle!.no(new UserError('O acesso não foi permitido no navegador.'))
    })
    await new Promise<void>((ok, no) => { this.server!.once('error', no); this.server!.listen(0, '127.0.0.1', ok) })
    return `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/callback`
  }
  expected = ''
  close(e?: Error) { if (e) this.settle!.no(e); this.server?.close(); this.server?.closeAllConnections(); this.server = null }
}
