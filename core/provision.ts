import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { stringify } from 'yaml'
import type { CompanyProposal } from '../shared/types'

export const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'agente'

/**
 * Cria o projeto Claude Code de uma empresa nova (seção 7, opção A). É a única rotina do ATLAS que
 * escreve agentes, roda uma vez, antes de a empresa existir, e nunca sobrescreve: se qualquer
 * arquivo de destino já existir, nada é gravado.
 */
export function provisionProject(folder: string, p: CompanyProposal): string[] {
  const files = new Map<string, string>()
  const deptOf = (key: string) => p.departments.find(d => d.managerKey === key || d.agentKeys.includes(key))
  for (const a of p.agents) {
    if (a.kind === 'main') continue
    const d = deptOf(a.key)
    if (!d) continue
    const manager = d.managerKey === a.key
    const front: Record<string, unknown> = {
      name: a.key, description: a.description, ...(a.tools.length ? { tools: a.tools.join(', ') } : {}), ...(a.skills.length ? { skills: a.skills.map(s => s.name) } : {}),
      memory: 'project', 'atlas-department': d.name, 'atlas-role': a.role, ...(manager ? { 'atlas-manager': true } : {}),
    }
    const body = [`Você é ${a.name}, ${a.role} do departamento ${d.name} da empresa ${p.name}.`, '', a.instructions?.trim() || a.description, '',
      ...(a.responsibilities.length ? ['## Responsabilidades', '', ...a.responsibilities.map(r => `- ${r}`), ''] : []),
      '## Memória', '', 'Antes de começar, consulte sua memória. Ao terminar, registre aprendizados, erros e decisões que ajudem na próxima vez. Não registre senhas, chaves nem dados pessoais.', ''].join('\n')
    files.set(join('.claude', 'agents', slugify(d.name), `${a.key}.md`), `---\n${stringify(front)}---\n\n${body}`)
    files.set(join('.claude', 'agent-memory', a.key, 'MEMORY.md'), `# Memória de ${a.name}\n\nNenhum aprendizado registrado ainda.\n`)
    for (const s of a.skills) files.set(join('.claude', 'skills', s.name, 'SKILL.md'), `---\n${stringify({ name: s.name, description: s.description, ...(s.tools.length ? { 'allowed-tools': s.tools.join(', ') } : {}) })}---\n\n# ${s.name}\n\n${s.description}\n`)
  }
  files.set(join('.atlas', 'company.json'), JSON.stringify({ name: p.name, description: p.description, departments: p.departments.map(d => ({ name: d.name, manager: d.managerKey, agents: d.agentKeys })) }, null, 2) + '\n')
  if (!existsSync(join(folder, 'CLAUDE.md')))
    files.set('CLAUDE.md', `# ${p.name}\n\n${p.description}\n\n## Equipe\n\nDelegue cada pedido ao subagente certo:\n\n${p.departments.map(d => `### ${d.name}\n\n${[d.managerKey, ...d.agentKeys].flatMap(k => p.agents.filter(a => a.key === k && a.kind !== 'main')).map(a => `- \`${a.key}\`: ${a.description}`).join('\n')}`).join('\n\n')}\n`)

  const clash = [...files.keys()].filter(f => existsSync(join(folder, f)))
  if (clash.length) throw new Error(`A pasta já tem arquivos que seriam sobrescritos (${clash.slice(0, 3).join(', ')}). Escolha uma pasta vazia ou use "Importar".`)
  for (const [rel, text] of files) { const f = join(folder, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, text, { flag: 'wx' }) }
  return [...files.keys()]
}
