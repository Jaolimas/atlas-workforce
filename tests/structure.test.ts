import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { proposalFromDesign } from '../core/chat/chat'
import { backupDatabase, openDatabase } from '../core/db'
import { redact } from '../core/logger'
import { Repository } from '../core/repository'
import { discoverProject, MAIN_KEY, readMemory } from '../core/runtimes/claudeProject'
import { schemas } from '../core/schemas'
import { CHANNELS } from '../shared/ipc'
import { officeModelFor } from '../shared/types'
import { agentMd, demo, editOf, files, makeService, tmp } from './helpers'

const open: { svc: { stop(): void } }[] = []
const make = (dir?: string) => { const m = makeService(dir); open.push(m); return m }
afterEach(() => { for (const o of open.splice(0)) o.svc.stop() })

describe('empresa de cem agentes', () => {
  it('cria 10 andares, 100 agentes + 10 gerentes e distribui os modelos em ciclo de três', () => {
    const { svc } = make(), s = demo(svc, 'Cem', 'rural')
    expect(s.departments).toHaveLength(10)
    expect(s.agents.filter(a => !a.isManager)).toHaveLength(100)
    expect(s.agents.filter(a => a.isManager)).toHaveLength(10)
    expect(s.departments.map(d => d.officeModel)).toEqual(['01', '02', '03', '01', '02', '03', '01', '02', '03', '01'].map(n => `rural-${n}`))
    expect(officeModelFor('startup', 5)).toBe('startup-02')
    expect(new Set(s.agents.map(a => a.appearanceSeed)).size).toBe(110)
  })
})

describe('trava de estrutura', () => {
  it('o banco recusa inserir, alterar ou excluir estrutura depois da criação', () => {
    const { svc, db } = make(), s = demo(svc), id = s.session.id, a = s.agents[0]
    for (const sql of [
      `UPDATE agents SET data = '{}' WHERE id = '${a.id}'`, `DELETE FROM agents WHERE id = '${a.id}'`, `UPDATE departments SET name = 'x'`, `DELETE FROM departments`, `UPDATE companies SET name = 'x'`, `DELETE FROM companies`,
      `INSERT INTO departments VALUES ('n','${id}','Novo',9,'startup-01','x',NULL,NULL)`, `INSERT INTO agents VALUES ('n','${id}','${a.departmentId}','k',1,0,1,'{}')`, `UPDATE sessions SET status = 'draft'`, `DELETE FROM sessions`,
    ]) expect(() => db.exec(sql), sql).toThrow('ATLAS_READONLY')
    expect(() => svc.commit(id, editOf({ ...s, name: 'x', description: '', departments: [], agents: [] } as never), null)).toThrow('não pode mais ser alterada')
    expect(() => svc.proposeDemo(id)).toThrow()
  })
  it('a API não oferece canal de escrita estrutural e valida entradas', () => {
    expect(CHANNELS.filter(c => /agent|department|skill|memory|office|approve|reject/i.test(c))).toEqual(['memory', 'suggestDepartments', 'sessionMemory', 'openSessionMemory'])
    expect(Object.keys(schemas).sort()).toEqual([...CHANNELS].sort())
    expect(schemas.memory.safeParse(['../../x', 'y']).success).toBe(false)
    expect(schemas.events.safeParse([crypto.randomUUID(), { cursor: "1' OR 1=1" }]).success).toBe(false)
    expect(schemas.commit.safeParse([crypto.randomUUID(), { name: 'x', description: '', style: 'castelo', departments: [] }]).success).toBe(false)
  })
  it('recusa proposta adulterada pela interface', () => {
    const { svc } = make(), id = svc.createDraft(), p = svc.proposeDemo(id), e = editOf(p)
    expect(() => svc.commit(id, { ...e, departments: [{ name: 'A', managerKey: null, agentKeys: ['intruso'] }] }, null)).toThrow('desconhecido')
    expect(() => svc.commit(id, { ...e, departments: [e.departments[0], { ...e.departments[0], name: 'B' }] }, null)).toThrow('dois lugares')
  })
})

describe('três sessões', () => {
  it('limita a três e mantém os dados isolados', () => {
    const { svc, db } = make(), [a, b, c] = ['A', 'B', 'C'].map(n => demo(svc, n))
    expect(() => svc.createDraft()).toThrow('até 3')
    expect(() => db.exec("INSERT INTO sessions VALUES ('x','draft','demo',NULL,'t',1)")).toThrow('ATLAS_SESSION_LIMIT')
    svc.ingest(a.session.id, 'externo', [{ id: 'mesmo-id', timestamp: 1000, agentKey: a.agents[1].key, type: 'task.running', payload: { taskId: 't1', title: 'Só da A' } }])
    svc.ingest(b.session.id, 'externo', [{ id: 'mesmo-id', timestamp: 1000, agentKey: b.agents[1].key, type: 'task.failed', payload: { detail: 'Só da B' } }])
    expect(svc.events(a.session.id, {}).items.map(e => e.payload.title)).toEqual(['Só da A'])
    expect(svc.events(b.session.id, {}).items).toHaveLength(1)
    expect(svc.events(c.session.id, {}).items).toHaveLength(0)
    expect(svc.metrics(a.session.id)).toMatchObject({ working: 1, error: 0, tasksRunning: 1 })
    expect(svc.metrics(b.session.id)).toMatchObject({ working: 0, error: 1 })
    expect(() => svc.memory(a.session.id, b.agents[0].id)).toThrow('não encontrado nesta sessão')
    expect(svc.events(a.session.id, { agentId: b.agents[1].id }).items).toHaveLength(0)
    svc.removeSession(b.session.id)
    expect(svc.sessions()).toHaveLength(2)
    expect(svc.events(a.session.id, {}).total).toBe(1)
  })
})

describe('descoberta de projeto', () => {
  const project = () => files(tmp(), {
    '.claude/agents/marketing/redator.md': agentMd('redator', 'tools: Read, Write\nskills: [seo, inexistente]\nmemory: project\n'),
    '.claude/agents/marketing/lider-marketing.md': agentMd('lider-marketing'),
    '.claude/agents/fiscal.md': agentMd('fiscal', 'department: Financeiro\natlas-manager: true\n'),
    '.claude/agents/quebrado.md': '---\nname: [\n---\n', '.claude/agents/sem-descricao.md': '---\nname: x\n---\n',
    '.claude/skills/seo/SKILL.md': '---\nname: seo\ndescription: Otimiza textos\n---\n', '.claude/agent-memory/redator/MEMORY.md': '# Aprendi algo', 'CLAUDE.md': '# Projeto',
  })
  it('identifica agentes, skills, departamentos e gerentes sem inventar', () => {
    const p = discoverProject(project())
    expect(p.agents.map(a => a.key).sort()).toEqual([MAIN_KEY, 'fiscal', 'lider-marketing', 'redator'])
    const mk = p.departments.find(d => d.name === 'Marketing')!, fin = p.departments.find(d => d.name === 'Financeiro')!
    expect(mk).toMatchObject({ managerKey: 'lider-marketing', managerBasis: 'proposed' })
    expect(mk.agentKeys).toContain('redator')
    expect(fin).toMatchObject({ managerKey: 'fiscal', managerBasis: 'declared' })
    const r = p.agents.find(a => a.key === 'redator')!
    expect(r.tools).toEqual(['Read', 'Write'])
    expect(r.skills.map(s => [s.name, s.status])).toEqual([['seo', 'available'], ['inexistente', 'missing']])
    expect(p.warnings.filter(w => w.startsWith('Ignorado'))).toHaveLength(2)
    expect(readMemory(r, p.projectPath).content).toBe('# Aprendi algo')
    expect(readMemory(p.agents.find(a => a.key === 'fiscal')!, p.projectPath)).toMatchObject({ available: false })
  })
  it('não lê memória fora das pastas permitidas', () => {
    const root = files(tmp(), { 'segredo.md': 'x' })
    expect(readMemory({ key: 'a', memoryScope: 'project', memoryPath: join(root, 'segredo.md') }, root)).toMatchObject({ available: false, content: '' })
  })
  it('divide grupos com mais de dez agentes', () => {
    const p = discoverProject(files(tmp(), Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`.claude/agents/a${i}.md`, agentMd(`a${i}`)]))))
    expect(p.departments.every(d => d.agentKeys.length <= 10)).toBe(true)
    expect(p.departments.flatMap(d => d.agentKeys)).toHaveLength(23)
  })
})

describe('empresa criada do zero', () => {
  const ag = (nome: string) => ({ nome, cargo: 'Analista', descricao: `Cuida de ${nome}`, responsabilidades: ['Entregar'], instrucoes: 'Trabalhe bem.', ferramentas: ['Read', 'Inexistente'], skills: [{ nome: 'Escrita Clara', descricao: 'Textos' }] })
  const design = { nome: 'Nova', descricao: 'Teste', departamentos: [{ nome: 'Conteúdo', gerente: ag('Chefe'), agentes: [ag('Redatora'), ag('Redatora')] }] }
  it('gera um projeto Claude Code real, com memória individual, e o relê', () => {
    const { svc } = make(), id = svc.createDraft(), p = svc.setProposal(id, proposalFromDesign(design)), folder = tmp()
    const s = svc.commit(id, editOf(p), folder)
    expect(s.agents.map(a => a.key).sort()).toEqual(['chefe', MAIN_KEY, 'redatora', 'redatora-2'])
    expect(s.departments[0].managerBasis).toBe('declared')
    expect(readFileSync(join(folder, '.claude/agents/conteudo/redatora.md'), 'utf8')).toContain('memory: project')
    expect(existsSync(join(folder, '.claude/skills/escrita-clara/SKILL.md'))).toBe(true)
    const r = s.agents.find(a => a.key === 'redatora')!
    expect(r.tools).toEqual(['Read'])
    expect(svc.memory(s.session.id, r.id).content).toContain('Memória de Redatora')
  })
  it('nunca sobrescreve arquivos existentes', () => {
    const { svc } = make(), id = svc.createDraft(), p = svc.setProposal(id, proposalFromDesign(design))
    const folder = files(tmp(), { '.claude/agents/conteudo/redatora.md': 'meu' })
    expect(() => svc.commit(id, editOf(p), folder)).toThrow('sobrescritos')
    expect(readFileSync(join(folder, '.claude/agents/conteudo/redatora.md'), 'utf8')).toBe('meu')
    expect(existsSync(join(folder, 'CLAUDE.md'))).toBe(false)
    expect(svc.sessions()[0].status).toBe('draft')
  })
})

describe('persistência', () => {
  it('restaura a empresa e não finge que tarefas antigas continuam', () => {
    const m = makeService(), s = demo(m.svc), a = s.agents[3]
    m.svc.ingest(s.session.id, 'externo', [{ id: 'e1', timestamp: Date.now(), agentKey: a.key, type: 'task.running', payload: { taskId: 't', title: 'Longa' } }])
    m.svc.stop(); m.db.close()
    const n = make(m.dir)
    return n.svc.start().then(() => {
      const r = n.svc.snapshot(s.session.id)
      expect(r.agents.map(x => [x.id, x.appearanceSeed])).toEqual(s.agents.map(x => [x.id, x.appearanceSeed]))
      expect(n.svc.tasks(s.session.id, a.id)[0].status).toBe('interrupted')
      expect(r.status.find(x => x.agentId === a.id)!.state).not.toBe('working')
    })
  })
  it('recupera de banco corrompido usando o backup', () => {
    const m = makeService(), s = demo(m.svc, 'Salva')
    m.svc.stop(); backupDatabase(m.db, m.dir); m.db.close()
    writeFileSync(join(m.dir, 'atlas.db'), 'lixo'.repeat(5000))
    const { db, recovered } = openDatabase(m.dir)
    expect(recovered).toMatch(/^atlas-/)
    expect(new Repository(db).company(s.session.id)?.name).toBe('Salva')
    db.close()
  })
  it('remove credenciais dos logs', () => {
    const t = redact('key sk-ant-api03-abc_DEF-123 Authorization: Bearer abc.def url /hooks/abcdefghijklmnopqrstuvwxyz123456 "token":"xyz"')
    for (const s of ['abc_DEF', 'abc.def', 'abcdefghijklmnop', 'xyz"']) expect(t).not.toContain(s)
    const more = redact(['Authorization: Key ident:valorum', 'postgresql://ana:valordois@db.x.com/y', 'ghp_' + 'a1'.repeat(18), '{"client_secret":"valortres","refresh_token":"valorquatro"}', 'senha: valorcinco', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.valorseis', '-----BEGIN RSA PRIVATE KEY-----\nvalorsete\n-----END RSA PRIVATE KEY-----', 'AKIA' + 'A1B2'.repeat(4)].join('\n'))
    for (const s of ['valor', 'a1a1', 'A1B2']) expect(more).not.toContain(s); expect(more).toContain('db.x.com'); expect(redact('Abriu https://x.com/a:b e leu o arquivo')).toBe('Abriu https://x.com/a:b e leu o arquivo')
  })
  it('empresa nova começa no Autônomo, a antiga mantém o modo, e o gasto do dia zera', () => {
    const m = makeService(), id = demo(m.svc).session.id; expect(m.svc.autonomy(id)).toBe('auto'); m.svc.repo.setSetting(`permissoes:${id}`, null); expect(m.svc.autonomy(id)).toBe('full')
    expect(m.svc.spending(id)).toEqual({ each: 1, day: 5, today: 0 }); m.svc.spent(id, 0.75); m.svc.spent(id, -9); m.svc.setSpending(id, 2, 8); expect(m.svc.spending(id)).toEqual({ each: 2, day: 8, today: 0.75 }); expect(() => m.svc.setSpending(id, 9, 8)).toThrow('não pode passar')
    m.svc.repo.setSetting(`gasto:${id}`, { each: 2, day: 8, today: 7, on: 'ontem' }); expect(m.svc.spending(id).today).toBe(0); m.svc.removeSession(id); expect(m.svc.repo.setting(`gasto:${id}`)).toBeNull(); expect(m.svc.repo.setting(`permissoes:${id}`)).toBeNull(); m.db.close()
  })
})
