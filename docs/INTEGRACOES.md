# Integrações

## Claude Code
O ATLAS lê, do projeto escolhido:

| Origem | Vira |
|---|---|
| `.claude/agents/**/*.md` | Agentes: nome, descrição, ferramentas, skills, modelo e memória |
| Subpasta dentro de `agents`, ou campo `atlas-department` | Departamento |
| Campo `atlas-manager: true` | Gerente declarado |
| Campo `atlas-role` | Função |
| `.claude/skills` | Skills |
| `.atlas/company.json` | Divisão completa, com prioridade sobre as demais |

Os campos `atlas-*` são opcionais. Sem divisão declarada, todos ficam em um único andar. Um gerente deduzido pelo nome aparece como proposta. Agentes da sua pasta de usuário só entram se você marcar a opção.

```json
{
  "name": "Padaria Aurora",
  "description": "Equipe da padaria",
  "departments": [{ "name": "Vendas", "manager": "gerente-vendas", "agents": ["atendente"] }]
}
```

**Tempo real:** hooks HTTP oficiais, gravados em `.claude/settings.local.json` com o seu clique. O ATLAS responde com corpo vazio, menos quando você aprova ou recusa um pedido. Ele nunca decide sozinho.

**Histórico:** funções de leitura do Agent SDK.

## Conexões
O ATLAS é um cliente MCP. Em **Conexões**, cada serviço mostra o passo a passo:

| Caminho | Serviços |
|---|---|
| Conectores da sua conta do Claude | Gmail, Google Drive, Google Agenda, Slack, Figma |
| Login na página do serviço | Notion, ClickUp, Tavily, Firecrawl, Supabase, Composio |
| Sem conta | Context7 |
| Chave ou endereço, cifrado no computador | GitHub, PostgreSQL (só leitura) |
| Pasta | Obsidian e pastas do computador |
| Pelo Composio | Trello, WhatsApp Business |
| Já incluído | Navegador do ATLAS, no lugar de Playwright e Chrome DevTools |

Google e Figma não aceitam o registro automático de aplicativos, por isso passam pela conta do Claude. Uma conexão só vale para as empresas em que você a ligar. O catálogo fica em `core/mcp/catalog.ts`.

## Chat
Pela conta do Claude, usando o Claude Code oficial instalado, comanda a empresa. Pela API, com chave ou credenciais já configuradas no computador, só consulta. Veja em [segurança](../SECURITY.md#login-com-a-conta-do-claude) a condição da Anthropic para o login com a conta.

## Outras ferramentas
Qualquer programa local pode enviar eventos. Veja [EVENTOS.md](EVENTOS.md). Para uma origem nova dentro do ATLAS, implemente `AgentRuntime` (`core/runtimes/types.ts`), que tem só `start` e `stop`: um adaptador observa e, se o runtime pedir aprovação, entrega o pedido por `ctx.hold`.
