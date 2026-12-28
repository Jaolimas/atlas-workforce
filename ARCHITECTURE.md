# Arquitetura

| Pasta | Papel |
|---|---|
| `shared/` | Tipos, eventos e contrato entre processos |
| `core/` | Regras, SQLite, adaptadores e chat; não depende do Electron |
| `electron/` | Processo principal e ponte (preload) |
| `src/engine/` | Motor 3D em Three.js puro |
| `src/ui/` | Interface em React, com CSS próprio |
| `e2e/` | Testes, medição e gravação no aplicativo real |

**Eventos.** Cada origem é traduzida por um adaptador para `ActivityEvent` (`shared/events.ts`): ID, horário, sessão, agente, tipo, origem e conteúdo. O estado dos personagens deriva só desses eventos.

**Claude.** Tempo real por hooks HTTP oficiais do Claude Code, recebidos em `127.0.0.1` com token por sessão. Histórico pelas funções de leitura do Agent SDK. Chat, entrevista e escolha de modelos pela conta (Agent SDK sobre o Claude Code instalado, `core/claude/account.ts`) ou pela API (SDK da Anthropic). A entrevista e o chat pela API têm só ferramentas de consulta.

**Aprovações.** O hook `PermissionRequest` fica com a resposta HTTP aberta, por até uma hora, até a pessoa decidir (`AtlasService.decide`). O Claude Code mostra a própria pergunta ao mesmo tempo e vale a primeira resposta. Sem decisão, a resposta é vazia, isto é, não interfere.

**Empresa do zero.** As skills em `core/skills/` são a base da entrevista e do roteamento (`core/interview.ts`). O roteamento começa assim que a proposta fica pronta e roda enquanto a pessoa revisa; a criação espera por ele.

**Trabalho.** `core/company/conductor.ts` roda cada ordem no Agent SDK, na pasta da empresa, com os agentes dela. Toda ferramenta passa por `policy.ts`, que libera ou cria um pedido de aprovação. `work.ts` guarda na memória o que está sendo escrito, `documents.ts` lista e mostra arquivos só da pasta, `routines.ts` decide quando rodar. O navegador (`electron/browser.ts`) é um `WebContentsView` por empresa, posicionado sobre a interface.

**Conexões.** `core/mcp/hub.ts` conecta aos servidores e repassa as ferramentas aos agentes por uma ponte no próprio processo, então o token não chega ao modelo. Conectores da conta do Claude são acionados pelo Claude Code.

**Memória.** `core/memory.ts` garante um `MEMORY.md` para cada agente ao abrir a empresa. `core/company/sessionMemory.ts` guarda o de cada sessão, fora do projeto: anotações do Claude e conversa. A memória automática do Claude Code fica desligada nas ordens dadas pelo ATLAS, porque é uma só por pasta.

**3D.** Cada andar custa três chamadas de desenho; a geometria é reaproveitada por modelo e número de mesas; personagens são instâncias com atlas de sprites. O motor pausa com a janela oculta.

**Persistência.** SQLite do Node, com migrações, cinco backups e recuperação automática.

**Segurança.** Interface isolada, sem Node nem rede; pedidos validados com Zod no processo principal; não há canal para editar agentes; `decide` só responde a pedidos em espera. Chaves e tokens cifrados com DPAPI. O executável recusa `--inspect` e só carrega o pacote íntegro.

**Decisões.** `expo-glass-effect` só existe para React Native no iOS, então o vidro é CSS. O login com a conta passa pelo Claude Code oficial e exige aprovação da Anthropic antes de o ATLAS ser distribuído (veja `SECURITY.md`). Movimentos de lazer são animação e nunca viram evento.

**Atualizações.** `core/updater.ts` lê as versões do GitHub, confere o SHA-256 e abre o instalador depois do clique. Com o repositório privado, usa o GitHub CLI de quem tem acesso, sem ver o token.
