import { afterEach, describe, expect, it } from 'vitest'
import { createServer, type Server } from 'node:http'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ChatService, type KeyStore } from '../core/chat/chat'
import { setHooks } from '../core/runtimes/claudeRuntime'
import { translateMessages } from '../core/runtimes/claudeTranslate'
import type { LiveUpdate } from '../shared/events'
import type { ChatDelta } from '../shared/types'
import { agentMd, demo, editOf, files, makeService, tmp, until } from './helpers'

const cleanup: (() => void)[] = []
afterEach(() => { for (const f of cleanup.splice(0)) f() })
async function claudeCompany() {
  const m = makeService(); cleanup.push(() => m.svc.stop()); await m.svc.start()
  const project = files(tmp(), { '.claude/agents/redator.md': agentMd('redator') })
  const id = m.svc.createDraft(), s = m.svc.commit(id, editOf(m.svc.proposeFromProject(id, project, false)), null)
  const url = m.svc.endpoint(id).replace('/v1/', '/hooks/').replace('/events', '')
  const post = (body: object, headers = {}) => fetch(url, { method: 'POST', body: JSON.stringify(body), headers })
  const agent = (key: string) => s.agents.find(a => a.key === key)!
  const state = (key: string) => m.svc.snapshot(id).status.find(x => x.agentId === agent(key).id)!
  return { ...m, id, project, url, post, agent, state }
}

describe('hooks do Claude Code', () => {
  it('percorre pedido, delegação, aprovação, conclusão e erro com estados reais', async () => {
    const c = await claudeCompany(), base = { session_id: 's1', prompt_id: 'p1' }, sub = { ...base, agent_id: 'a1', agent_type: 'redator' }
    expect((await c.post({ ...base, hook_event_name: 'UserPromptSubmit', prompt: 'Escreva o artigo' })).status).toBe(204)
    expect(c.state('claude:main')).toMatchObject({ state: 'working', task: 'Escreva o artigo' })
    await c.post({ ...base, hook_event_name: 'PreToolUse', tool_name: 'Agent', tool_use_id: 'u1', tool_input: { subagent_type: 'redator', description: 'Rascunhar' } })
    expect(c.state('claude:main').state).toBe('waiting')
    await c.post({ ...sub, hook_event_name: 'SubagentStart' })
    expect(c.state('redator')).toMatchObject({ state: 'working', task: 'Rascunhar' })
    await c.post({ ...sub, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_use_id: 'u2', tool_input: { command: 'curl -H "Authorization: Bearer segredo123"' } })
    const asked = c.post({ ...sub, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'curl -H "Authorization: Bearer segredo123"' } })
    await until(() => c.state('redator').state === 'waiting')
    expect(c.svc.metrics(c.id).approvalsPending).toBe(1)
    await c.post({ ...sub, hook_event_name: 'PostToolUse', tool_name: 'Bash', tool_use_id: 'u2', tool_input: {}, tool_response: 'x' })
    expect(c.svc.metrics(c.id).approvalsPending).toBe(0)
    expect((await asked).status).toBe(204) // respondido na janela do Claude Code: o ATLAS sai sem decidir
    expect(c.state('redator').state).toBe('working')
    await c.post({ ...sub, hook_event_name: 'SubagentStop', last_assistant_message: 'Rascunho pronto' })
    expect(c.state('redator').state).toBe('idle')
    expect(c.svc.tasks(c.id, c.agent('redator').id)[0]).toMatchObject({ status: 'completed', result: 'Rascunho pronto' })
    await c.post({ ...base, hook_event_name: 'StopFailure', error: 'rate_limit' })
    expect(c.state('claude:main')).toMatchObject({ state: 'error', task: 'rate_limit' })
    expect(JSON.stringify(c.svc.events(c.id, {}).items)).not.toContain('segredo123')
  })
  it('agrega execuções paralelas do mesmo agente', async () => {
    const c = await claudeCompany(), run = (n: string, e: string) => c.post({ session_id: 's', agent_id: n, agent_type: 'redator', hook_event_name: e })
    await run('1', 'SubagentStart'); await run('2', 'SubagentStart'); await run('1', 'SubagentStop')
    expect(c.state('redator').state).toBe('working')
    await run('2', 'SubagentStop')
    expect(c.state('redator').state).toBe('idle')
  })
  it('registra agentes desconhecidos sem criá-los', async () => {
    const c = await claudeCompany()
    await c.post({ session_id: 's', agent_id: 'z', agent_type: 'Explore', hook_event_name: 'SubagentStart' })
    expect(c.svc.snapshot(c.id).agents).toHaveLength(2)
    expect(c.svc.events(c.id, {}).items[0]).toMatchObject({ agentId: null, payload: { agentLabel: 'Explore' } })
  })
  it('recusa navegador, token errado, GET e corpo inválido', async () => {
    const c = await claudeCompany()
    expect((await c.post({}, { Origin: 'https://mal.example' })).status).toBe(403)
    expect((await fetch(c.url)).status).toBe(403)
    expect((await fetch(c.url.slice(0, -4) + 'aaaa', { method: 'POST', body: '{}' })).status).toBe(404)
    expect((await fetch(c.svc.endpoint(c.id), { method: 'POST', body: '{"type":"agent.delete"}' })).status).toBe(400)
  })
  it('aceita eventos padronizados de outros runtimes e ignora reentrega', async () => {
    const c = await claudeCompany(), body = JSON.stringify({ id: 'x1', agentKey: 'redator', type: 'task.running', payload: { taskId: 't', title: 'Externa' } })
    for (let i = 0; i < 3; i++) expect((await fetch(c.svc.endpoint(c.id), { method: 'POST', body })).status).toBe(204)
    expect(c.svc.events(c.id, {}).total).toBe(1)
  })
  it('liga e desliga hooks preservando a configuração do projeto', () => {
    const p = files(tmp(), { '.claude/settings.local.json': JSON.stringify({ model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'eu' }] }] } }) }), f = join(p, '.claude/settings.local.json'), before = JSON.parse(readFileSync(f, 'utf8'))
    setHooks(p, 'http://127.0.0.1:47821/hooks/abc'); setHooks(p, 'http://127.0.0.1:47822/hooks/abc')
    const on = JSON.parse(readFileSync(f, 'utf8'))
    expect(on.hooks.Stop).toHaveLength(2); expect(on.hooks.PreToolUse).toHaveLength(1)
    setHooks(p, null)
    expect(JSON.parse(readFileSync(f, 'utf8'))).toEqual(before)
  })
})

describe('histórico', () => {
  it('converte mensagens do SDK em tarefas', () => {
    const r = translateMessages([
      { type: 'user', uuid: '1', timestamp: '2026-01-01T00:00:00Z', message: { content: 'Faça X' } },
      { type: 'assistant', uuid: '2', message: { content: [{ type: 'tool_use', id: 'k', name: 'Read', input: { file_path: 'C:/a/b.ts' } }], stop_reason: 'tool_use' } },
      { type: 'user', uuid: '3', message: { content: [{ type: 'tool_result', tool_use_id: 'k', is_error: true }] } },
      { type: 'assistant', uuid: '4', message: { content: [{ type: 'text', text: 'Pronto' }], stop_reason: 'end_turn' } },
    ], { agentKey: 'claude:main', runId: 's', fallbackTime: 5, historical: true })
    expect(r.events.map(e => e.type)).toEqual(['task.running', 'tool.started', 'tool.failed', 'task.completed'])
    expect(r.events[1].payload.detail).toBe('b.ts'); expect(r.openTask).toBeNull()
  })
  it('eventos históricos não mudam o estado atual', () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); const s = demo(svc)
    svc.ingest(s.session.id, 'x', [{ id: 'h', timestamp: 5, agentKey: s.agents[0].key, type: 'task.running', payload: { title: 'velha' }, historical: true }])
    expect(svc.metrics(s.session.id).working).toBe(0)
  })
  it('pagina e filtra milhares de eventos sem repetir nem pular', () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); const s = demo(svc), id = s.session.id
    svc.ingest(id, 'x', Array.from({ length: 5000 }, (_, i) => ({ id: `e${i}`, timestamp: 1000 + Math.floor(i / 7), agentKey: s.agents[i % 110].key, type: i % 10 ? 'tool.completed' as const : 'tool.failed' as const, payload: {} })))
    const seen = new Set<string>(); let cursor: string | undefined, pages = 0
    do { const p = svc.events(id, { limit: 200, cursor }); p.items.forEach(e => seen.add(e.id)); cursor = p.nextCursor ?? undefined; pages++ } while (cursor)
    expect([seen.size, pages]).toEqual([5000, 25])
    expect(svc.events(id, { outcome: 'error' }).total).toBe(500)
    const d = s.departments[2], n = s.agents.filter(a => a.departmentId === d.id).length
    expect(svc.events(id, { departmentId: d.id }).total).toBeGreaterThan(n * 40)
  })
  it('envia atualizações granulares', async () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); await svc.start()
    const s = demo(svc), got: LiveUpdate[] = []; await new Promise(r => setTimeout(r, 200)); svc.onUpdate = u => got.push(u)
    svc.ingest(s.session.id, 'x', [{ id: 'q', timestamp: Date.now(), agentKey: s.agents[5].key, type: 'task.running', payload: { title: 'T' } }])
    await new Promise(r => setTimeout(r, 250))
    expect(got.flatMap(u => u.status).find(x => x.agentId === s.agents[5].id)?.state).toBe('working')
    expect(got[0].status.length).toBeLessThan(110)
  })
})

// API simulada: verifica o nosso laço de chat, não o modelo.
function fakeApi(script: ((body: any) => any[])[]): Promise<{ url: string; bodies: any[]; server: Server }> {
  const bodies: any[] = []
  const server = createServer((req, res) => {
    let raw = ''; req.on('data', c => (raw += c)); req.on('end', () => {
      if (req.headers.authorization !== 'Bearer sk-ant-teste-valida-000') { res.writeHead(401, { 'content-type': 'application/json' }); return res.end('{"type":"error","error":{"type":"authentication_error","message":"x"}}') }
      if (req.method === 'GET') { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"data":[],"has_more":false}') }
      const body = JSON.parse(raw); bodies.push(body)
      const blocks = script[Math.min(bodies.length - 1, script.length - 1)](body)
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const send = (type: string, d: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`)
      send('message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
      blocks.forEach((b, index) => {
        send('content_block_start', { index, content_block: b.type === 'text' ? { type: 'text', text: '' } : { type: 'tool_use', id: `tu${index}`, name: b.name, input: {} } })
        send('content_block_delta', { index, delta: b.type === 'text' ? { type: 'text_delta', text: b.text } : { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } })
        send('content_block_stop', { index })
      })
      send('message_delta', { delta: { stop_reason: blocks.some(b => b.type === 'tool_use') ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }); send('message_stop', {}); res.end()
    })
  })
  return new Promise(r => server.listen(0, '127.0.0.1', () => { cleanup.push(() => { server.close(); server.closeAllConnections() }); r({ url: `http://127.0.0.1:${(server.address() as any).port}`, bodies, server }) }))
}
const memKeys = (): KeyStore & { v: string | null } => ({ v: null, async get() { return this.v }, async set(k) { this.v = k }, async clear() { this.v = null } })
const untilDone = (chat: ChatService) => new Promise<ChatDelta[]>(r => { const all: ChatDelta[] = []; chat.onDelta = d => { all.push(d); if (d.kind === 'done' || d.kind === 'error') r(all) } })

describe('chat', () => {
  it('responde com dados reais da sessão certa, em streaming e só com ferramentas de leitura', async () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); const s = demo(svc, 'Alfa'), other = demo(svc, 'Beta')
    svc.ingest(other.session.id, 'x', [{ id: 'b', timestamp: 1, agentKey: other.agents[0].key, type: 'task.running', payload: { title: 'SEGREDO-BETA' } }])
    svc.ingest(s.session.id, 'x', [{ id: 'a', timestamp: 1, agentKey: s.agents[0].key, type: 'task.running', payload: { title: 'Campanha Alfa' } }])
    const api = await fakeApi([() => [{ type: 'tool_use', name: 'consultar_eventos', input: {} }, { type: 'tool_use', name: 'visao_geral', input: {} }], () => [{ type: 'text', text: 'Tudo certo.' }]])
    const keys = memKeys(), chat = new ChatService(svc, keys, api.url)
    await expect(chat.send(s.session.id, 'consult', 'oi')).rejects.toThrow('Conecte o Claude')
    await expect(chat.connect('sk-ant-errada-000000000')).rejects.toThrow('recusada')
    expect(keys.v).toBeNull()
    expect(await chat.connect('sk-ant-teste-valida-000')).toMatchObject({ configured: true, hint: '…-000' })
    const done = untilDone(chat); await chat.send(s.session.id, 'consult', 'O que houve?'); const deltas = await done
    expect(deltas.map(d => d.kind)).toEqual(['start', 'tool', 'tool', 'text', 'done'])
    const sent = JSON.stringify(api.bodies[1].messages)
    expect(sent).toContain('Campanha Alfa'); expect(sent).toContain('Alfa'); expect(sent).not.toContain('SEGREDO-BETA')
    expect(api.bodies[0].tools.map((t: any) => t.name)).toEqual(['visao_geral', 'listar_agentes', 'detalhar_agente', 'consultar_eventos', 'listar_aprovacoes', 'anotar_memoria'])
    expect(chat.history(s.session.id, 'consult').map(m => m.role)).toEqual(['user', 'assistant'])
    expect(chat.history(other.session.id, 'consult')).toHaveLength(0)
    expect(JSON.stringify(svc.repo.db.prepare('SELECT * FROM settings').all())).not.toContain('sk-ant')
  })
  it('a conversa de criação gera uma proposta, mas não cria a empresa', async () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); const id = svc.createDraft()
    const ag = { nome: 'Ana', cargo: 'Redatora', descricao: 'Escreve', responsabilidades: [], instrucoes: 'x', ferramentas: ['Read'], skills: [] }
    const api = await fakeApi([() => [{ type: 'tool_use', name: 'propor_empresa', input: { nome: 'Zeta', descricao: 'd', departamentos: [{ nome: 'Textos', gerente: null, agentes: [ag] }] } }], () => [{ type: 'text', text: 'Veja a proposta.' }]])
    const chat = new ChatService(svc, memKeys(), api.url); await chat.connect('sk-ant-teste-valida-000')
    const done = untilDone(chat); await chat.send(id, 'design', 'Quero uma editora'); const d = await done
    expect(d.find(x => x.kind === 'proposal')?.proposal?.name).toBe('Zeta')
    expect(svc.proposal(id)?.agents[0].key).toBe('ana'); expect(svc.sessions()[0].status).toBe('draft')
  })
})
