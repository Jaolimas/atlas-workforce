# Segurança

## Princípios
- **Só responde ao que foi pedido.** Não existe canal para criar, editar ou excluir agentes, skills ou memórias de uma empresa pronta. A única ação sobre um agente é aprovar ou recusar um pedido que o Claude Code fez e ainda está esperando. Pedidos fora do contrato são recusados no processo principal, não só na interface.
- **Interfaces oficiais.** O ATLAS não lê cookies, tokens nem dados do navegador.
- **Dados locais.** Banco, registros e backups ficam no computador. Saem só o que vai à Anthropic (conversas, entrevista e dados consultados para responder) e a busca de versões no GitHub, que não envia dados seus.

## Proteções
| Risco | Proteção |
|---|---|
| Vazamento da chave da API | Cifrada pelo cofre do Windows (DPAPI) em `claude.key`; nunca volta à interface; a chave salva só é enviada a `https://api.anthropic.com` |
| Aprovar sem ver | O pedido aparece inteiro, com caracteres invisíveis revelados; se não couber, não pode ser aprovado no ATLAS. Os botões travam por um instante quando a lista muda. O conteúdo fica só na memória |
| Aprovação sem decisão | Fechar o ATLAS, perder a conexão ou não responder nunca aprova: a pergunta continua no Claude Code |
| Atualização adulterada | Só versões publicadas no repositório do projeto, com SHA-256 conferido ao baixar e de novo ao instalar. Nada é baixado ou instalado sem clique |
| Segredos em registros | Texto com cara de credencial é trocado por `[REDACTED]` antes de gravar |
| Código malicioso na interface | Sandbox, `contextIsolation`, sem Node, política de conteúdo sem rede externa nem script embutido |
| Eventos forjados | Servidor só em `127.0.0.1`, token por sessão, recusa pedidos de navegador (`Origin`) e de outro `Host`, limite de 8 MB |
| Adulteração do executável | Integridade do pacote verificada; `--inspect`, `NODE_OPTIONS` e modo Node desligados |

## O que o ATLAS grava fora da própria pasta
- `.claude/settings.local.json` do projeto, só ao ligar o tempo real. Os avisos saem ao fechar o ATLAS ou remover a sessão. Na primeira vez, se o arquivo já existir, uma cópia fica em `settings.local.json.atlas-backup`.
- Um projeto novo, na pasta que você escolher, quando a empresa nasce de uma entrevista ou conversa.

## Login com a conta do Claude
O ATLAS abre o login do Claude Code oficial já instalado (`claude auth login`). A senha é digitada na página da Anthropic e a credencial fica no Claude Code. O ATLAS só pergunta se há login e qual é o plano; não lê, recebe nem grava a credencial, e descarta o e-mail. As chamadas passam pelo mesmo programa, sem alteração, com ferramentas de arquivo e terminal desligadas.

**Limite de uso.** Os [termos da Anthropic](https://code.claude.com/docs/en/legal-and-compliance) não permitem que terceiros ofereçam o login do claude.ai em seus aplicativos sem aprovação prévia. O uso pessoal com o seu próprio Claude Code é uma coisa; distribuir o ATLAS com essa opção é outra. Antes de abrir o projeto ao público, obtenha a aprovação ou mantenha só a chave da API.

## Limites
Outro programa rodando com o seu usuário do Windows pode ler o que você lê, inclusive o token local. O instalador ainda não é assinado, então a conferência da atualização depende da conta do GitHub que publica as versões.

## Relatar uma falha
Avise em particular quem mantém o projeto, sem abrir um relato público. Diga a versão, os passos e o impacto, e não inclua chaves nem dados de projetos.
