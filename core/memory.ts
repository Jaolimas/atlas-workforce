import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { log } from './logger'
import { MAIN_KEY, parseFrontmatter } from './runtimes/claudeProject'

type Remembers = { key: string; name: string; kind: string; memoryPath: string | null; memoryScope: string | null; sourcePath: string | null }
const inside = (child: string, parent: string) => { const r = relative(parent, child); return !!r && !r.startsWith('..') && !isAbsolute(r) }

/**
 * Todo agente tem memória. Cria o MEMORY.md que faltar e nunca toca num que já exista.
 * O Claude Code só lê esse arquivo quando o agente declara `memory`, então o campo entra
 * no arquivo do agente se ele for do projeto. Agentes pessoais (~/.claude) não são alterados.
 */
export function ensureMemory<A extends Remembers>(project: string, agents: A[]): A[] {
  return agents.map(a => {
    if (a.kind === 'external') return a
    let path = a.memoryPath, scope = a.memoryScope
    if (!path) {
      if (a.key === MAIN_KEY || !/^[\p{L}\p{N}_. -]+$/u.test(a.key) || /^\.+$/.test(a.key)) return a
      scope = 'project'; path = join(project, '.claude', 'agent-memory', a.key, 'MEMORY.md')
      try { declare(project, a.sourcePath) } catch (e) { log('warn', `Memória não declarada em ${a.key}`, e) }
    }
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `# Memória de ${a.name}\n\nNenhum aprendizado registrado ainda.\n`, { flag: 'wx' })
    } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') log('warn', `Memória não criada para ${a.key}`, e) }
    return { ...a, memoryPath: path, memoryScope: scope }
  })
}
function declare(project: string, file: string | null) {
  if (!file || !existsSync(file) || !inside(realpathSync(file), realpathSync(project))) return
  const text = readFileSync(file, 'utf8'), fm = parseFrontmatter(text)
  if (!fm || 'memory' in fm.data) return
  const nl = /^\uFEFF?---(\r?\n)/.exec(text)!
  writeFileSync(file, text.slice(0, nl[0].length) + `memory: project${nl[1]}` + text.slice(nl[0].length))
}
