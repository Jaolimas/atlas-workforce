import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import { randomUUID } from 'node:crypto'
import { createWriteStream, mkdirSync, openSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs'
import { extname, join, relative } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { z } from 'zod'
import { locate } from '../company/documents'
import { isPrivateHost } from '../company/policy'
import { UserError } from '../errors'
import { reachesPrivate } from '../net'
import { log } from '../logger'

/** API oficial do Higgsfield, a mesma que o openhiggsfield.ai usa. A chave vai só para este endereço. */
const API = 'https://api.higgsfield.ai', DOCS = 'https://docs.higgsfield.ai/docs', OUT = 'gerados', MAX = 1_000_000_000, WAIT = 30 * 60_000
const SEND: Record<string, string> = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.wav': 'audio/wav', '.mp4': 'video/mp4' }
const RECEIVE: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' }
const WHY: Record<number, string> = { 401: 'O Higgsfield recusou a chave. Conecte de novo em Conexões.', 403: 'Saldo insuficiente na API do Higgsfield. A pessoa precisa colocar saldo em open.higgsfield.ai.', 404: 'Modelo ou pedido não encontrado para esta conta. Confira o endereço em modelo.', 423: 'Este modelo está bloqueado no momento.', 429: 'A fila da conta está cheia. Espere um pouco e tente de novo.', 503: 'Este modelo não está disponível agora.' }

type Fetch = typeof fetch
/** A pessoa pode colar com o prefixo do cabeçalho; o resto vale como veio. */
export const cleanKey = (k: string) => k.trim().replace(/^(Authorization:\s*)?Key\s+/i, '')
class ApiError extends UserError { constructor(readonly status: number, detail: string) { super(WHY[status] ?? `O Higgsfield recusou o pedido (${status}). ${detail}`.trim()) } }

function client(key: string, f: Fetch) {
  return async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<any> => {
    // Sem redirecionamento: a chave nunca segue para outro endereço.
    const r = await f(API + path, { method, redirect: 'error', signal: AbortSignal.timeout(60_000), headers: { Authorization: `Key ${key}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) })
    const text = await r.text(); let j: any = null; try { j = JSON.parse(text) } catch { /* resposta vazia */ }
    if (!r.ok) throw new ApiError(r.status, j?.detail ? JSON.stringify(j.detail).slice(0, 1500) : '')
    return j ?? {}
  }
}
/** Confere a chave sem gastar: um pedido que não existe responde 404 quando a chave vale e 401 quando não vale. */
export async function testHiggsfield(raw: string, f: Fetch = fetch) {
  const key = cleanKey(raw); if (!/^[\x21-\x7e]+$/.test(key)) throw new UserError('A chave não pode ter espaços. Copie inteira, no formato id:segredo.')
  try { await client(key, f)('GET', `/requests/${randomUUID()}/status`) } catch (e) {
    if (e instanceof ApiError && e.status === 404) return key
    if (e instanceof ApiError && e.status === 401) throw new UserError('O Higgsfield não aceitou esta chave. Copie inteira, no formato id:segredo.')
    throw e
  }
  return key
}

const endpoint = z.string().max(200).regex(/^\/?[a-z0-9][a-z0-9._-]*(\/[a-z0-9][a-z0-9._-]*)+$/i).refine(p => !/^\/?(requests|files|estimate)\//i.test(p)).describe('Endpoint ID mostrado na página do modelo, por exemplo meta/muse-image-2.0/text-to-image')
const params = z.record(z.string(), z.unknown()).describe('Parâmetros exatamente como a página do modelo descreve')
const pause = (ms: number, s: AbortSignal) => new Promise<void>(ok => { if (s.aborted) return ok(); const t = setTimeout(done, ms); function done() { clearTimeout(t); s.removeEventListener('abort', done); ok() } s.addEventListener('abort', done, { once: true }) })

/** Links de imagem, vídeo e áudio em qualquer formato de resposta. */
export function mediaLinks(r: any): string[] {
  const one = (x: any) => (typeof x?.url === 'string' ? [x.url as string] : [])
  return [...new Set([r?.images, r?.videos, r?.audios].flatMap(l => (Array.isArray(l) ? l.flatMap(one) : [])).concat(one(r?.video), one(r?.audio)))]
}
async function save(root: string, url: string, name: string, f: Fetch, signal: AbortSignal): Promise<string> {
  const ok = (u: string) => { const x = new URL(u); return x.protocol === 'https:' && !isPrivateHost(x.hostname) }
  if (!ok(url)) throw new Error('endereço inesperado')
  if (await reachesPrivate(new URL(url).hostname)) throw new Error('endereço inesperado')
  const r = await f(url, { signal }); if (!r.ok || !r.body || (r.url && !ok(r.url))) throw new Error(`download ${r.status}`)
  const type = (r.headers.get('content-type') ?? '').split(';')[0].trim(), byName = extname(new URL(url).pathname).slice(1).toLowerCase()
  const ext = RECEIVE[type] ?? (Object.values(RECEIVE).includes(byName) ? byName : null); if (!ext) throw new Error(`tipo inesperado ${type}`)
  mkdirSync(join(root, OUT), { recursive: true })
  const base = realpathSync(root), dir = realpathSync(join(root, OUT)); if (relative(base, dir) !== OUT) throw new Error('pasta fora da empresa')
  const stem = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').trim().replace(/^\.+/, '').slice(0, 80) || 'higgsfield'
  for (let i = 1; ; i++) {
    const file = `${stem}${i > 1 ? ` (${i})` : ''}.${ext}`; let fd: number
    try { fd = openSync(join(dir, file), 'wx') } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST' && i < 1000) continue; throw e }
    let size = 0; const cap = new Transform({ transform(c, _, next) { size += c.length; next(size > MAX ? new Error('arquivo grande demais') : null, c) } })
    try { await pipeline(Readable.fromWeb(r.body as never), cap, createWriteStream('', { fd }), { signal }) } catch (e) { rmSync(join(dir, file), { force: true }); throw e }
    return `${OUT}/${file}`
  }
}

/** Ferramentas dos agentes. Gerar mostra o preço antes e nunca passa do valor combinado. */
export function higgsfieldTools(key: string, root: string | null, signal: AbortSignal, f: Fetch = fetch, step = 2000) {
  const api = client(key, f), folder = () => { if (!root) throw new UserError('A pasta da empresa não foi encontrada.'); return root }
  const docs = async (page: string) => { const r = await f(`${DOCS}/${page}.md`, { signal: AbortSignal.timeout(30_000) }); if (!r.ok) throw new UserError('Página não encontrada na documentação. Veja modelos.'); return (await r.text()).slice(0, 80_000) }
  const say = async (run: () => Promise<string>) => { try { return { content: [{ type: 'text' as const, text: await run() }] } } catch (e) { if (!(e instanceof UserError)) log('warn', 'Higgsfield falhou', e); return { isError: true, content: [{ type: 'text' as const, text: e instanceof UserError ? e.message : 'Não foi possível falar com o Higgsfield agora.' }] } } }
  const estimate = async (path: string, p: unknown) => { const v = Number((await api('POST', `/estimate/${path}`, p)).usd); if (!Number.isFinite(v)) throw new UserError('O Higgsfield não informou o preço deste pedido, então nada foi gerado.'); return v }
  const follow = async (id: string, name: string) => {
    let wait = step, last = 'queued', fails = 0
    for (const end = Date.now() + WAIT; Date.now() < end;) {
      await pause(wait, signal)
      // Interrompido: tenta cancelar o que ainda não começou, para não cobrar.
      if (signal.aborted) { if (last === 'queued') await api('POST', `/requests/${id}/cancel`).catch(() => {}); throw new UserError(`Interrompido. Pedido ${id}.`) }
      wait = Math.min(wait * 1.5, 10_000)
      let r: any; try { r = await api('GET', `/requests/${id}/status`); fails = 0 } catch (e) { if ((e instanceof ApiError && e.status < 500 && e.status !== 429) || ++fails > 8) throw e; continue }
      last = r.status
      if (last === 'completed') {
        const links = mediaLinks(r); if (!links.length) return `Pronto, mas sem arquivo de mídia. Resposta: ${JSON.stringify(r).slice(0, 2000)}`
        const out: string[] = []; for (const u of links) try { out.push(`Salvo em ${await save(folder(), u, name, f, signal)}`) } catch (e) { log('warn', 'Arquivo do Higgsfield não baixado', e); out.push(`Não foi possível baixar. O link vale por poucos dias: ${u}`) }
        return `Pronto. Pedido ${id}.\n${out.join('\n')}`
      }
      if (last === 'failed') throw new UserError(`A geração falhou e não foi cobrada. ${String(r.error ?? '').slice(0, 500)}`)
      if (last === 'nsfw') throw new UserError('O Higgsfield recusou o conteúdo pela política dele. Não foi cobrado.')
      if (last === 'canceled') throw new UserError('O pedido foi cancelado.')
    }
    return `Ainda está gerando. Use acompanhar com o pedido ${id}, sem gerar de novo.`
  }
  const name = z.string().max(80).describe('Nome do arquivo, sem extensão'), read = { annotations: { readOnlyHint: true } }
  return createSdkMcpServer({ name: 'openhiggsfield', version: '1', tools: [
    tool('modelos', 'Lista os modelos de imagem ou de vídeo do Higgsfield, com o endereço da página de cada um.', { tipo: z.enum(['imagem', 'video']) }, i => say(() => docs(`models/${i.tipo === 'imagem' ? 'image' : 'video'}-generation`)), read),
    tool('modelo', 'Lê a página oficial de um modelo: Endpoint ID, parâmetros e preço. Leia antes de gerar.', { pagina: z.string().max(200).regex(/^(models|concepts)\/[a-z0-9-]+(\/[a-z0-9-]+)*$/).describe('O que vem depois de /docs/ no link, sem .md. Exemplo: models/muse-image-2-0/text-to-image') }, i => say(() => docs(i.pagina)), read),
    tool('estimar', 'Diz quanto uma geração vai custar, em dólar, sem gerar nada.', { endpoint, parametros: params }, i => say(async () => `US$ ${await estimate(i.endpoint.replace(/^\//, ''), i.parametros)}`), read),
    tool('enviar_arquivo', 'Envia ao Higgsfield uma imagem, um WAV ou um MP4 da pasta da empresa para usar como referência e devolve o link. Quem tiver o link consegue abrir o arquivo.', { caminho: z.string().max(1000) }, i => say(async () => {
      const file = locate(folder(), i.caminho), type = SEND[extname(file).toLowerCase()]; if (!type) throw new UserError('O Higgsfield aceita JPG, PNG, WebP, GIF, WAV e MP4.')
      if (statSync(file).size > 200_000_000) throw new UserError('O arquivo passa de 200 MB.')
      const u = await api('POST', '/files/generate-upload-url', { content_type: type }); if (!/^https:/.test(u.upload_url) || !/^https:/.test(u.public_url)) throw new Error('resposta inesperada')
      const r = await f(u.upload_url, { method: 'PUT', headers: u.upload_headers ?? { 'Content-Type': type }, body: readFileSync(file), signal }); if (!r.ok) throw new Error(`envio ${r.status}`)
      return u.public_url
    })),
    tool('gerar', `Gera imagem, vídeo ou áudio, espera ficar pronto e salva em ${OUT}/. Cobra do saldo da pessoa: use estimar antes e informe o valor em custo_maximo_usd. Se passar dele, nada é gerado.`, { endpoint, parametros: params, custo_maximo_usd: z.number().positive().max(1000), nome: name }, i => say(async () => {
      const path = i.endpoint.replace(/^\//, ''); folder()
      const cost = await estimate(path, i.parametros); if (cost > i.custo_maximo_usd + 1e-9) throw new UserError(`Custaria US$ ${cost}, acima do máximo de US$ ${i.custo_maximo_usd}. Nada foi gerado.`)
      if (signal.aborted) throw new UserError('Interrompido antes de gerar.')
      // A mesma identificação na repetição garante que uma falha de rede não gere nem cobre duas vezes.
      const once = { 'Idempotency-Key': randomUUID() }, submit = () => api('POST', `/${path}`, i.parametros, once)
      const r = await submit().catch(async e => { if (e instanceof ApiError && e.status < 500) throw e; await pause(step, signal); return submit() })
      if (typeof r.request_id !== 'string' || !/^[\w-]+$/.test(r.request_id)) throw new Error('resposta sem request_id')
      return `Custo estimado: US$ ${cost}.\n${await follow(r.request_id, i.nome)}`
    })),
    tool('acompanhar', 'Espera um pedido já feito e salva o resultado. Não cobra de novo.', { pedido: z.string().regex(/^[\w-]{8,80}$/), nome: name }, i => say(() => follow(i.pedido, i.nome)), read),
  ] })
}
