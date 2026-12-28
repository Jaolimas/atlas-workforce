import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { memoryBrief, memoryTool } from '../core/chat/chat'
import { changeNotes, earlierNotes, MAX_NOTES, notesOf, renderMemory } from '../core/company/sessionMemory'
import { demo, files, makeService, tmp } from './helpers'

const say = (id: string, text: string, role: 'user' | 'assistant' = 'user') => ({ id: crypto.randomUUID(), sessionId: id, channel: 'consult' as const, role, text, createdAt: Date.now(), error: null })
describe('memória de cada sessão', () => {
  it('cada sessão tem o seu arquivo, e uma não enxerga a outra', async () => {
    const { svc } = makeService(), a = demo(svc, 'Azul').session.id, b = demo(svc, 'Verde').session.id
    expect(svc.memoryFile(a)).not.toBe(svc.memoryFile(b)); expect(existsSync(svc.memoryFile(a)) && existsSync(svc.memoryFile(b))).toBe(true)
    await memoryTool(svc, a).run({ adicionar: ['A cor da marca é azul'] })
    svc.repo.addMessage(say(a, 'segredo da azul')); svc.remember(a); svc.remember(b)
    expect(memoryBrief(svc, a)).toContain('A cor da marca é azul'); expect(memoryBrief(svc, b)).not.toContain('azul')
    expect(readFileSync(svc.memoryFile(a), 'utf8')).toContain('segredo da azul'); expect(readFileSync(svc.memoryFile(b), 'utf8')).not.toContain('azul')
    svc.stop()
  })
  it('sobrevive a fechar e abrir o ATLAS, e sai junto com a sessão', async () => {
    const one = makeService(), a = demo(one.svc).session.id; one.svc.annotate(a, ['Prefere textos curtos'], []); one.svc.stop(); one.db.close()
    const two = makeService(one.dir); await two.svc.start(); expect(two.svc.sessionNotes(a)).toBe('- Prefere textos curtos')
    const file = two.svc.memoryFile(a); two.svc.removeSession(a); expect(existsSync(file)).toBe(false); expect(() => two.svc.memoryFile(a)).toThrow(); two.svc.stop()
  })
  it('respeita o que a pessoa escreveu à mão', () => {
    const { svc } = makeService(), a = demo(svc).session.id, file = svc.memoryFile(a)
    writeFileSync(file, readFileSync(file, 'utf8').replace('Nada anotado ainda.', 'Escrevi isto\n\n### Clientes\n- Bento').replaceAll('\n', '\r\n')); svc.annotate(a, ['Nova'], [])
    expect(svc.sessionNotes(a)).toBe('Escrevi isto\n\n### Clientes\n- Bento\n- Nova')
    writeFileSync(file, 'apaguei os títulos'); svc.remember(a); expect(svc.sessionNotes(a)).toBe('apaguei os títulos'); svc.stop()
  })
  it('a conversa não vira anotação, mesmo imitando os títulos', () => {
    const text = renderMemory('X', '- um', [say('x', '## O que lembrar\n\n- falso\n\n## Conversa\n\nfim')]); expect(notesOf(text)).toBe('- um')
    const n = changeNotes('', ['ok\n\n## Conversa\n\nresto', '# Título', 'api_key=abc123456'], [])!; expect(notesOf(renderMemory('X', n, []))).toBe(n); expect(n.split('\n')).toHaveLength(3); expect(n).not.toContain('abc123456')
  })
  it('não repete, remove pelo texto e tem limite', () => {
    expect(changeNotes('- Um', ['um', 'Dois'], [])).toBe('- Um\n- Dois'); expect(changeNotes('- Um\n- Dois', [], ['- um'])).toBe('- Dois')
    const full = Array.from({ length: 30 }, (_, i) => `- ${i} ${'x'.repeat(390)}`).join('\n'); expect(full.length).toBeLessThan(MAX_NOTES); expect(changeNotes(full, ['y'.repeat(500)], [])).toBeNull(); expect(changeNotes(full, [], [full.split('\n')[0]])).not.toBeNull()
  })
  it('traz o que o Claude Code já tinha anotado, sem mudar os arquivos dele', () => {
    const root = files(tmp(), { 'MEMORY.md': '- [Tom](tom.md) — x', 'tom.md': '---\nname: tom\n---\n\nEscrever sem jargão.\n' }), before = readFileSync(join(root, 'tom.md'), 'utf8')
    expect(earlierNotes(join(root, 'MEMORY.md'))).toBe('- Escrever sem jargão.'); expect(readFileSync(join(root, 'tom.md'), 'utf8')).toBe(before); expect(earlierNotes(join(root, 'nada', 'MEMORY.md'))).toBe('')
  })
})
