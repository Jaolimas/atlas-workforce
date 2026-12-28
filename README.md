# ATLAS

*Your AI Workforce, Brought to Life.* Aplicativo de Windows que mostra os agentes do Claude Code como uma empresa em um prédio isométrico: cada departamento é um andar, cada agente é um personagem. É somente leitura.

![Prédio completo, em modo de demonstração](docs/imagens/predio.jpg)

As imagens e o [vídeo](docs/imagens/demonstracao.mp4) usam a demonstração embutida, com atividade simulada.

## Instalar
Baixe `ATLAS-Setup-0.1.0.exe` na página de versões (Releases) do repositório e execute. O instalador não tem assinatura digital, então o Windows pode mostrar um aviso do SmartScreen.

## Usar
1. **Criar empresa** e escolher a origem: uma pasta com projeto do Claude Code, uma conversa com o Claude ou a demonstração.
2. Revisar nome, agentes e departamentos, e escolher o estilo do escritório.
3. **Ligar tempo real**, se quiser ver o trabalho acontecer. Isso grava avisos (hooks) em `.claude/settings.local.json` do projeto; eles saem quando o ATLAS fecha.

O chat usa a API da Anthropic, cobrada à parte dos planos do claude.ai. A chave fica cifrada pelo Windows.

## Desenvolver
`npm install`, `npm start`, `npm test`, `npm run e2e`, `npm run perf`, `npm run dist`. 

## Documentação
[Instalação](docs/INSTALACAO.md), [desenvolvimento](docs/DESENVOLVIMENTO.md), [integrações](docs/INTEGRACOES.md), [eventos](docs/EVENTOS.md), [arquitetura](ARCHITECTURE.md), [segurança](SECURITY.md), [como contribuir](CONTRIBUTING.md) e [mudanças](CHANGELOG.md).
