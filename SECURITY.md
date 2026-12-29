# Segurança

## Princípios
- **Só age quando você manda.** A empresa trabalha por uma ordem sua na aba do Claude ou por uma rotina que você aprovou. Não existe botão nem canal para editar agentes, skills ou memórias de uma empresa pronta, e um agente que tente mudar instruções ou permissões precisa da sua aprovação. Pedidos fora do contrato são recusados no processo principal, não só na interface.
- **Interfaces oficiais.** O ATLAS não lê cookies, tokens nem dados do navegador.
- **Dados locais.** Banco, registros e backups ficam no computador. Saem só o que vai à Anthropic (conversas, entrevista e dados usados no trabalho), o que os agentes fazem nas conexões e nos sites que você liberou, e a busca de versões no GitHub, que não envia dados seus.

## Proteções
| Risco | Proteção |
|---|---|
| Vazamento da chave da API | Cifrada pelo cofre do Windows (DPAPI) em `claude.key`; nunca volta à interface; a chave salva só é enviada a `https://api.anthropic.com` |
| Aprovar sem ver | O pedido aparece inteiro, com caracteres invisíveis revelados; se não couber, não pode ser aprovado no ATLAS. Os botões travam por um instante quando a lista muda. O conteúdo fica só na memória |
| Aprovação sem decisão | Fechar o ATLAS, perder a conexão ou não responder nunca aprova: a pergunta continua no Claude Code |
| Pasta de projeto vinda de outra pessoa | Os `settings.json` da pasta não são carregados: comandos automáticos, permissões e troca de servidor definidos neles não valem. `CLAUDE.md`, regras e skills entram só como texto |
| Agente fazendo mais do que devia | O processo principal julga cada ferramenta; na dúvida, pergunta. Mesmo no modo Autônomo, pedem aprovação: comandos, envios, botões e formulários de sites, arquivos executáveis, `.claude`, `CLAUDE.md` e tudo fora da pasta da empresa. Empresas novas começam nele. No modo Tudo automático, comandos comuns, conexões e formulários passam sem perguntar, mas enviar dados por comando, sair da pasta e rodar código embutido perguntam (veja [Limites](#limites)) |
| Gasto sem controle | Pela chave da API, só passam sem perguntar as gerações dentro do limite por geração e por dia que você define. O agente não muda o limite. A conexão oficial do Higgsfield, cobrada em créditos, pergunta sempre |
| Arquivos na interface | O protocolo `atlas://arquivo` entrega só imagem, áudio, vídeo e PDF, de dentro da pasta de uma empresa aberta. HTML aparece sem scripts |
| Página maliciosa dando ordens | O conteúdo de sites é tratado como dado. Campos de senha não são preenchidos por agentes, endereços da rede local e endereços longos sempre perguntam |
| Navegador embutido | Processo isolado, sem Node nem ponte com o ATLAS, sem downloads nem permissões, sem acesso à rede local, nem por um nome público que aponte para ela, com sessão separada por empresa |
| Vazamento de conexões | Tokens cifrados pelo DPAPI em `conexoes/`, fora da interface, do banco e dos registros; os agentes recebem as ferramentas, nunca o token. Login com PKCE e retorno só em `127.0.0.1`, com conferência de origem |
| Banco alterado | PostgreSQL só com consultas, em transações de leitura. Fora deste computador, exige conexão cifrada com certificado conferido. Usuário administrador do servidor é recusado |
| Atualização adulterada | Só versões publicadas no repositório do projeto, com SHA-256 conferido ao baixar e de novo ao instalar. Nada é baixado ou instalado sem clique |
| Segredos em registros | Texto com cara de credencial é trocado por `[REDACTED]` antes de gravar |
| Código malicioso na interface | Sandbox, `contextIsolation`, sem Node, política de conteúdo sem rede externa nem script embutido |
| Eventos forjados | Servidor só em `127.0.0.1`, token por sessão, recusa pedidos de navegador (`Origin`) e de outro `Host`, limite de 8 MB |
| Adulteração do executável | Integridade do pacote verificada; `--inspect`, `NODE_OPTIONS` e modo Node desligados |

## O que o ATLAS grava fora da própria pasta
- `.claude/settings.local.json` do projeto, só ao ligar o tempo real. Os avisos saem ao fechar o ATLAS ou remover a sessão. Na primeira vez, se o arquivo já existir, uma cópia fica em `settings.local.json.atlas-backup`.
- Um projeto novo, na pasta que você escolher, quando a empresa nasce de uma entrevista ou conversa.
- `.claude/agent-memory/<agente>/MEMORY.md` e a linha `memory: project` nos agentes do projeto que não têm memória. Agentes da sua pasta de usuário não são alterados.
- Nada da memória das sessões: o `MEMORY.md` de cada uma, com as anotações do Claude e as últimas 100 mensagens, fica em `sessoes/` na pasta de dados do ATLAS, sem cifra, e sai junto com a sessão. Texto com cara de credencial é trocado por `[REDACTED]`.
- As skills da pasta que você escolher, copiadas para `.claude/skills/`. A cópia perde as permissões (`allowed-tools`) e os comandos automáticos (`hooks`), não leva arquivos ocultos, programas nem chaves, e nunca troca uma skill existente. O que a skill mandar fazer passa pelas mesmas aprovações.
- Os documentos e links que você envia, copiados para `documentos/`, e o que os agentes produzem na pasta da empresa.

## Login com a conta do Claude
O ATLAS abre o login do Claude Code oficial já instalado (`claude auth login`). A senha é digitada na página da Anthropic e a credencial fica no Claude Code. O ATLAS só pergunta se há login e qual é o plano; não lê, recebe nem grava a credencial, e descarta o e-mail. As chamadas passam pelo mesmo programa, sem alteração. Na entrevista, as ferramentas de arquivo e terminal ficam desligadas; no trabalho da empresa, seguem as regras de aprovação acima. Os limites do plano vêm do próprio Claude Code, pelo SDK oficial, só como porcentagem e horário de renovação.

**Limite de uso.** Os [termos da Anthropic](https://code.claude.com/docs/en/legal-and-compliance) não permitem que terceiros ofereçam o login do claude.ai em seus aplicativos sem aprovação prévia. **O ATLAS não tem essa aprovação.** A Anthropic pode restringir esse uso sem aviso; se preferir o caminho indicado por ela, use uma chave da API.

## Limites
**Tudo automático confia nos agentes.** Eles rodam comandos com o seu usuário do Windows e enviam mensagens pelas conexões sem perguntar. O ATLAS ainda pergunta quando reconhece dinheiro, exclusão em massa, envio de dados por comando, caminhos fora da pasta, segredos, mudanças no sistema e nas permissões do agente. Programas e scripts perguntam até você liberar; depois disso, fazem o que o código deles mandar. Esse reconhecimento lê o texto do comando: não analisa o que um programa ou script faz por dentro e não é uma barreira contra um texto malicioso. Para trabalhar com sites ou documentos em que você não confia, use Autônomo ou Pedir aprovação.

No modo Autônomo, um agente pode ler sites e consultar conexões sem perguntar. As regras reduzem o risco de um texto malicioso levar dados para fora, mas não o eliminam: conecte só o necessário. As autorizações feitas pelo Composio ficam guardadas nele, não no ATLAS. O PostgreSQL deve usar um usuário só de leitura. A conferência da rede local acontece antes de cada acesso; um site que mude de endereço nesse instante ainda poderia escapar dela.

Outro programa rodando com o seu usuário do Windows pode ler o que você lê, inclusive o token local. O instalador ainda não é assinado, então a conferência da atualização depende da conta do GitHub que publica as versões.

## Relatar uma falha
Use [Relatar uma vulnerabilidade](https://github.com/Jaolimas/atlas-workforce/security/advisories/new), que chega em particular a quem mantém o projeto. Não abra um relato público. Diga a versão, os passos e o impacto, e não inclua chaves nem dados de projetos.
