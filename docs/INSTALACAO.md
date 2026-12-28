# Instalação

Requer Windows 10 ou 11 de 64 bits e uma placa de vídeo com WebGL 2.

1. Execute `ATLAS-Setup-0.1.0.exe`.
2. Se aparecer o aviso do SmartScreen, é porque o instalador não é assinado. Confira se o arquivo veio de quem você confia, clique em **Mais informações** e em **Executar assim mesmo**.
3. Escolha a pasta e conclua. A instalação vale para o seu usuário e não pede administrador.

## Onde ficam os dados
Em `%APPDATA%\ATLAS`: banco `atlas.db`, pasta `backups` (as cinco cópias mais recentes), pasta `logs` e a chave cifrada `claude.key`.

## Desinstalar
Use **Aplicativos instalados** no Windows. Seus dados são mantidos; para apagá-los, exclua `%APPDATA%\ATLAS`.

## Problemas comuns
| Sintoma | O que fazer |
|---|---|
| "Tempo real desligado" | Clique em **Ligar tempo real** e inicie uma nova sessão do Claude Code no projeto |
| Personagens não trabalham | Só há movimento de trabalho quando o Claude Code está ativo naquele projeto |
| Imagem lenta | Em Configurações, escolha qualidade Baixa |
| Chave recusada | Confira a chave e os créditos em platform.claude.com; planos do claude.ai são cobrados à parte |
| O aplicativo não abre | Envie `logs\atlas.log` a quem mantém o projeto |
