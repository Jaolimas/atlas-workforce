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

**Tempo real:** hooks HTTP oficiais, gravados em `.claude/settings.local.json` com o seu clique. O ATLAS responde sempre com corpo vazio e nunca decide nada pelo Claude.

**Histórico:** funções de leitura do Agent SDK.

## Chat
SDK oficial da Anthropic, com chave da API ou credenciais da API já configuradas no computador. O modelo recebe só ferramentas de consulta. O login do claude.ai não é oferecido, porque aplicativos de terceiros não podem usá-lo.

## Outras ferramentas
Qualquer programa local pode enviar eventos. Veja [EVENTOS.md](EVENTOS.md). Para uma origem nova dentro do ATLAS, implemente `AgentRuntime` (`core/runtimes/types.ts`), que tem só `start` e `stop`: um adaptador observa, não comanda.
