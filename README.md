# ATLAS

*Your AI Workforce, Brought to Life.* Aplicativo de Windows que mostra os agentes do Claude Code como uma empresa em um prédio isométrico: cada departamento é um andar, cada agente é um personagem. Você dá as ordens pela aba do Claude, acompanha o trabalho e aprova ou recusa o que eles pedem.

![Prédio completo, em modo de demonstração](docs/imagens/predio.jpg)

**[Como o ATLAS funciona](docs/COMO-FUNCIONA.md)**: a explicação completa, da criação da empresa às permissões, com diagramas.

As imagens e o [vídeo](docs/imagens/demonstracao.mp4) usam a demonstração embutida, com atividade simulada.

## Instalar
Baixe o instalador `ATLAS-Setup` na [página de versões](https://github.com/Jaolimas/atlas-workforce/releases/latest) e execute. Requer Windows 10 ou 11 de 64 bits. Para comandar a empresa, instale também o [Claude Code](https://code.claude.com/docs/en/setup). O instalador não tem assinatura digital, então o Windows pode mostrar um aviso do SmartScreen.

## Usar
1. **Entrar com a sua conta do Claude**, pelo login oficial do Claude Code. Uma chave da API também serve.
2. **Criar empresa** e escolher a origem: do zero, com uma entrevista; uma pasta com projeto do Claude Code; uma conversa; ou a demonstração.
3. Revisar nome, agentes e departamentos, e escolher o estilo do escritório. Nas empresas novas, um agente escolhe em segundo plano o modelo de cada um.
4. **Ligar tempo real**, se quiser ver o trabalho acontecer. Isso grava avisos (hooks) em `.claude/settings.local.json` do projeto; eles saem quando o ATLAS fecha.
5. **Mandar trabalhar** pela aba **Chat Claude**. Ele aciona os agentes, pede o documento ou a conexão que faltar e cria rotinas diárias.
6. **Acompanhar** em **Trabalho**: o texto sendo escrito e o navegador que os agentes usam. Em **Arquivos** fica tudo o que eles geraram, com áudio, vídeo, imagem e PDF abertos no próprio ATLAS.
7. **Aprovar ou recusar** na conversa ou em Aprovações, vendo o pedido inteiro.

![Documento gravado por um agente, com um site de teste](docs/imagens/trabalho.jpg)

Cada sessão tem a própria conversa e o próprio `memory.md`, com o que o Claude deve lembrar. Veja pelo botão de memória no Chat Claude ou em Sessões; para mudar, peça na conversa.

O modo **Tudo automático** é o padrão: a empresa trabalha sozinha e para só para você avaliar roteiro, áudio, vídeo e versão final, com os arquivos na própria conversa. Compras, exclusões, segredos e mudanças no computador ainda pedem você. O modo **Pedir aprovação** pergunta antes de pesquisar, abrir sites e gravar. O modo **Autônomo** libera isso, mas comandos, envios, formulários e mudanças fora da pasta da empresa continuam pedindo você. Rotinas só rodam com o ATLAS aberto. Comandar a empresa exige a conta do Claude; com a chave da API, o chat só consulta.

Com a conta, o uso conta no limite do seu plano, e o ATLAS mostra acima do prédio quanto resta e quando renova. Com a chave, é cobrado pela API. O botão no canto inferior esquerdo busca versões novas.

> **Sobre o login com a conta do Claude:** ele passa pelo Claude Code instalado no seu computador, mas a Anthropic não permite que aplicativos de terceiros ofereçam o login do claude.ai sem aprovação prévia, e o ATLAS não tem essa aprovação. A Anthropic pode restringir esse uso sem aviso. O caminho que ela indica é a chave da API, com a qual o ATLAS, nesta versão, só cria empresas e responde a perguntas. Veja [segurança](SECURITY.md#login-com-a-conta-do-claude).

## Desenvolver
`npm install`, `npm start`, `npm test`, `npm run e2e`, `npm run perf`, `npm run dist`. 

## Documentação
[Como funciona](docs/COMO-FUNCIONA.md), [instalação](docs/INSTALACAO.md), [desenvolvimento](docs/DESENVOLVIMENTO.md), [integrações](docs/INTEGRACOES.md), [eventos](docs/EVENTOS.md), [arquitetura](ARCHITECTURE.md), [segurança](SECURITY.md), [como contribuir](CONTRIBUTING.md) e [mudanças](CHANGELOG.md).

Projeto independente, sem vínculo com a Anthropic. Claude e Claude Code são marcas dela. Licença [MIT](LICENSE).
