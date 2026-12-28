import { createSdkMcpServer, tool } from '@anthropic-ai/claude-agent-sdk'
import pg from 'pg'
import { z } from 'zod'
import { UserError } from '../errors'

async function readOnly<T>(url: string, run: (c: pg.Client) => Promise<T>): Promise<T> {
  let c: pg.Client
  try { c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000, statement_timeout: 20_000, application_name: 'ATLAS' }) } catch { throw new UserError('O endereço de conexão não é válido.') }
  c.on('error', () => {})
  try { await c.connect(); await c.query('BEGIN TRANSACTION READ ONLY'); return await run(c) } finally { await c.query('ROLLBACK').catch(() => {}); await c.end().catch(() => {}) }
}
export async function testPostgres(url: string) {
  if (!/^postgres(ql)?:\/\//i.test(url)) throw new UserError('O endereço precisa começar com postgresql://')
  try { await readOnly(url, c => c.query('SELECT 1')) } catch (e) { throw e instanceof UserError ? e : new UserError('O banco não aceitou a conexão. Confira o endereço, o usuário e a senha.') }
}
/** Uma instrução por vez, sempre em transação somente leitura que é desfeita no fim. */
export const postgresTools = (url: string) => createSdkMcpServer({ name: 'postgres', version: '1', tools: [
  tool('consultar', 'Executa uma consulta SQL somente leitura no PostgreSQL. Para conhecer as tabelas, consulte information_schema.', { sql: z.string().max(20_000) }, async i => {
    try {
      const r = await readOnly(url, c => c.query({ text: i.sql, rowMode: 'array', queryMode: 'extended' } as pg.QueryArrayConfig))
      return { content: [{ type: 'text' as const, text: JSON.stringify({ colunas: r.fields.map(f => f.name), linhas: r.rows.slice(0, 200), total: r.rows.length }).slice(0, 60_000) }] }
    } catch (e) { return { isError: true, content: [{ type: 'text' as const, text: e instanceof UserError ? e.message : `O banco recusou a consulta: ${(e as { code?: string }).code ?? ''} ${e instanceof Error ? e.message.slice(0, 300) : ''}` }] } }
  }, { annotations: { readOnlyHint: true } }),
] })
