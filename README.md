# ATLAS

*Your AI Workforce, Brought to Life.* Aplicativo de Windows que mostra os agentes do Claude Code como uma empresa em um prédio isométrico: cada departamento é um andar, cada agente é um personagem. Você acompanha o trabalho e aprova ou recusa o que eles pedem.

![Prédio completo, em modo de demonstração](docs/imagens/predio.jpg)

As imagens e o [vídeo](docs/imagens/demonstracao.mp4) usam a demonstração embutida, com atividade simulada.

## Instalar
Baixe `ATLAS-Setup-0.2.0.exe` na página de versões (Releases) do repositório e execute. O instalador não tem assinatura digital, então o Windows pode mostrar um aviso do SmartScreen.

## Usar
1. **Entrar com a sua conta do Claude**, pelo login oficial do Claude Code. Uma chave da API também serve.
2. **Criar empresa** e escolher a origem: do zero, com uma entrevista; uma pasta com projeto do Claude Code; uma conversa; ou a demonstração.
3. Revisar nome, agentes e departamentos, e escolher o estilo do escritório. Nas empresas novas, um agente escolhe em segundo plano o modelo de cada um.
4. **Ligar tempo real**, se quiser ver o trabalho acontecer. Isso grava avisos (hooks) em `.claude/settings.local.json` do projeto; eles saem quando o ATLAS fecha.
5. **Aprovar ou recusar** em Aprovações, vendo o pedido inteiro. Também dá para responder na janela do Claude Code: vale a primeira resposta.

Com a conta, o uso conta no limite do seu plano. Com a chave, é cobrado pela API. O botão no canto inferior esquerdo busca versões novas.

> **Antes de distribuir a outras pessoas:** a Anthropic não permite que aplicativos de terceiros ofereçam o login do claude.ai sem aprovação prévia. Peça essa aprovação ou deixe só a chave da API. Veja [segurança](SECURITY.md#login-com-a-conta-do-claude).

## Desenvolver
`npm install`, `npm start`, `npm test`, `npm run e2e`, `npm run perf`, `npm run dist`. 

## Documentação
[Instalação](docs/INSTALACAO.md), [desenvolvimento](docs/DESENVOLVIMENTO.md), [integrações](docs/INTEGRACOES.md), [eventos](docs/EVENTOS.md), [arquitetura](ARCHITECTURE.md), [segurança](SECURITY.md), [como contribuir](CONTRIBUTING.md) e [mudanças](CHANGELOG.md).
