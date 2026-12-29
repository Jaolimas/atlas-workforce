import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { judge } from '../core/company/policy'
import { cleanKey, higgsfieldTools, mediaLinks, testHiggsfield } from '../core/mcp/higgsfield'

const cleanup: (() => void)[] = []; afterEach(() => cleanup.splice(0).forEach(f => f()))
/** A API descrita na documentação oficial, respondendo no lugar do Higgsfield. */
function fake(o: { usd?: string; end?: any; drop?: boolean } = {}) {
  const calls: { url: string; method: string; auth: string | null; key: string | null; body: string }[] = []; let polls = 0, dropped = false
  const f = (async (u: any, i: any = {}) => {
    const url = String(u), h = new Headers(i.headers); calls.push({ url, method: i.method ?? 'GET', auth: h.get('authorization'), key: h.get('idempotency-key'), body: String(i.body ?? '') })
    const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s })
    if (url.startsWith('https://cdn.')) return new Response('imagem', { headers: { 'content-type': 'image/png' } })
    if (url.startsWith('https://storage.')) return new Response('')
    if (h.get('authorization') !== 'Key id:certa') return json({ detail: 'Invalid credentials' }, 401)
    if (url.includes('/estimate/')) return json({ usd: o.usd ?? '0.01' })
    if (url.endsWith('/files/generate-upload-url')) return json({ public_url: 'https://cdn.x.com/in.png', upload_url: 'https://storage.x.com/put', upload_headers: { 'x-amz-tagging': 'a' } })
    if (url.includes('/requests/pedido-123/status')) return json(++polls < 2 ? { status: 'in_progress' } : o.end ?? { status: 'completed', images: [{ url: 'https://cdn.x.com/a.png' }] })
    if (url.includes('/requests/')) return json({ detail: 'Not found' }, 404)
    if (o.drop && !dropped) { dropped = true; throw new TypeError('fetch failed') }
    return json({ status: 'queued', request_id: 'pedido-123' })
  }) as typeof fetch
  return { f, calls }
}
async function open(x: ReturnType<typeof fake>, key = 'id:certa') {
  const root = mkdtempSync(join(tmpdir(), 'atlas-higgs-')); cleanup.push(() => rmSync(root, { recursive: true, force: true }))
  const s = higgsfieldTools(key, root, new AbortController().signal, x.f, 1), [a, b] = InMemoryTransport.createLinkedPair(), c = new Client({ name: 't', version: '1' }); await s.instance.connect(a); await c.connect(b)
  return { root, run: async (name: string, args: Record<string, unknown>) => { const r = await c.callTool({ name, arguments: args }) as any; return { text: r.content[0].text as string, bad: r.isError === true } } }
}
const job = { endpoint: 'meta/muse-image-2.0/text-to-image', parametros: { prompt: 'x' }, custo_maximo_usd: 0.05, nome: 'capa' }

describe('Open Higgsfield', () => {
  it('confere a chave sem gerar nada', async () => {
    const x = fake(); expect(cleanKey(' Key id:certa ')).toBe('id:certa'); expect(await testHiggsfield('Key id:certa', x.f)).toBe('id:certa')
    await expect(testHiggsfield('id:errada', x.f)).rejects.toThrow('não aceitou'); expect(x.calls.every(c => c.method === 'GET')).toBe(true)
  })
  it('gera, espera e guarda o arquivo na pasta da empresa sem sobrescrever', async () => {
    const x = fake(), t = await open(x), r = await t.run('gerar', job); expect(r).toMatchObject({ bad: false }); expect(r.text).toContain('gerados/capa.png'); expect(readFileSync(join(t.root, 'gerados/capa.png'), 'utf8')).toBe('imagem')
    expect((await t.run('gerar', job)).text).toContain('gerados/capa (2).png')
  })
  it('não gera acima do valor aprovado', async () => {
    const x = fake({ usd: '0.94' }), t = await open(x), r = await t.run('gerar', job); expect(r.bad).toBe(true); expect(r.text).toContain('Nada foi gerado'); expect(x.calls.some(c => c.url.endsWith('/text-to-image') && !c.url.includes('estimate'))).toBe(false)
  })
  it('falha de rede repete com a mesma identificação, para não cobrar duas vezes', async () => {
    const x = fake({ drop: true }), t = await open(x); expect((await t.run('gerar', job)).bad).toBe(false)
    const keys = x.calls.filter(c => c.key).map(c => c.key); expect(keys).toHaveLength(2); expect(keys[0]).toBe(keys[1])
  })
  it('a chave só vai para a API oficial', async () => {
    const x = fake(), t = await open(x); writeFileSync(join(t.root, 'ref.png'), 'r'); expect((await t.run('enviar_arquivo', { caminho: 'ref.png' })).text).toBe('https://cdn.x.com/in.png'); await t.run('gerar', job); await t.run('modelo', { pagina: 'models/muse-image-2-0' })
    for (const c of x.calls) expect(!!c.auth).toBe(c.url.startsWith('https://api.higgsfield.ai/')); expect(JSON.stringify(await t.run('estimar', { endpoint: job.endpoint, parametros: {} }))).not.toContain('certa')
  })
  it('recusa arquivos de fora, caminhos da conta e conteúdo barrado', async () => {
    const t = await open(fake({ end: { status: 'nsfw' } })); expect((await t.run('enviar_arquivo', { caminho: '../segredo.png' })).bad).toBe(true); expect((await t.run('gerar', { ...job, endpoint: 'requests/abc/cancel' })).bad).toBe(true)
    expect((await t.run('gerar', job)).text).toContain('Não foi cobrado'); expect(existsSync(join(t.root, 'gerados'))).toBe(false); expect(mediaLinks({ video: { url: 'v' }, audios: [{ url: 'a' }], audio: { url: 'a' } })).toEqual(['a', 'v'])
  })
  it('não guarda arquivo de um endereço que leva para a rede local', async () => {
    const t = await open(fake({ end: { status: 'completed', images: [{ url: 'https://localtest.me/a.png' }, { url: 'https://10.0.0.1/a.png' }] } })); await t.run('gerar', job); expect(existsSync(join(t.root, 'gerados', 'capa.png'))).toBe(false)
  })
  it('gerar pergunta até a pessoa liberar, e depois só passa dentro do limite dela', () => {
    const spend = { each: 1, day: 5, today: 0 }, pay = (custo_maximo_usd: unknown, today = 0) => judge('mcp__openhiggsfield__gerar', { custo_maximo_usd }, { root: tmpdir(), rules: ['gerar:openhiggsfield'], spend: { ...spend, today }, readOnly: () => false, safeClick: () => false, autonomy: 'full' }).action
    for (const [c, d] of [[0.5, 0], [1, 4]] as const) expect(pay(c, d)).toBe('allow'); for (const [c, d] of [[1.01, 0], [1, 4.5], [1000, 0], [0, 0], [-1, 0], ['x', 0], [undefined, 0], [NaN, 0], [Infinity, 0]] as const) expect([c, d, pay(c, d)]).toEqual([c, d, 'ask'])
    const go = (t: string, autonomy: 'ask' | 'auto' | 'full', rules: string[] = []) => judge(`mcp__${t}`, {}, { root: tmpdir(), rules, readOnly: x => /estimar|show_/.test(x), safeClick: () => false, autonomy, spend }).action
    for (const m of ['ask', 'auto', 'full'] as const) { expect(go('openhiggsfield__gerar', m)).toBe('ask'); expect(go('higgsfield__generate_video', m)).toBe('ask'); expect(go('higgsfield__generate_video', m, ['gerar:higgsfield'])).toBe('ask') }
    expect(go('openhiggsfield__estimar', 'full')).toBe('allow')
    for (const t of ['publish_website', 'gpu_rent', 'meta_ads_write', 'delete_project']) expect(go(`higgsfield__${t}`, 'full', ['gerar:higgsfield'])).toBe('ask')
  })
})
