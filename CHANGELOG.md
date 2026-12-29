# Mudanças

## 1.2.1, 29/12/2026
- GitHub: passo a passo completo, com a página do token já preenchida, e aviso claro quando o token está errado.
- Criar, comentar, enviar código ou aceitar um pull request no GitHub pede aprovação em todos os modos.
- Ferramentas de montagem atualizadas.

## 1.2.0, 29/12/2026
Versão de segurança. Recomendada para todos.
- O ATLAS não carrega mais as configurações que vêm dentro da pasta do projeto. `CLAUDE.md`, regras e skills continuam valendo, como texto.
- Empresas novas começam no modo Autônomo. As que já existem mantêm o modo escolhido.
- No modo Tudo automático, passam a perguntar: enviar dados por comando, sair da pasta da empresa, código dentro do comando e endereços muito longos. Programas e scripts perguntam até você liberar.
- Open Higgsfield: limite por geração e por dia, definido por você em Conexões. A conexão oficial do Higgsfield pergunta em toda geração.
- PostgreSQL: conexão cifrada obrigatória fora deste computador, só consultas, e usuário administrador recusado. Uma conexão antiga que não atenda a isso precisa ser refeita.
- Endereços públicos que levam para a rede local são bloqueados no navegador, e mais formatos de senha e chave são ocultados nos registros.

## 1.1.0, 29/12/2026
- Conexões novas: Instagram, TikTok, Meta Ads e TikTok Ads.
- Higgsfield, com login oficial ou com a sua chave da API (a mesma do openhiggsfield.ai). O agente mostra o preço antes, e o resultado aparece em Arquivos.
- Cada conexão nova explica também como usar depois de conectar.
- Criar, ativar ou alterar anúncios pede aprovação em todos os modos, porque pode gastar dinheiro. Exclusões feitas pelo Composio também.

## 1.0.0, 28/12/2026
- Primeira versão pública.
- Explicação completa do programa em [Como o ATLAS funciona](https://github.com/Jaolimas/atlas-workforce/blob/main/docs/COMO-FUNCIONA.md).

## 0.5.0, 28/12/2026
- Cada sessão tem o próprio `memory.md`: decisões, preferências e pendências que o Claude anota, mais as últimas 100 mensagens da conversa. Uma sessão não vê a memória da outra, mesmo quando as duas usam a mesma pasta.
- Botão de memória no Chat Claude e em Sessões. Para mudar, peça na conversa ou edite o arquivo.
- Limpar a conversa mantém as anotações. Remover a sessão apaga o arquivo.
- As anotações que o Claude Code já tinha feito na pasta entram na memória da sessão, sem mudar os arquivos dele. Se duas sessões usam a mesma pasta, elas não são importadas.

## 0.4.1, 28/12/2026
- Limites do plano do Claude acima dos botões de visualização: quanto foi usado, quanto resta e quando renova, nas 5 horas e na semana. Só aparecem com a conta do Claude conectada.

## 0.4.0, 28/12/2026
- Aba Arquivos: tudo o que os agentes geraram, por sessão, com busca e filtro por tipo. Áudio, vídeo, imagem e PDF abrem no próprio programa.
- Arquivos criados por comandos e conexões também são registrados, com o agente que os gerou.
- Modo Tudo automático, agora o padrão, também nas empresas já criadas: a empresa trabalha sem pedir autorização. Compras, exclusões, segredos e mudanças no computador ainda perguntam.
- Avaliações na conversa: roteiro, áudio, vídeo e versão final esperam você aprovar ou pedir ajustes antes da etapa seguinte.
- O menu mostra quantos pedidos esperam você no Chat Claude.

## 0.3.2, 28/12/2026
- Pastas enviadas não têm mais limite de itens nem de tamanho. Só é preciso ter espaço no disco.
- O clipe da aba do Claude oferece Pasta inteira e Arquivos.
- A leitura e a cópia acontecem sem travar a janela. Se o ATLAS fechar no meio da criação de uma empresa, a cópia recomeça ao abrir.
- Skills guardadas em `.claude/skills` dentro da pasta escolhida também são encontradas.

## 0.3.1, 28/12/2026
- Envie uma pasta inteira na entrevista, no que falta para a empresa, nos pedidos dos agentes e na aba do Claude.
- Se a pasta tem skills, todas são instaladas na empresa e os agentes passam a usá-las. As que já existem não são trocadas.
- Links têm um campo próprio, que aceita vários e avisa quando o texto não é um link.
- Dá para escolher vários arquivos na mesma pergunta.

### Limitações conhecidas
- Skills em arquivo `.zip` ou `.skill` não são abertas: envie a pasta descompactada.

## 0.3.0, 28/12/2026
- A aba do Claude comanda a empresa: aciona os agentes, grava documentos e mostra os pedidos de aprovação na própria conversa.
- Modos Pedir aprovação e Autônomo, por empresa, com permissões que você pode lembrar e esquecer.
- A entrevista pede documentos, como o currículo, e um agente aponta as contas e os arquivos que faltam.
- Conexões por MCP com passo a passo: Gmail, Drive, Agenda, Notion, Obsidian, pastas, Slack, WhatsApp Business, ClickUp, Trello, Tavily, Firecrawl, GitHub, Supabase, PostgreSQL, Context7, Figma e Composio.
- Trabalho: texto sendo escrito, documentos e um navegador à vista.
- Rotinas diárias.
- Todo agente do projeto tem um `MEMORY.md`. O ATLAS cria o que faltar e nunca sobrescreve.
- Personagens atravessam uns aos outros e não travam mais no caminho.

### Limitações conhecidas
- Só o Claude principal aparece digitando letra a letra; o texto dos outros agentes chega em blocos.
- Rotinas só rodam com o ATLAS aberto. A do dia roda ao abrir, se o horário já passou.
- Trello e WhatsApp passam pelo Composio. O WhatsApp pessoal não tem caminho oficial.
- Alguns sites, como o login do Google, podem recusar o navegador embutido.
- O login real de Notion, ClickUp, Supabase, Tavily, Firecrawl, Composio e GitHub e um banco PostgreSQL ainda não foram testados com contas.

## 0.2.0, 28/12/2026
- Login com a conta do Claude no primeiro uso, pelo Claude Code oficial. A chave da API continua como alternativa.
- Empresa do zero: uma entrevista por etapas monta áreas, agentes, limites de cada um e a ordem de implementação.
- Um agente em segundo plano escolhe o modelo de cada agente novo (Haiku, Sonnet ou Opus) e explica o motivo. Você pode trocar.
- Aprovar ou recusar pedidos pelo ATLAS, vendo o conteúdo completo e podendo explicar a recusa.
- Botão de atualização no canto inferior esquerdo, com o arquivo conferido antes de instalar.
- Pedidos feitos em paralelo pelo mesmo agente não se confundem mais.

### Limitações conhecidas
- O instalador não tem assinatura digital.
- Com o repositório privado, a atualização só funciona para quem tem acesso e o GitHub CLI conectado.
- Perguntas de múltipla escolha e planos continuam sendo respondidos na janela do Claude Code.

## 0.1.0, 28/12/2026
Primeira versão.

- Prédio isométrico em 3D com 12 plantas em quatro estilos, até 10 andares e 110 personagens.
- Personagens únicos, que trabalham, esperam e descansam conforme eventos reais.
- Importação de projetos do Claude Code, criação por conversa e demonstração identificada.
- Abas de visão geral, empresa, departamentos, agentes, aprovações, atividades, histórico, chat e sessões.
- Até três sessões isoladas, somente leitura.
- Instalador para Windows.

### Limitações conhecidas
- O instalador não tem assinatura digital.
- Atualizações automáticas dependem de um endereço de publicação.
- O chat foi testado com uma API simulada.
