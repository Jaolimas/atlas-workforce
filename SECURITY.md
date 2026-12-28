# Segurança

## Princípios
- **Somente leitura.** Não existe canal para criar, editar ou excluir agentes, skills, memórias ou aprovações. Pedidos fora do contrato são recusados no processo principal, não só na interface.
- **Interfaces oficiais.** O ATLAS não lê cookies, tokens nem dados do navegador.
- **Dados locais.** Banco, registros e backups ficam no computador. A única saída é o chat, que envia à Anthropic a conversa e os dados consultados para responder.

## Proteções
| Risco | Proteção |
|---|---|
| Vazamento da chave da API | Cifrada pelo cofre do Windows (DPAPI) em `claude.key`; nunca volta à interface; a chave salva só é enviada a `https://api.anthropic.com` |
| Segredos em registros | Texto com cara de credencial é trocado por `[REDACTED]` antes de gravar |
| Código malicioso na interface | Sandbox, `contextIsolation`, sem Node, política de conteúdo sem rede externa nem script embutido |
| Eventos forjados | Servidor só em `127.0.0.1`, token por sessão, recusa pedidos de navegador (`Origin`) e de outro `Host`, limite de 8 MB |
| Adulteração do executável | Integridade do pacote verificada; `--inspect`, `NODE_OPTIONS` e modo Node desligados |

## O que o ATLAS grava fora da própria pasta
- `.claude/settings.local.json` do projeto, só ao ligar o tempo real. Os avisos saem ao fechar o ATLAS ou remover a sessão. Na primeira vez, se o arquivo já existir, uma cópia fica em `settings.local.json.atlas-backup`.
- Um projeto novo, na pasta que você escolher, quando a empresa nasce de uma conversa.

## Limites
Outro programa rodando com o seu usuário do Windows pode ler o que você lê, inclusive o token local. O instalador ainda não é assinado.

## Relatar uma falha
Avise em particular quem mantém o projeto, sem abrir um relato público. Diga a versão, os passos e o impacto, e não inclua chaves nem dados de projetos.
