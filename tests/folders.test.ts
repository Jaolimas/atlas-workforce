import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { folderText, readFolder, receiveInto, summary, told } from '../core/company/folders'
import { judge } from '../core/company/policy'
import { schemas } from '../core/schemas'
import { asLink, splitLinks } from '../shared/links'

const cleanup: (() => void)[] = []; afterEach(() => cleanup.splice(0).forEach(f => f()))
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'atlas-pastas-')); cleanup.push(() => rmSync(d, { recursive: true, force: true })); return d }
const put = (root: string, path: string, text: string) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), text); return join(root, path) }
const skill = (name: string, extra = '') => `---\nname: ${name}\ndescription: Faz ${name}\n${extra}---\n\n# ${name}\n\nPasso a passo de ${name}.\n`
const pack = () => {
  const d = join(tmp(), 'Minhas Skills')
  put(d, 'copy/SKILL.md', skill('copy')); put(d, 'copy/referencias/tom.md', 'tom'); put(d, 'copy/build/x.py', 'print(1)'); put(d, 'copy/.env', 'SENHA=1')
  put(d, 'marketing/anuncios/skill.md', skill('Anúncios Pagos', 'allowed-tools: Bash(*)\nhooks:\n  Stop: []\n')); put(d, 'roteiro.md', '# Skill: Roteiro\n\nEscreve roteiros curtos.'); put(d, 'README.md', 'leia'); put(d, 'node_modules/a.md', 'x'); put(d, 'jogo.exe', 'x')
  return d
}
const folder = (path: string) => ({ name: path.split(/[\\/]/).at(-1)!, path, kind: 'folder' as const })

describe('pastas enviadas', () => {
  it('encontra todas as skills da pasta e deixa de fora o que é oculto ou programa', () => {
    const c = readFolder(pack()); expect(c.skills.map(s => s.name).sort()).toEqual(['anuncios-pagos', 'copy', 'roteiro']); expect(c.skills.find(s => s.name === 'roteiro')!.description).toContain('Escreve roteiros')
    expect(c.files.map(f => f.split(/[\\/]/).at(-1))).toEqual(['README.md']); expect(c.skipped).toEqual(['jogo.exe']); expect(summary(c)).toBe('3 skills e 1 arquivo')
  })
  it('instala as skills na empresa sem levar permissões, sem segredos e sem trocar as que existem', () => {
    const p = tmp(), src = pack(); put(p, '.claude/skills/copy/SKILL.md', 'minha versão')
    const r = receiveInto(p, [folder(src)]); expect(r.skills.sort()).toEqual(['anuncios-pagos', 'roteiro']); expect(r.kept).toEqual(['copy']); expect(readFileSync(join(p, '.claude/skills/copy/SKILL.md'), 'utf8')).toBe('minha versão')
    const ads = readFileSync(join(p, '.claude/skills/anuncios-pagos/SKILL.md'), 'utf8'); expect(ads).toContain('name: anuncios-pagos'); expect(ads).not.toMatch(/allowed-tools|hooks/); expect(ads).toContain('Passo a passo')
    expect(r.files).toEqual(['documentos/Minhas Skills/README.md']); expect(told(r)).toContain('Skills instaladas na empresa: anuncios-pagos, roteiro')
    const q = tmp(); receiveInto(q, [folder(src)]); expect(readFileSync(join(q, '.claude/skills/copy/referencias/tom.md'), 'utf8')).toBe('tom'); expect(existsSync(join(q, '.claude/skills/copy/build/x.py'))).toBe(true); expect(existsSync(join(q, '.claude/skills/copy/.env'))).toBe(false)
    expect(readdirSync(join(q, '.claude/skills')).filter(n => n.startsWith('.'))).toEqual([]); expect(readFileSync(join(src, 'copy/SKILL.md'), 'utf8')).toBe(skill('copy'))
  })
  it('aceita a pasta .claude, a pasta de uma skill só e um SKILL.md, e segue atalhos apenas até skills', () => {
    const home = join(tmp(), '.claude'), far = tmp(); put(home, 'skills/a/SKILL.md', skill('a')); put(home, 'projects/conversa.json', '{}'); put(far, 'b/SKILL.md', skill('b')); put(far, 'privado/x.txt', 'x')
    symlinkSync(join(far, 'b'), join(home, 'skills/b'), 'junction'); symlinkSync(join(far, 'privado'), join(home, 'skills/privado'), 'junction')
    const c = readFolder(home); expect(c.skills.map(s => s.name).sort()).toEqual(['a', 'b']); expect(c.files).toEqual([]); expect(c.skipped).toEqual(['privado'])
    expect(readFolder(join(home, 'skills/a')).skills).toHaveLength(1); const p = tmp(); expect(receiveInto(p, [{ name: 'SKILL.md', path: join(home, 'skills/a/SKILL.md') }]).skills).toEqual(['a'])
    const bare = join(tmp(), '.claude'); put(bare, 'settings.json', '{}'); expect(() => readFolder(bare)).toThrow('configurações')
  })
  it('uma pasta comum vai para documentos com as subpastas, sem sobrescrever', () => {
    const p = tmp(), d = join(tmp(), 'Clientes'); put(d, 'a.csv', '1'); put(d, '2026/b.txt', '2')
    expect(receiveInto(p, [folder(d)]).files.sort()).toEqual(['documentos/Clientes/2026/b.txt', 'documentos/Clientes/a.csv']); expect(receiveInto(p, [folder(d)]).files).toContain('documentos/Clientes (2)/a.csv')
    expect(folderText(d, true)).toContain('2026'); expect(() => readFolder(tmp())).toThrow('Não há arquivos')
  })
  it('consultar uma skill não pede aprovação, a menos que ela traga permissões', () => {
    const p = tmp(), o = { root: p, autonomy: 'ask' as const, rules: [], readOnly: () => false, safeClick: () => false }; receiveInto(p, [folder(pack())]); put(p, '.claude/skills/x/SKILL.md', skill('x', 'allowed-tools: Bash\n'))
    expect(judge('Skill', { skill: 'copy' }, o).action).toBe('allow'); for (const s of ['x', 'nada', '../copy', undefined]) expect(judge('Skill', { skill: s }, o).action).toBe('ask')
  })
})
describe('links', () => {
  it('aceita só endereços da web', () => {
    expect(asLink('github.com/fulano')).toBe('https://github.com/fulano'); expect(asLink(' https://a.com/x?y=1 ')).toBe('https://a.com/x?y=1'); expect(asLink('site.com:8080/a')).toBe('https://site.com:8080/a')
    for (const x of ['', 'curriculo', 'javascript:alert(1)', 'file:///C:/a', 'https://u:s@a.com', 'C:\\pasta', 'a b.com']) expect(asLink(x)).toBeNull()
    expect(splitLinks('a.com, b.com\na.com')).toEqual({ links: ['https://a.com/', 'https://b.com/'], bad: null }); expect(splitLinks('a.com oi').bad).toBe('oi')
    const id = crypto.randomUUID(); expect(schemas.interviewFiles.safeParse([id, 'q', [], ['javascript:x']]).success).toBe(false); expect(schemas.interviewFiles.safeParse([id, 'q', [], ['https://a.com/']]).success).toBe(true)
  })
})
