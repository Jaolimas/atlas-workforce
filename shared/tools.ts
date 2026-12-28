const OWN: Record<string, string> = { mcp__navegador__abrir: 'Abrir um site', mcp__navegador__ler: 'Ler a página', mcp__navegador__clicar: 'Clicar na página', mcp__navegador__preencher: 'Preencher um campo', mcp__navegador__voltar: 'Voltar uma página', mcp__navegador__rolar: 'Rolar a página', mcp__atlas__criar_rotina: 'Criar uma rotina diária', mcp__atlas__remover_rotina: 'Remover uma rotina', mcp__atlas__pedir_documento: 'Pedir um documento', mcp__atlas__pedir_conexao: 'Pedir uma conexão', mcp__atlas__conexoes: 'Ver as conexões' }
/** Nome legível de uma ferramenta. As do Claude Code ficam como são: a pessoa as vê assim em outros lugares. */
export function toolLabel(tool: string): string {
  if (OWN[tool]) return OWN[tool]
  const m = /^mcp__(.+?)__(.+)$/.exec(tool); if (!m) return tool
  const s = m[1].replace(/^claude_ai_/, '').replaceAll('_', ' '); return `${s[0].toUpperCase()}${s.slice(1)}: ${m[2].replace(/[_-]+/g, ' ')}`
}
