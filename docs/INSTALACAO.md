# Instalação

Requer Windows 10 ou 11 de 64 bits e uma placa de vídeo com WebGL 2.

1. Execute `ATLAS-Setup-0.5.0.exe`.
2. Se aparecer o aviso do SmartScreen, é porque o instalador não é assinado. Confira se o arquivo veio de quem você confia, clique em **Mais informações** e em **Executar assim mesmo**.
3. Escolha a pasta e conclua. A instalação vale para o seu usuário e não pede administrador.

## Onde ficam os dados
Em `%APPDATA%\ATLAS`: banco `atlas.db`, pasta `backups` (as cinco cópias mais recentes), pasta `logs`, pasta `sessoes` (a memória de cada sessão), a chave cifrada `claude.key` e, em `conexoes`, as autorizações cifradas.

## Desinstalar
Use **Aplicativos instalados** no Windows. Seus dados são mantidos; para apagá-los, exclua `%APPDATA%\ATLAS`.

## Problemas comuns
| Sintoma | O que fazer |
|---|---|
| "Tempo real desligado" | Clique em **Ligar tempo real** e inicie uma nova sessão do Claude Code no projeto |
| Personagens não trabalham | Só há movimento de trabalho quando o Claude Code está ativo naquele projeto |
| Imagem lenta | Em Configurações, escolha qualidade Baixa |
| "O Claude Code não foi encontrado" | Instale o [Claude Code](https://code.claude.com/docs/en/setup) e clique em Verificar de novo |
| Atualização diz que o repositório é privado | É preciso ter acesso ao repositório e estar com o GitHub CLI conectado (`gh auth login`) |
| O chat só responde, não executa | Comandar a empresa exige a conta do Claude; com a chave da API ele só consulta |
| Rotina não rodou | O ATLAS precisa estar aberto; a do dia roda ao abrir |
| Um site não deixa entrar | Alguns recusam navegadores embutidos. Prefira a conexão do serviço em **Conexões** |
| Chave recusada | Confira a chave e os créditos em platform.claude.com; planos do claude.ai são cobrados à parte |
| O aplicativo não abre | Envie `logs\atlas.log` a quem mantém o projeto |
