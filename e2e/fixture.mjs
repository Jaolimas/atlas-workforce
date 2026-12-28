/** Projeto de Claude Code fictício, mas com o formato real, para testar a importação. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
export function fixture(root) {
  const put = (p, t) => { const f = join(root, p); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, t) }
  const agent = (dir, name, description, extra = '') => put(`.claude/agents/${dir}/${name}.md`, `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\nVocê cuida de ${description.toLowerCase()}\n`)
  put('CLAUDE.md', '# Padaria Aurora\n\nEquipe de agentes que cuida da padaria.\n')
  put('.claude/skills/precos/SKILL.md', '---\nname: precos\ndescription: Calcula preços de venda\nallowed-tools: Read, Bash\n---\nUse a planilha de custos.\n')
  agent('vendas', 'atendente', 'Responde clientes e registra pedidos', 'tools: Read, Write\nskills: precos\nmemory: project\n')
  agent('vendas', 'gerente-vendas', 'Gerente de vendas, coordena a equipe', 'tools: Read\n')
  agent('producao', 'padeiro', 'Planeja as fornadas do dia', 'tools: Read, Bash\nmodel: haiku\n')
  agent('producao', 'estoquista', 'Controla farinha, fermento e validade')
  put('.claude/agent-memory/atendente/MEMORY.md', '# Memória\n\n- Cliente Bento pede **pão de centeio** às sextas.\n')
}
