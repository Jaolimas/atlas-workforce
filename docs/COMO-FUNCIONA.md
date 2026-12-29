# Como o ATLAS funciona

O ATLAS transforma agentes de IA em uma empresa que você vê e comanda. Você escreve um pedido, os agentes trabalham no seu computador e cada passo real aparece como movimento em um prédio 3D.

**Nesta página:** [ideia geral](#a-ideia-geral) · [vocabulário](#vocabulário) · [criar uma empresa](#1-criar-uma-empresa) · [dar uma ordem](#2-dar-uma-ordem) · [permissões](#3-permissões) · [avaliações](#4-avaliações) · [prédio](#5-o-prédio) · [arquivos e navegador](#6-arquivos-e-navegador) · [conexões](#7-conexões) · [rotinas](#8-rotinas) · [memória](#9-memória) · [limites do plano](#10-limites-do-plano) · [conta ou chave](#conta-do-claude-ou-chave-da-api) · [seus dados](#onde-ficam-os-seus-dados) · [por dentro](#por-dentro) · [o que ele não faz](#o-que-o-atlas-não-faz)

## A ideia geral

```mermaid
flowchart TB
  Voce["Você"] -->|escreve um pedido| Chat["Aba do Claude"]
  Chat --> Coord["Claude, que coordena"]
  Coord -->|passa tarefas| Agentes["Agentes da empresa"]
  Agentes -->|querem usar uma ferramenta| Regras{"Regras de permissão"}
  Regras -->|liberado| Trabalho["Arquivos, sites, comandos e conexões"]
  Regras -->|precisa de você| Pedido["Pedido de aprovação"]
  Pedido -->|aprovar ou recusar| Voce
  Agentes -->|cada passo vira um evento| Predio["Prédio 3D e histórico"]
```

O ATLAS não tem um modelo de IA próprio. Quem pensa é o Claude, e quem executa é o [Claude Code](https://code.claude.com/docs) instalado no seu computador. O ATLAS monta a equipe, entrega os pedidos, aplica as regras de permissão e mostra o que acontece.

## Vocabulário

| No ATLAS | O que é de verdade |
|---|---|
| Empresa | Uma pasta do seu computador com um projeto do Claude Code |
| Sessão | Uma vaga do ATLAS com uma empresa, a conversa e a memória dela. Cabem três |
| Departamento | Um grupo de agentes. Cada um ocupa um andar, até dez |
| Agente | Um subagente do Claude Code, descrito em `.claude/agents/`. Até dez por andar, mais um gerente opcional |
| Skill | Um texto com instruções de como fazer algo, em `.claude/skills/` |
| Conexão | Acesso a um serviço de fora, como Gmail ou Notion |
| Evento | O registro de algo que aconteceu: tarefa iniciada, ferramenta usada, aprovação pedida |

## 1. Criar uma empresa

Há quatro origens:

| Origem | O que acontece |
|---|---|
| **Do zero** | Uma entrevista pergunta sobre o negócio. As respostas podem ter arquivos, pastas inteiras e links |
| **Uma pasta** | O ATLAS lê os agentes que já existem em um projeto do Claude Code |
| **Uma conversa** | Você descreve a empresa e o Claude propõe a equipe |
| **Demonstração** | 110 agentes fictícios, para conhecer o programa. Nada é executado |

Na entrevista, a primeira etapa é sempre igual e as seguintes dependem das suas respostas, em até oito etapas. No fim aparece uma **proposta**, com departamentos, gerentes, agentes e skills. Enquanto você revisa, dois trabalhos rodam em segundo plano: um escolhe o modelo do Claude mais adequado a cada agente, e outro lista as conexões e os documentos que vão faltar.

Você ajusta, escolhe o estilo do escritório e confirma. Só então o ATLAS cria os arquivos na pasta que você indicar.

Depois de criada, **a estrutura fica travada**. Não há botão nem canal interno para mudar agentes ou departamentos, e o próprio banco de dados recusa a alteração. Para mudar a equipe, altere o projeto no Claude Code e crie outra sessão.

## 2. Dar uma ordem

Na aba **Chat Claude**, escreva o que quer, como "encontre dez vagas de analista e salve em uma planilha".

1. O Claude recebe o pedido junto com o quadro da equipe, as regras da empresa, as conexões prontas e a memória da sessão.
2. Ele passa as tarefas aos agentes certos.
3. Cada agente trabalha com as próprias instruções, ferramentas, skills e memória.
4. Se faltar algo, um cartão aparece na conversa: enviar um **documento**, fazer uma **conexão**, responder a uma **pergunta** ou **avaliar** um resultado.
5. Os resultados são gravados na pasta da empresa, e o Claude responde com um resumo.

Você pode parar a qualquer momento. A conversa continua de onde estava quando o ATLAS é reaberto.

## 3. Permissões

Antes de um agente usar uma ferramenta, o processo principal do ATLAS decide se libera ou pergunta. **Na dúvida, pergunta.** Há três modos, escolhidos por empresa:

| Ação | Pedir aprovação | Autônomo (padrão em empresas novas) | Tudo automático |
|---|---|---|---|
| Pesquisar e abrir sites | Pergunta | Libera | Libera |
| Gravar documentos na pasta da empresa | Pergunta | Libera | Libera |
| Comandos comuns, conexões e formulários | Pergunta | Pergunta | Libera |
| Rodar programas e scripts | Pergunta | Pergunta | Pergunta, e você pode liberar |
| Enviar dados por comando, sair da pasta da empresa, código dentro do comando | Pergunta | Pergunta | Pergunta |
| Gerar mídia pela chave do Open Higgsfield | Pergunta, e você pode liberar até um limite | Igual | Igual |
| Gerar mídia pela conexão oficial do Higgsfield | Pergunta | Pergunta | Pergunta |
| Compras, mudanças em anúncios, publicar no GitHub, exclusões em conexões e sites, apagar em massa | Pergunta | Pergunta | Pergunta |
| Senhas, sistema do computador e permissões do próprio agente | Pergunta | Pergunta | Pergunta |

O pedido mostra o conteúdo inteiro do que será feito. Fechar o ATLAS ou não responder nunca conta como aprovação.

> [!WARNING]
> No modo Tudo automático, os agentes rodam comandos com o seu usuário do Windows. O ATLAS reconhece ações perigosas pelo texto do comando, mas não analisa o que um programa faz por dentro. Para lidar com sites ou documentos em que você não confia, use Pedir aprovação ou Autônomo. Veja os [limites](../SECURITY.md#limites).

## 4. Avaliações

Aprovar uma ferramenta é diferente de aprovar um **resultado**. Roteiro, áudio, vídeo e versão final param na conversa, em qualquer modo, com o arquivo pronto para ler, ouvir ou assistir. Você aprova ou diz o que mudar, e o agente refaz.

Se o Claude tentar encerrar sem mostrar um áudio, vídeo ou roteiro novo, o ATLAS o lembra uma vez de pedir a avaliação.

## 5. O prédio

![Prédio completo, em modo de demonstração](imagens/predio.jpg)

O estado de cada personagem vem só de eventos reais:

| Estado | Significa |
|---|---|
| Trabalhando | Há uma tarefa em andamento |
| Aguardando | Espera a sua resposta |
| Livre | Está sem tarefa. O passeio pelo escritório é só animação e nunca entra no histórico |
| Com erro | A última tarefa falhou |
| Desconectado | Não há sinal do projeto |

Dá para ver o prédio, um andar ou todos de uma vez, e seguir um agente com a câmera. Clicar em um personagem abre o perfil, a atividade, as tarefas, as skills e a memória dele.

O que você pede pela aba do Claude aparece sozinho. Para ver também o que é feito no Claude Code fora do ATLAS, use **Ligar tempo real**: isso grava avisos (hooks) na configuração local do projeto, retirados quando o ATLAS fecha.

## 6. Arquivos e navegador

- **Trabalho** mostra o texto enquanto é escrito e o navegador que os agentes usam, ao vivo. Você pode assumir o navegador, por exemplo para entrar em uma conta. Os agentes não preenchem campos de senha, cartão ou código.
- **Arquivos** reúne tudo o que foi gerado em cada sessão, com o autor, busca e filtro por tipo. Texto, imagem, áudio, vídeo e PDF abrem no próprio programa.

## 7. Conexões

Em **Conexões**, cada serviço traz o passo a passo. Alguns usam o login na página do próprio serviço, outros uma chave ou uma pasta. As autorizações ficam cifradas pelo Windows, e os agentes recebem as ferramentas do serviço, nunca a chave. Cada conexão só vale nas empresas em que você a ligar. A lista completa está em [integrações](INTEGRACOES.md#conexões).

## 8. Rotinas

Uma rotina é um pedido que se repete todo dia em um horário. Ela só roda com o ATLAS aberto. Se ele estava fechado na hora, a rotina do dia roda quando você abrir.

## 9. Memória

| Memória | O que guarda | Onde fica |
|---|---|---|
| De cada sessão | Decisões, preferências, pendências e as últimas 100 mensagens | `MEMORY.md`, na pasta de dados do ATLAS |
| De cada agente | O que aquele agente aprendeu | Em geral, `.claude/agent-memory/<agente>/MEMORY.md`, no projeto |

Uma sessão não vê a memória da outra. Para mudar, peça na conversa: "lembre que…" ou "esqueça que…". Limpar a conversa mantém as anotações da sessão.

## 10. Limites do plano

Com a conta do Claude, a barra acima do prédio mostra quanto foi usado, quanto resta e quando renova. O Claude informa só a porcentagem, não a quantidade de tokens.

## Conta do Claude ou chave da API

| | Conta do Claude | Chave da API |
|---|---|---|
| Criar empresas | Sim | Sim |
| Perguntar sobre agentes e resultados | Sim | Sim |
| Mandar a empresa trabalhar | Sim | Não, na versão atual |
| Cobrança | Conta no limite do seu plano | Por uso, na API |

A Anthropic não permite o login da conta em aplicativos de terceiros sem aprovação, que o ATLAS não tem, e pode restringir esse uso. Veja [segurança](../SECURITY.md#login-com-a-conta-do-claude).

## Onde ficam os seus dados

| Dado | Lugar |
|---|---|
| Banco, conversas, histórico e memória das sessões | `%APPDATA%\ATLAS`, no seu computador |
| Chave da API e autorizações das conexões | Na mesma pasta, cifradas pelo Windows |
| Agentes, skills, documentos e resultados | Na pasta da empresa |

O ATLAS não tem servidor próprio. Saem do computador só o que vai ao Claude para ele trabalhar, o que os agentes fazem em sites e conexões, e a busca de versões novas no GitHub. Os detalhes estão em [segurança](../SECURITY.md).

## Por dentro

```mermaid
flowchart TB
  subgraph App["Aplicativo ATLAS"]
    UI["Interface: React e Three.js, isolada, sem acesso a arquivos ou à rede"]
    Main["Processo principal: confere cada pedido"]
    DB[("SQLite")]
    UI <-->|canais fixos e validados| Main
    Main --> DB
  end
  Main <-->|Agent SDK| CC["Claude Code"]
  CC -->|hooks em 127.0.0.1| Main
  CC <--> Claude["Claude"]
  CC <--> Pasta["Pasta da empresa"]
  Main <-->|MCP| Servicos["Serviços conectados"]
```

O caminho de um pedido:

1. A interface envia o texto por um canal fixo. O processo principal valida o formato e recusa o que estiver fora do contrato.
2. O **condutor** (`core/company/conductor.ts`) inicia o Claude Code na pasta da empresa, com os agentes, as conexões e a memória da sessão.
3. Cada uso de ferramenta que exige permissão passa por `core/company/policy.ts`, que libera ou cria um pedido para você.
4. Cada passo é traduzido para um evento padrão, gravado no SQLite e enviado à tela.
5. O motor 3D recebe os estados e move os personagens.

Outros programas também podem enviar eventos ao ATLAS, pelo formato descrito em [eventos](EVENTOS.md). Para o mapa do código, veja a [arquitetura](../ARCHITECTURE.md).

## O que o ATLAS não faz

- Não funciona sem internet nem sem acesso ao Claude, fora a demonstração.
- Não trabalha com o programa fechado.
- Não garante que as respostas estejam certas: confira o que for importante.
- Não roda em Mac ou Linux.
- Não tem instalador assinado, então o Windows pode mostrar um aviso.

O ATLAS é um projeto independente. Não é feito, apoiado nem patrocinado pela Anthropic. Claude e Claude Code são marcas dela.
