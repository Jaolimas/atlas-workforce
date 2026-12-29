import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import pg from 'pg'
import { z } from 'zod'
import { UserError } from '../errors'

const HERE = /^(localhost|127(\.\d+){3}|\[?::1\]?|\/.*)$/i
/** Fora deste computador, só com conexão cifrada e certificado conferido. */
export function client(url: string): pg.Client {
  const o = { connectionString: url, connectionTimeoutMillis: 10_000, statement_timeout: 20_000, application_name: 'ATLAS' }
  let c: pg.Client; try { c = new pg.Client(o) } catch { throw new UserError('O endereço de conexão não é válido.') }
  if (HERE.test(c.host)) return c
  const tls = () => (c as unknown as { ssl?: boolean | string | { rejectUnauthorized?: boolean } }).ssl
  if (tls() === false) c = new pg.Client({ ...o, ssl: true })
  const s = tls(); if (s !== true && (!s || typeof s !== 'object' || s.rejectUnauthorized === false)) throw new UserError('Este endereço desliga a conexão cifrada ou a conferência do certificado. Troque por sslmode=verify-full.')
  return c
}
const ADMIN = `SELECT EXISTS (SELECT 1 FROM pg_catalog.pg_roles r WHERE (r.rolname = current_user AND r.rolsuper) OR (r.rolname IN ('pg_execute_server_program', 'pg_read_server_files', 'pg_write_server_files') AND pg_catalog.pg_has_role(current_user, r.oid, 'member'))) AS admin`
/** Só consultas. COPY, por exemplo, pode gravar arquivos ou rodar programas no servidor mesmo em transação de leitura. */
export const isQuery = (sql: string) => /^(select|with|show|explain|table|values)\b/i.test(sql.replace(/^(\s|\(|--[^\n]*(\n|$)|\/\*[\s\S]*?\*\/)+/, ''))
async function readOnly<T>(url: string, run: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = client(url)
  c.on('error', () => {})
  try { await c.connect(); await c.query('BEGIN TRANSACTION READ ONLY'); if ((await c.query(ADMIN)).rows[0]?.admin !== false) throw new UserError('Este usuário administra o servidor do banco. Crie um usuário só de leitura e conecte com ele.'); return await run(c) } finally { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}) }
}
export async function testPostgres(url: string) {
  if (!/^postgres(ql)?:\/\//i.test(url)) throw new UserError('O endereço precisa começar com postgresql://')
  try { await readOnly(url, c => c.query('SELECT 1')) } catch (e) { throw e instanceof UserError ? e : /certificate|self.signed|altname|SSL/i.test(String(e)) ? new UserError('O banco não ofereceu uma conexão cifrada com certificado confiável. Se o serviço fornece um certificado próprio, baixe-o e acrescente sslmode=verify-full&sslrootcert=caminho ao endereço.') : new UserError('O banco não aceitou a conexão. Confira o endereço, o usuário e a senha.') }
}
/** Uma instrução por vez, sempre em transação somente leitura que é desfeita no fim. */
export const postgresTools = (url: string) => createSdkMcpServer({ name: 'postgres', version: '1', tools: [
  tool('consultar', 'Executa uma consulta SQL somente leitura no PostgreSQL. Para conhecer as tabelas, consulte information_schema.', { sql: z.string().max(20_000) }, async i => {
    if (!isQuery(i.sql)) return { isError: true, content: [{ type: 'text' as const, text: 'Só consultas são aceitas: SELECT, WITH, SHOW, EXPLAIN, TABLE ou VALUES.' }] }
    try {
      const r = await readOnly(url, c => c.query({ text: i.sql, rowMode: 'array', queryMode: 'extended' } as pg.QueryArrayConfig))
      return { content: [{ type: 'text' as const, text: JSON.stringify({ colunas: r.fields.map(f => f.name), linhas: r.rows.slice(0, 200), total: r.rows.length }).slice(0, 60_000) }] }
    } catch (e) { return { isError: true, content: [{ type: 'text' as const, text: e instanceof UserError ? e.message : `O banco recusou a consulta: ${(e as { code?: string }).code ?? ''} ${e instanceof Error ? e.message.slice(0, 300) : ''}` }] } }
  }, { annotations: { readOnlyHint: true } }),
] })
