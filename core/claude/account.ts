import { spawn, type ChildProcess } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { McpClaudeAIProxyServerConfig } from '@anthropic-ai/claude-agent-sdk'
import { z } from 'zod'
import type { ClaudeAccountInfo, PlanLimit } from '../../shared/types'
import { log } from '../logger'
import { UserError } from '../errors'
import { planLimits } from './usage'

const EXE = process.platform === 'win32' ? 'claude.exe' : 'claude'
const versions = (root: string): string[] => {
  try { return readdirSync(root).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).map(v => join(root, v, EXE)) } catch { return [] }
}
/** Procura o Claude Code oficial já instalado pela pessoa. O ATLAS não traz nem altera esse programa. */
export function findClaude(): string | null {
  const roaming = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming'), pkg = join('node_modules', '@anthropic-ai', 'claude-code')
  return [
    join(homedir(), '.local', 'bin', EXE), ...(process.env.PATH ?? '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean).map(d => join(d, EXE)),
    join(roaming, 'npm', pkg, 'bin', EXE), join(roaming, 'npm', pkg, 'cli.js'), ...versions(join(roaming, 'Claude', 'claude-code')),
  ].find(p => existsSync(p)) ?? null
}
/** Credenciais e ajustes de outras sessões não podem vazar para as chamadas do ATLAS, nem trocar a conta usada. */
export const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([k, v]) => v !== undefined && !/^(CLAUDE|ANTHROPIC|ELECTRON_|NODE_OPTIONS)/i.test(k))) as Record<string, string>

export interface PlainTool { name: string; description: string; inputSchema: z.ZodObject; run: (i: any) => Promise<string> }
/** Conector que a pessoa já autorizou na própria conta do Claude. O ATLAS recebe só o endereço dele, nunca a credencial. */
export interface AccountConnector { name: string; connected: boolean; config: McpClaudeAIProxyServerConfig; tools: { name: string; readOnly: boolean }[] }
interface Ask { system: string; prompt: string; model: string; effort: 'low' | 'medium'; signal: AbortSignal }

/**
 * Fala com o Claude pelo Claude Code oficial da pessoa. O login acontece no navegador, na página da Anthropic,
 * e quem guarda a credencial é o próprio Claude Code: o ATLAS nunca a lê, recebe ou grava.
 */
export class ClaudeAccount {
  private children = new Set<ChildProcess>()
  private signing: ChildProcess | null = null
  constructor(private dir: string, private find: () => string | null = findClaude) {}

  exe() { const e = this.find(); if (!e) throw new UserError('O Claude Code não foi encontrado neste computador. Instale-o e tente de novo.'); return e }
  private run(args: string[]) {
    mkdirSync(this.dir, { recursive: true })
    const exe = this.exe(), js = /\.[cm]?js$/.test(exe)
    const p = spawn(js ? 'node' : exe, js ? [exe, ...args] : args, { cwd: this.dir, env: cleanEnv(), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    this.children.add(p); p.once('close', () => this.children.delete(p)); p.once('error', () => this.children.delete(p))
    return p
  }
  async info(): Promise<ClaudeAccountInfo> {
    if (!this.find()) return { installed: false, loggedIn: false, plan: null }
    const out = await new Promise<string>(done => {
      const p = this.run(['auth', 'status', '--json']); let b = ''
      const t = setTimeout(() => p.kill(), 30_000)
      p.stdout!.on('data', d => (b += d)); p.once('close', () => { clearTimeout(t); done(b) }); p.once('error', () => { clearTimeout(t); done('') })
    })
    // Só o necessário sai daqui: e-mail e organização são descartados.
    try { const j = JSON.parse(out.slice(out.indexOf('{'))); return { installed: true, loggedIn: j.loggedIn === true, plan: typeof j.subscriptionType === 'string' ? j.subscriptionType : null } } catch { return { installed: true, loggedIn: false, plan: null } }
  }
  /** Abre o login oficial do Claude Code e espera a pessoa concluir no navegador. */
  async login(onUrl: (url: string) => void): Promise<ClaudeAccountInfo> {
    this.cancelLogin()
    const p = (this.signing = this.run(['auth', 'login', '--claudeai'])); let b = '', sent = false
    const read = (d: Buffer) => {
      b = (b + d).slice(-8000)
      const url = /https:\/\/(?:[a-z0-9-]+\.)*(?:claude\.ai|claude\.com|anthropic\.com)\/[^\s\u001b]+(?=[\s\u001b])/.exec(b)?.[0]
      if (url && !sent) { sent = true; onUrl(url) }
    }
    p.stdout!.on('data', read); p.stderr!.on('data', read)
    const t = setTimeout(() => p.kill(), 600_000)
    await new Promise<void>(done => { p.once('close', () => done()); p.once('error', () => done()) })
    clearTimeout(t); if (this.signing === p) this.signing = null
    return this.info()
  }
  cancelLogin() { this.signing?.kill(); this.signing = null }
  stop() { for (const p of this.children) p.kill() }

  /** Opções comuns: sem ferramentas do Claude Code, sem ler configurações, hooks ou projetos, e sem gravar sessão. */
  private options(o: Ask) {
    mkdirSync(this.dir, { recursive: true })
    const abortController = new AbortController()
    if (o.signal.aborted) abortController.abort(); else o.signal.addEventListener('abort', () => abortController.abort(), { once: true })
    return {
      abortController, pathToClaudeCodeExecutable: this.exe(), cwd: this.dir, env: cleanEnv(), model: o.model, effort: o.effort, systemPrompt: o.system,
      tools: [], settingSources: [], strictMcpConfig: true, persistSession: false, permissionMode: 'dontAsk' as const,
    }
  }
  /** Lista os conectores da conta. Não envia nenhum pedido ao modelo, então não gasta o plano. */
  async connectors(): Promise<AccountConnector[]> {
    const { query } = await import('@anthropic-ai/claude-agent-sdk'); mkdirSync(this.dir, { recursive: true })
    let end = () => {}; const idle = new Promise<void>(r => { end = r }), abortController = new AbortController()
    const q = query({ prompt: (async function* () { await idle })(), options: { abortController, pathToClaudeCodeExecutable: this.exe(), cwd: this.dir, env: cleanEnv(), settingSources: [], persistSession: false } })
    void (async () => { try { for await (const _ of q) { /* nada é pedido */ } } catch { /* encerrada abaixo */ } })()
    try {
      let list = await q.mcpServerStatus()
      for (const stop = Date.now() + 25_000; Date.now() < stop && (!list.length || list.some(s => s.status === 'pending')); list = await q.mcpServerStatus()) { if (!list.length && Date.now() > stop - 17_000) break; await new Promise(r => setTimeout(r, 600)) }
      return list.flatMap(s => (s.scope === 'claudeai' && s.config && 'type' in s.config && s.config.type === 'claudeai-proxy' ? [{ name: s.name.replace(/^claude\.ai /, ''), connected: s.status === 'connected', config: s.config, tools: (s.tools ?? []).map(t => ({ name: t.name, readOnly: t.annotations?.readOnly === true })) }] : []))
    } finally { end(); abortController.abort() }
  }
  /** Pergunta ao Claude Code os limites do plano, os mesmos do comando /usage. Não envia nada ao modelo, então não gasta o plano. */
  async limits(): Promise<PlanLimit[]> {
    const { query } = await import('@anthropic-ai/claude-agent-sdk'); mkdirSync(this.dir, { recursive: true })
    let end = () => {}; const idle = new Promise<void>(r => { end = r }), abortController = new AbortController()
    const q = query({ prompt: (async function* () { await idle })(), options: { abortController, pathToClaudeCodeExecutable: this.exe(), cwd: this.dir, env: cleanEnv(), tools: [], settingSources: [], strictMcpConfig: true, persistSession: false } })
    void (async () => { try { for await (const _ of q) { /* nada é pedido */ } } catch { /* encerrada abaixo */ } })()
    let t: ReturnType<typeof setTimeout> | undefined
    try {
      const ask = q.usage_EXPERIMENTAL_MAY_CHANGE_DO_NOT_RELY_ON_THIS_API_YET({ skipBehaviors: true }), late = new Promise<never>((_, no) => { t = setTimeout(() => no(new Error('sem resposta')), 20_000) })
      return planLimits((await Promise.race([ask, late])).rate_limits)
    } finally { clearTimeout(t); end(); abortController.abort() }
  }
  async structured<T>(o: Ask & { schema: z.ZodType<T> }): Promise<T> {
    const { query } = await import('@anthropic-ai/claude-agent-sdk')
    const { $schema: _omit, ...schema } = z.toJSONSchema(o.schema) as Record<string, unknown>
    try {
      for await (const m of query({ prompt: o.prompt, options: { ...this.options(o), outputFormat: { type: 'json_schema', schema } } })) {
        if (m.type === 'assistant' && m.error) throw new AccountError(m.error)
        if (m.type === 'result') { if (m.subtype !== 'success' || m.is_error) throw new AccountError('result' in m ? String(m.result) : m.subtype); return o.schema.parse(m.structured_output) }
      }
    } catch (e) { throw o.signal.aborted ? new UserError('Pedido interrompido.') : e }
    throw new AccountError('sem resposta')
  }
  async stream(o: Ask & { tools: PlainTool[]; onText: (t: string) => void; onBlock: () => void; onTool: (name: string) => void }) {
    const { query, tool, createSdkMcpServer } = await import('@anthropic-ai/claude-agent-sdk')
    const server = createSdkMcpServer({ name: 'atlas', version: '1', tools: o.tools.map(t => tool(t.name, t.description, t.inputSchema.shape, async i => { try { return { content: [{ type: 'text' as const, text: await t.run(i) }] } } catch (e) { return { isError: true, content: [{ type: 'text' as const, text: e instanceof Error ? e.message : 'Falhou.' }] } } })) })
    for await (const m of query({ prompt: o.prompt, options: { ...this.options(o), mcpServers: { atlas: server }, allowedTools: o.tools.map(t => `mcp__atlas__${t.name}`), maxTurns: 12, includePartialMessages: true } })) {
      if (m.type === 'stream_event') {
        const e = m.event
        if (e.type === 'content_block_start' && e.content_block.type === 'tool_use') o.onTool(e.content_block.name.replace('mcp__atlas__', ''))
        if (e.type === 'content_block_start' && e.content_block.type === 'text') o.onBlock()
        if (e.type === 'content_block_delta' && e.delta.type === 'text_delta') o.onText(e.delta.text)
      } else if (m.type === 'assistant' && m.error) throw new AccountError(m.error)
      else if (m.type === 'result' && (m.subtype !== 'success' || m.is_error)) throw new AccountError('result' in m ? String(m.result) : m.subtype)
    }
  }
}

/** Falha vinda do Claude Code, traduzida para a pessoa. */
export class AccountError extends Error {
  readonly loggedOut: boolean
  constructor(readonly reason: string) { super(reason); this.loggedOut = /authentication_failed|logged|log in|\/login|401/i.test(reason) }
}
export function explainAccount(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  log('warn', 'Falha ao falar com o Claude Code', m.slice(0, 500))
  if (e instanceof AccountError && e.loggedOut) return 'O login do Claude expirou. Conecte de novo.'
  if (/rate_limit|limit/i.test(m) && !/max_/.test(m)) { const h = /resets?\s+(?:at\s+)?([^.\n·]{2,40})/i.exec(m)?.[1]; return `Você atingiu o limite de uso do seu plano do Claude.${h ? ` Ele volta em: ${h.trim()}.` : ' Espere ele renovar e tente de novo.'}` }
  if (/overloaded|529|server_error/i.test(m)) return 'O Claude está sobrecarregado agora. Tente de novo em instantes.'
  if (/billing|on_hold|oauth_org|verification/i.test(m)) return 'O Claude recusou esta conta. Confira a situação dela em claude.ai.'
  if (/model_not_found/i.test(m)) return 'Este modelo não está disponível no seu plano. Escolha outro nas configurações.'
  if (/ENOTFOUND|ECONN|network|fetch failed/i.test(m)) return 'Não foi possível falar com o Claude. Verifique sua internet.'
  return 'O Claude não conseguiu responder. Tente de novo; os detalhes estão no log.'
}
