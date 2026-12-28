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

**Claude.** Tempo real por hooks HTTP oficiais do Claude Code, recebidos em `127.0.0.1` com token por sessão. Histórico pelas funções de leitura do Agent SDK. Chat pelo SDK da Anthropic, só com ferramentas de consulta.

**3D.** Cada andar custa três chamadas de desenho; a geometria é reaproveitada por modelo e número de mesas; personagens são instâncias com atlas de sprites. O motor pausa com a janela oculta.

**Persistência.** SQLite do Node, com migrações, cinco backups e recuperação automática.

**Segurança.** Interface isolada, sem Node nem rede; pedidos validados com Zod no processo principal; não há canal para alterar agentes. Chave cifrada com DPAPI. O executável recusa `--inspect` e só carrega o pacote íntegro.

**Decisões.** `expo-glass-effect` só existe para React Native no iOS, então o vidro é CSS. Login do claude.ai não é oferecido a aplicativos de terceiros, então o chat usa chave da API. Movimentos de lazer são animação e nunca viram evento.

**Atualizações.** `electron-updater` está ligado no código, mas inativo até `publish` ser definido em `electron-builder.yml`.
