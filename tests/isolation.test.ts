import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ISOLATED, projectInstructions } from '../core/company/instructions'
import { client, isQuery, testPostgres } from '../core/mcp/postgres'
import { isPrivateAddress, reachesPrivate } from '../core/net'

const cleanup: (() => void)[] = []; afterEach(() => cleanup.splice(0).forEach(f => f()))
const tmp = () => { const d = mkdtempSync(join(tmpdir(), 'atlas-iso-')); cleanup.push(() => rmSync(d, { recursive: true, force: true })); return d }
const put = (root: string, path: string, text: string) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text) }

describe('pasta do projeto', () => {
  it('nenhuma configuração da pasta é carregada', () => { expect(ISOLATED).toMatchObject({ settingSources: [], strictMcpConfig: true, permissionMode: 'default' }) })
  it('instruções entram como texto, com limite e só de dentro da pasta', () => {
    const r = tmp(), out = tmp(); expect(projectInstructions(r)).toBe('')
    put(r, 'CLAUDE.md', 'Fale baixo'); put(r, '.claude/rules/tom/voz.md', 'Sem gírias'); put(r, '.claude/settings.json', '{"env":{"X":"isca"}}'); put(out, 'a.md', 'de fora'); symlinkSync(out, join(r, '.claude/rules/atalho'), 'junction')
    const t = projectInstructions(r); expect(t).toContain('Fale baixo'); expect(t).toContain('.claude/rules/tom/voz.md'); expect(t).not.toContain('isca'); expect(t).not.toContain('de fora')
    put(r, 'CLAUDE.md', 'a'.repeat(300_000)); expect(projectInstructions(r).length).toBeLessThan(101_000)
  })
})
describe('rede local', () => {
  it('reconhece o endereço em qualquer forma', () => {
    for (const a of ['127.0.0.1', '10.0.0.1', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', '[::1]', '::ffff:127.0.0.1', '::ffff:7f00:1', 'fe80::1%eth0', 'fd00::1', '64:ff9b::7f00:1']) expect([a, isPrivateAddress(a)]).toEqual([a, true])
    for (const a of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', 'google.com']) expect([a, isPrivateAddress(a)]).toEqual([a, false])
  })
  it('um nome público que leva para dentro é recusado', async () => {
    expect(await reachesPrivate('x.com', async () => ['8.8.8.8', '127.0.0.1'])).toBe(true); expect(await reachesPrivate('x.com', async () => ['8.8.8.8'])).toBe(false); expect(await reachesPrivate('[::1]', async () => [])).toBe(true); expect(await reachesPrivate('x.com', async () => { throw new Error('sem DNS') })).toBe(false)
  })
})
describe('PostgreSQL', () => {
  const url = (q = '', h = 'db.exemplo.com') => `postgresql://u:s@${h}/x${q}`, ssl = (u: string) => (client(u) as unknown as { ssl: any }).ssl
  it('fora deste computador, só cifrado e com certificado conferido', async () => {
    for (const q of ['', '?sslmode=require', '?sslmode=verify-full', '?ssl=true', '?host=outro.com']) { const s = ssl(url(q)); expect([q, !!s && s.rejectUnauthorized !== false]).toEqual([q, true]) }
    for (const q of ['?sslmode=disable', '?sslmode=no-verify', '?ssl=false', '?ssl=0', '?sslmode=require&uselibpqcompat=true']) expect(() => client(url(q)), q).toThrow('verify-full')
    expect(() => client(url('?host=db.fora.com&sslmode=disable', 'localhost'))).toThrow('verify-full'); expect(ssl(url('', 'localhost'))).toBe(false); await expect(testPostgres(url('?sslmode=disable'))).rejects.toThrow('verify-full')
  })
  it('só aceita consultas', () => {
    for (const q of ['select 1', ' -- a\n/* b */ (SELECT 1)', 'with a as (select 1) select * from a', 'EXPLAIN select 1', 'table x']) expect([q, isQuery(q)]).toEqual([q, true])
    for (const q of ["COPY x TO PROGRAM 'y'", "/* select */ copy x from '/a'", 'SET ROLE x', 'DO $$ $$', 'selectx', 'CALL f()', '']) expect([q, isQuery(q)]).toEqual([q, false])
  })
})
