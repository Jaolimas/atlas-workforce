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
| Conectores da sua conta do Claude | Gmail, Google Drive, Google Agenda, Slack, Figma, Meta Ads |
| Login na página do serviço | Notion, ClickUp, Tavily, Firecrawl, Supabase, TikTok Ads, Higgsfield, Composio |
| Sem conta | Context7 |
| Chave ou endereço, cifrado no computador | GitHub, PostgreSQL (só leitura), Open Higgsfield |
| Pasta | Obsidian e pastas do computador |
| Pelo Composio | Trello, WhatsApp Business, Instagram, TikTok |
| Já incluído | Navegador do ATLAS, no lugar de Playwright e Chrome DevTools |

Google, Figma e Meta não aceitam o registro automático do ATLAS, por isso passam pela conta do Claude. O conector da Meta é reconhecido pelo endereço oficial, `https://mcp.facebook.com/ads`, com qualquer nome. O Instagram exige conta profissional.

Em Meta Ads e TikTok Ads, criar, ativar ou alterar qualquer coisa pede a sua aprovação em todos os modos, porque pode gastar dinheiro.

 Uma conexão só vale para as empresas em que você a ligar. O catálogo fica em `core/mcp/catalog.ts`.

### Higgsfield
Há dois caminhos, e cada pessoa usa a própria conta:

- **Higgsfield:** conexão oficial, com login na página do serviço. Usa os créditos do plano.
- **Open Higgsfield:** a chave da API, no formato `id:segredo`, a mesma que o openhiggsfield.ai pede. O ATLAS fala direto com `api.higgsfield.ai`; a chave não passa por outro site. Crie a chave e coloque saldo em [open.higgsfield.ai](https://open.higgsfield.ai/api-keys).

Pela chave, o agente consulta o preço, pede a sua aprovação com o valor máximo e salva o resultado em `gerados/`. Se o preço passar do máximo, nada é gerado. Você pode liberar as próximas gerações no próprio pedido. A liberação vale até o limite por geração e por dia que você define em Conexões, Open Higgsfield (de início, US$ 1 e US$ 5). Acima dele, o ATLAS volta a perguntar. O total do dia soma o máximo aprovado em cada geração, então nunca fica abaixo do gasto real.

A conexão oficial cobra em créditos e não informa o preço em dólar. Por isso pergunta em toda geração.

### GitHub
Usa o servidor MCP oficial do GitHub, com um token criado por você. O botão abre a página com o nome, a validade de 90 dias e as permissões já preenchidos: ler código e escrever em issues e pull requests. Escolha só os repositórios que os agentes podem ver. Para que enviem arquivos, mude Contents para Read and write.

Ler é livre nos modos Autônomo e Tudo automático. Criar, comentar, enviar código ou aceitar um pull request pede a sua aprovação em todos os modos, também pelo Composio. O login direto não é oferecido porque o GitHub não aceita o registro automático do ATLAS.

### PostgreSQL
Use um usuário só de leitura; administradores do servidor são recusados. Fora deste computador, a conexão precisa ser cifrada com certificado conferido. Se o serviço usa um certificado próprio, baixe-o e acrescente `sslmode=verify-full&sslrootcert=caminho` ao endereço.

## Chat
Pela conta do Claude, usando o Claude Code oficial instalado, comanda a empresa. Pela API, com chave ou credenciais já configuradas no computador, só consulta. Veja em [segurança](../SECURITY.md#login-com-a-conta-do-claude) a condição da Anthropic para o login com a conta.

## Outras ferramentas
Qualquer programa local pode enviar eventos. Veja [EVENTOS.md](EVENTOS.md). Para uma origem nova dentro do ATLAS, implemente `AgentRuntime` (`core/runtimes/types.ts`), que tem só `start` e `stop`: um adaptador observa e, se o runtime pedir aprovação, entrega o pedido por `ctx.hold`.
