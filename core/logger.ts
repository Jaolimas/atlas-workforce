import { appendFileSync, existsSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const SECRET = /(sk-ant-[\w-]+|(?:gh[pousr]_|github_pat_|xox[abprs]-|glpat-|ntn_|AIza|AKIA)[\w-]{12,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*|-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)|(?<=\b[a-z][a-z\d+.-]{1,20}:\/\/[^\s:/@]{0,200}:)[^\s/@]+(?=@)|Key\s+[\w-]+:[^\s",}]+|Bearer\s+[\w.~+/-]+=*|(?<=\/(?:hooks|v1)\/)[A-Za-z0-9_-]{24,}|"?(?:api[_-]?key|token|secret|password|passwd|senha|authorization)"?\s*[:=]\s*"?(?:(?:Bearer|Basic|Token|Key)\s+)?[^\s",}]+)/gi
/** Remove qualquer coisa com cara de credencial antes de tocar disco ou tela. */
export const redact = (s: string) => s.replace(SECRET, '[REDACTED]')

let file: string | null = null
export function initLogger(dir: string) {
  mkdirSync(dir, { recursive: true })
  file = join(dir, 'atlas.log')
  if (existsSync(file) && statSync(file).size > 2_000_000) renameSync(file, join(dir, 'atlas.old.log'))
}
export function log(level: 'info' | 'warn' | 'error', msg: string, err?: unknown) {
  const e = err instanceof Error ? ` | ${err.stack ?? err.message}` : err ? ` | ${String(err)}` : ''
  const line = redact(`${new Date().toISOString()} [${level}] ${msg}${e}`)
  if (file) try { appendFileSync(file, line + '\n') } catch { /* sem disco, sem log */ }
}
