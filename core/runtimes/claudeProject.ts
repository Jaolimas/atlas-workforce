import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { parse as parseYaml } from 'yaml'
import type { AgentDraft, AgentMemory, AgentSkill, CompanyProposal, DepartmentDraft } from '../../shared/types'
import { LIMITS } from '../../shared/types'

export const MAIN_KEY = 'claude:main'
const claudeHome = () => process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')

export function parseFrontmatter(text: string): { data: Record<string, unknown>; body: string } | null {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text)
  if (!m) return null
  try {
    const data = parseYaml(m[1])
    return data && typeof data === 'object' && !Array.isArray(data) ? { data: data as Record<string, unknown>, body: m[2] } : null
  } catch { return null }
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(str) : str(v).split(',').map(s => s.trim())).filter(Boolean)

function walk(dir: string, accept: (f: string) => boolean, depth = 5): string[] {
  if (!existsSync(dir) || depth < 0) return []
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p, accept, depth - 1))
    else if (e.isFile() && accept(e.name) && statSync(p).size < 512_000) out.push(p)
  }
  return out.sort()
}

const titleCase = (s: string) => s.replace(/[-_]+/g, ' ').replace(/(^|\s)\p{L}/gu, c => c.toUpperCase())

/** Extrai tópicos de lista das instruções; se não houver, não inventa. */
function responsibilities(body: string): string[] {
  return [...body.matchAll(/^\s*(?:[-*]|\d+\.)\s+(.{8,160})$/gm)].slice(0, 6).map(m => m[1].replace(/[*_`]/g, '').trim())
}

export function readSkills(project: string): Map<string, AgentSkill> {
  const out = new Map<string, AgentSkill>()
  for (const [dir, origin] of [[join(claudeHome(), 'skills'), 'usuário'], [join(project, '.claude', 'skills'), 'projeto']] as const)
    for (const f of walk(dir, n => n === 'SKILL.md', 2)) {
      const fm = parseFrontmatter(readFileSync(f, 'utf8'))
      const name = str(fm?.data.name) || basename(join(f, '..'))
      out.set(name, { id: `${origin}:${name}`, name, description: str(fm?.data.description), origin: `${origin} · ${f}`, tools: list(fm?.data['allowed-tools']), status: 'available' })
    }
  return out
}

const MANAGER_WORDS = /(^|[-_\s])(gerente|manager|lead|leader|l[ií]der|head|chefe|coordenador[a]?|coordinator|diretor[a]?|director|orquestrador[a]?|orchestrator|supervisor[a]?)([-_\s]|$)/i

function memoryFor(project: string, agent: string, scope: string): string | null {
  const dir = scope === 'user' ? join(claudeHome(), 'agent-memory') : scope === 'project' ? join(project, '.claude', 'agent-memory') : scope === 'local' ? join(project, '.claude', 'agent-memory-local') : null
  return dir ? join(dir, agent, 'MEMORY.md') : null
}

/** Lê somente os locais documentados de um projeto Claude Code. Não altera nada. */
export function discoverProject(projectPath: string, opts: { includeUserAgents?: boolean } = {}): CompanyProposal {
  const project = realpathSync(resolve(projectPath))
  if (!statSync(project).isDirectory()) throw new Error('O caminho escolhido não é uma pasta.')
  const warnings: string[] = [], analyzed: CompanyProposal['analyzed'] = []
  const skills = readSkills(project)
  const manifest = readManifest(project)
  const agents: AgentDraft[] = []
  const hint = new Map<string, { dept: string; basis: string; manager: boolean }>()

  const claudeMd = [join(project, 'CLAUDE.md'), join(project, '.claude', 'CLAUDE.md')].find(existsSync)
  const autoMemory = join(claudeHome(), 'projects', project.replace(/[^a-zA-Z0-9]/g, '-'), 'memory', 'MEMORY.md')
  agents.push({
    key: MAIN_KEY, name: 'Claude', kind: 'main', role: 'Sessão principal',
    description: 'A conversa principal do Claude neste projeto. Recebe os pedidos e aciona os subagentes.',
    responsibilities: [], tools: [], skills: [...skills.values()].filter(s => s.origin.startsWith('projeto')), model: null,
    sourcePath: claudeMd ?? null, memoryPath: autoMemory, memoryScope: 'auto',
  })

  const roots: [string, string][] = [[join(project, '.claude', 'agents'), 'projeto']]
  if (opts.includeUserAgents) roots.push([join(claudeHome(), 'agents'), 'usuário'])
  for (const [root, origin] of roots) {
    let n = 0
    for (const file of walk(root, f => f.endsWith('.md'))) {
      const rel = relative(root, file), fm = parseFrontmatter(readFileSync(file, 'utf8'))
      const name = str(fm?.data.name), description = str(fm?.data.description)
      // Mesmas regras de descarte que a documentação de subagentes descreve.
      if (!fm || !name || !description || name.startsWith('-') || name.includes(':') || name.length > 256) { warnings.push(`Ignorado (sem nome/descrição válidos): ${rel}`); continue }
      if (agents.some(a => a.key === name)) { warnings.push(`Nome repetido, mantido o do projeto: ${name}`); continue }
      const scope = str(fm.data.memory) || null
      agents.push({
        key: name, name: titleCase(name), kind: 'subagent', role: str(fm.data['atlas-role']) || 'Subagente', description,
        responsibilities: responsibilities(fm.body), tools: list(fm.data.tools), model: str(fm.data.model) || null, sourcePath: file,
        skills: list(fm.data.skills).map(s => skills.get(s) ?? { id: `missing:${s}`, name: s, description: 'Citada pelo agente, mas não encontrada no projeto.', origin: 'não encontrada', tools: [], status: 'missing' as const }),
        memoryScope: scope, memoryPath: scope ? memoryFor(project, name, scope) : null,
      })
      const folder = rel.split(sep).slice(0, -1).join(' / '), declared = str(fm.data['atlas-department']) || str(fm.data.department)
      hint.set(name, {
        dept: declared || (folder ? titleCase(folder) : ''), basis: declared ? 'declarado no arquivo do agente' : folder ? `subpasta .claude/agents/${folder}` : '',
        manager: fm.data['atlas-manager'] === true || fm.data.manager === true,
      })
      n++
    }
    analyzed.push({ label: `Agentes (${origin})`, detail: `${n} em ${root}` })
  }
  analyzed.push({ label: 'Skills', detail: `${skills.size} encontradas (projeto e usuário)` })
  analyzed.push({ label: 'CLAUDE.md', detail: claudeMd ?? 'não encontrado' })
  if (manifest) analyzed.push({ label: 'Manifesto do ATLAS', detail: join(project, '.atlas', 'company.json') })

  // Departamentos: só evidências (manifesto, campo declarado ou subpasta). Sem evidência, um único andar "Equipe".
  const groups = new Map<string, { basis: string; keys: string[] }>()
  for (const a of agents) {
    if (a.kind === 'main') continue
    const m = manifest?.departments.find(d => d.agents.includes(a.key) || d.manager === a.key)
    const h = hint.get(a.key)!
    const dept = m?.name || h.dept || 'Equipe'
    const g = groups.get(dept) ?? { basis: m ? 'manifesto do ATLAS' : h.basis || 'sem divisão declarada no projeto', keys: [] }
    g.keys.push(a.key); groups.set(dept, g)
  }
  if (!groups.size) groups.set('Equipe', { basis: 'o projeto não define subagentes', keys: [] })

  const departments: DepartmentDraft[] = []
  for (const [name, g] of groups) {
    const fromManifest = manifest?.departments.find(d => d.name === name)?.manager
    const declared = g.keys.find(k => k === fromManifest || hint.get(k)?.manager)
    const guessed = declared ? undefined : g.keys.find(k => MANAGER_WORDS.test(k))
    const manager = declared ?? guessed ?? null
    const members = g.keys.filter(k => k !== manager)
    // Mais de dez agentes não cabem num andar: divide em andares numerados e avisa.
    for (let i = 0; i === 0 || i < members.length; i += LIMITS.agentsPerDepartment) {
      const part = i / LIMITS.agentsPerDepartment
      departments.push({ name: part ? `${name} ${part + 1}` : name, basis: g.basis, agentKeys: members.slice(i, i + LIMITS.agentsPerDepartment), managerKey: part ? null : manager, managerBasis: part || !manager ? null : declared ? 'declared' : 'proposed' })
      if (part) warnings.push(`"${name}" tem mais de ${LIMITS.agentsPerDepartment} agentes e foi dividido em mais de um andar.`)
    }
  }
  // A sessão principal coordena os subagentes: é proposta como gerente só onde não há outro, e sempre rotulada como proposta.
  const first = departments[0]
  if (!first.managerKey) { first.managerKey = MAIN_KEY; first.managerBasis = 'proposed' } else if (first.agentKeys.length < LIMITS.agentsPerDepartment) first.agentKeys.push(MAIN_KEY)
  else departments.splice(0, 0, { name: 'Coordenação', basis: 'sessão principal do Claude', agentKeys: [], managerKey: MAIN_KEY, managerBasis: 'proposed' })
  if (departments.length > LIMITS.departments) warnings.push(`O projeto tem ${departments.length} grupos; o ATLAS comporta ${LIMITS.departments} andares. Junte ou remova grupos antes de criar.`)
  if (agents.length === 1) warnings.push('Nenhum subagente em .claude/agents. A empresa terá só a sessão principal do Claude.')

  return { name: manifest?.name ?? titleCase(basename(project)), description: manifest?.description ?? '', runtime: 'claude', projectPath: project, agents, departments, analyzed, warnings }
}

interface Manifest { name: string; description: string; departments: { name: string; manager: string | null; agents: string[] }[] }
function readManifest(project: string): Manifest | null {
  const f = join(project, '.atlas', 'company.json')
  if (!existsSync(f)) return null
  try {
    const m = JSON.parse(readFileSync(f, 'utf8'))
    if (!Array.isArray(m.departments)) return null
    return { name: str(m.name), description: str(m.description), departments: m.departments.map((d: any) => ({ name: str(d.name), manager: str(d.manager) || null, agents: list(d.agents) })) }
  } catch { return null }
}

const inside = (child: string, parent: string) => { const r = relative(parent, child); return !!r && !r.startsWith('..') && !isAbsolute(r) }

/** Somente leitura e só dentro das pastas de memória documentadas, mesmo que o arquivo seja um link. */
export function readMemory(agent: { memoryPath: string | null; memoryScope: string | null; key: string }, projectPath: string | null): AgentMemory {
  const none = (reason: string, path: string | null = agent.memoryPath): AgentMemory => ({ available: false, path, content: '', updatedAt: null, reason })
  if (!agent.memoryPath) return none('Este agente não tem memória persistente configurada (campo "memory" do arquivo do agente).')
  if (!existsSync(agent.memoryPath)) return none('A memória está habilitada, mas o agente ainda não registrou nada.')
  const real = realpathSync(agent.memoryPath), home = claudeHome()
  const roots = [join(home, 'agent-memory'), join(home, 'projects'), ...(projectPath ? [join(projectPath, '.claude', 'agent-memory'), join(projectPath, '.claude', 'agent-memory-local')] : [])]
    .filter(existsSync).map(p => realpathSync(p))
  if (!/\.md$/i.test(real) || !roots.some(r => inside(real, r))) return none('O arquivo de memória aponta para fora das pastas permitidas.')
  const st = statSync(real)
  if (st.size > 256_000) return none('O arquivo de memória é grande demais para exibir (mais de 256 KB).')
  return { available: true, path: agent.memoryPath, content: readFileSync(real, 'utf8'), updatedAt: st.mtimeMs, reason: null }
}
