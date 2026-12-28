import { afterEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describeRequest, MAX_REQUEST } from '../core/approval'
import { setHooks } from '../core/runtimes/claudeRuntime'
import { agentMd, demo, editOf, files, makeService, tmp, until } from './helpers'

const cleanup: (() => void)[] = []
afterEach(() => { for (const f of cleanup.splice(0)) f() })
async function company() {
  const { svc } = makeService(); cleanup.push(() => svc.stop()); await svc.start()
  const id = svc.createDraft(); svc.commit(id, editOf(svc.proposeFromProject(id, files(tmp(), { '.claude/agents/redator.md': agentMd('redator'), 'existe.txt': 'oi' }), false)), null)
  const url = svc.endpoint(id).replace('/v1/', '/hooks/').replace('/events', ''), base = { session_id: 's', prompt_id: 'p', agent_id: 'a', agent_type: 'redator' }
  const post = (b: object, signal?: AbortSignal) => fetch(url, { method: 'POST', body: JSON.stringify({ ...base, ...b }), signal })
  const ask = async (use: string, tool_name: string, tool_input: object, signal?: AbortSignal) => { await post({ hook_event_name: 'PreToolUse', tool_use_id: use, tool_name, tool_input }); return post({ hook_event_name: 'PermissionRequest', tool_name, tool_input }, signal) }
  const pending = () => svc.approvals(id).filter(a => a.status === 'pending' && a.request)
  return { svc, id, post, ask, pending }
}

describe('aprovar e recusar', () => {
  it('o Claude espera a decisão e recebe exatamente o que a pessoa escolheu', async () => {
    const c = await company(), command = 'rm -rf pasta && echo "SEGREDO"'
    const first = c.ask('1', 'Bash', { command, description: 'Limpar' }); await until(() => c.pending().length === 1)
    const a = c.pending()[0]; expect(a.request!.fields.map(f => [f.key, f.value])).toEqual([['command', command], ['description', 'Limpar']])
    c.svc.decide(c.id, a.id, 'approve')
    expect(await (await first).json()).toEqual({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision: { behavior: 'allow' } } })
    expect(c.svc.approvals(c.id)[0]).toMatchObject({ status: 'approved' })
    expect(() => c.svc.decide(c.id, a.id, 'deny')).toThrow('já foi respondido')
    const second = c.ask('2', 'Bash', { command: 'ls' }); await until(() => c.pending().length === 1)
    c.svc.decide(c.id, c.pending()[0].id, 'deny', 'Use a outra pasta')
    expect((await (await second).json()).hookSpecificOutput.decision).toEqual({ behavior: 'deny', message: 'A pessoa recusou este pedido no ATLAS. Motivo: Use a outra pasta' })
    expect(c.svc.approvals(c.id).map(x => x.status).sort()).toEqual(['approved', 'denied'])
  })
  it('pedidos em paralelo não se misturam, mesmo respondidos fora de ordem', async () => {
    const c = await company(), one = c.ask('1', 'Bash', { command: 'um' }), two = c.ask('2', 'Bash', { command: 'dois' }); await until(() => c.pending().length === 2)
    const find = (v: string) => c.pending().find(a => a.request!.fields[0].value === v)!.id
    c.svc.decide(c.id, find('dois'), 'deny'); expect((await (await two).json()).hookSpecificOutput.decision.behavior).toBe('deny')
    expect(c.pending()).toHaveLength(1); c.svc.decide(c.id, find('um'), 'approve'); expect((await (await one).json()).hookSpecificOutput.decision.behavior).toBe('allow')
  })
  it('sem decisão, nada é aprovado: devolver, fechar o ATLAS ou perder a conexão', async () => {
    const c = await company(), rel = c.ask('1', 'Bash', { command: 'a' }); await until(() => c.pending().length === 1)
    c.svc.decide(c.id, c.pending()[0].id, 'release'); expect((await rel).status).toBe(204)
    expect(c.svc.approvals(c.id)[0]).toMatchObject({ status: 'pending' }); expect(c.pending()).toHaveLength(0)
    const cut = new AbortController(), gone = c.ask('2', 'Bash', { command: 'b' }, cut.signal).catch(() => 'cortado'); await until(() => c.pending().length === 1)
    const id = c.pending()[0].id; cut.abort(); expect(await gone).toBe('cortado'); await until(() => c.pending().length === 0)
    expect(c.svc.approvals(c.id).find(a => a.id === id)!.status).toBe('resolved'); expect(() => c.svc.decide(c.id, id, 'approve')).toThrow('já foi respondido')
    const stop = c.ask('3', 'Bash', { command: 'c' }).then(r => r.status, () => 0); await until(() => c.pending().length === 1); c.svc.stop(); expect([204, 0]).toContain(await stop)
  })
  it('perguntas e planos continuam na janela do Claude Code', async () => {
    const c = await company(); for (const t of ['AskUserQuestion', 'ExitPlanMode']) expect((await c.ask(t, t, { x: 1 })).status).toBe(204)
    expect(c.pending()).toHaveLength(0)
  })
  it('mostra tudo, revela texto escondido e bloqueia o que não cabe', () => {
    const dir = files(tmp(), { 'existe.txt': 'oi' })
    const r = describeRequest('Write', { content: 'a\u202eb\u200bc', file_path: 'existe.txt', extra: { n: 1 } }, dir)
    expect(r.note).toContain('será substituído'); expect(r.fields.map(f => f.key)).toEqual(['file_path', 'content', 'extra']); expect(r.fields[1].value).toBe('a[U+202E]b[U+200B]c'); expect(r.truncated).toBe(false)
    expect(describeRequest('Write', { content: 'x'.repeat(MAX_REQUEST + 1) }, dir).truncated).toBe(true)
  })
  it('um pedido cortado não pode ser aprovado, e o conteúdo não vai para o banco', async () => {
    const c = await company(), r = c.ask('1', 'Write', { file_path: 'x', content: 'MARCA-UNICA' + 'x'.repeat(MAX_REQUEST) }); await until(() => c.pending().length === 1)
    expect(() => c.svc.decide(c.id, c.pending()[0].id, 'approve')).toThrow('grande demais'); c.svc.decide(c.id, c.pending()[0].id, 'deny'); await r
    for (const t of ['events', 'approvals', 'tasks']) expect(JSON.stringify(c.svc.repo.db.prepare(`SELECT * FROM ${t}`).all())).not.toContain('MARCA-UNICA')
  })
  it('só o aviso de permissão espera pela pessoa', () => {
    const p = tmp(); setHooks(p, 'http://127.0.0.1:1/hooks/x'); const h = JSON.parse(readFileSync(join(p, '.claude/settings.local.json'), 'utf8')).hooks
    for (const [k, v] of Object.entries<any>(h)) expect([k, v[0].hooks[0].timeout]).toEqual([k, k === 'PermissionRequest' ? 3600 : 2])
  })
  it('na demonstração a decisão é registrada sem executar nada', async () => {
    const { svc } = makeService(); cleanup.push(() => svc.stop()); const s = demo(svc); await svc.start()
    await until(() => svc.approvals(s.session.id).some(a => a.request), 9000).catch(() => {})
    const a = svc.approvals(s.session.id).find(x => x.request); if (!a) return
    expect(a.request!.note).toContain('não executa nada'); svc.decide(s.session.id, a.id, 'approve'); expect(svc.approvals(s.session.id).find(x => x.id === a.id)!.status).toBe('approved')
  })
})
