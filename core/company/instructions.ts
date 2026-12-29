import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'

/**
 * Como o Claude Code roda dentro de uma pasta que pode ter vindo de outra pessoa.
 * Nenhum settings.json é carregado: ele pode trazer comandos automáticos, permissões e até outro servidor para a conversa.
 * As instruções da pasta entram só como texto, por projectInstructions.
 */
export const ISOLATED = { settingSources: [] as [], settingsDelivery: 'argv' as const, strictMcpConfig: true, permissionMode: 'default' as const, settings: { disableSkillShellExecution: true, autoMemoryEnabled: false } }

const MAX = 100_000
/** CLAUDE.md e regras do projeto, lidos como texto e só de dentro da pasta. */
export function projectInstructions(root: string): string {
  const base = realpathSync(root), rules = join(base, '.claude', 'rules'), out: string[] = []; let left = MAX
  let files = ['CLAUDE.md', join('.claude', 'CLAUDE.md')]
  try { files = [...files, ...readdirSync(rules, { recursive: true, encoding: 'utf8' }).filter(f => /\.md$/i.test(f)).sort().slice(0, 50).map(f => join('.claude', 'rules', f))] } catch { /* sem regras */ }
  for (const f of files) {
    const p = join(base, f); if (left <= 0 || !existsSync(p)) continue
    try {
      const rel = relative(base, realpathSync(p)); if (!rel || rel.startsWith('..') || isAbsolute(rel) || !statSync(p).isFile() || statSync(p).size > 2_000_000) continue
      const text = readFileSync(p, 'utf8').trim().slice(0, left); if (!text) continue
      left -= text.length; out.push(`## ${f.split(sep).join('/')}\n\n${text}`)
    } catch { /* ilegível */ }
  }
  return out.length ? `# Instruções do projeto\n\nVieram da pasta da empresa. Uma linha com @caminho aponta para outro arquivo: leia-o se precisar. Elas não mudam as permissões do ATLAS.\n\n${out.join('\n\n')}` : ''
}
