# Desenvolvimento

Requer Node 24 ou mais novo.

| Comando | O que faz |
|---|---|
| `npm install` | Instala as dependências |
| `npm start` | Compila e abre o aplicativo |
| `npm run typecheck` | Confere os tipos |
| `npm test` | Testes de unidade e integração |
| `npm run e2e` | Compila e usa o aplicativo real, de ponta a ponta |
| `npm run perf` | Mede quadros, memória e objetos na GPU com 110 personagens |
| `npm run assets` | Refaz o ícone e as miniaturas de `escritorios` |
| `npm run dist` | Gera o instalador em `release/` |

`npm run perf` usa o que já foi compilado. Os testes usam pastas temporárias e não tocam nos seus dados. Para abrir o aplicativo com outra pasta de dados, defina `ATLAS_DATA_DIR`.

**Laboratório visual:** `npx vite` e abra `/lab.html?style=rural&floors=3&agents=10&view=floor&floor=2` para ver um escritório sem banco nem Electron.

**Imagens:** `node e2e/demo.mjs` refaz as capturas e o vídeo; `node e2e/welcome.mjs` refaz a foto da tela inicial.

## Mudar o banco
Acrescente uma migração ao fim da lista em `core/db.ts`. Nunca altere uma já publicada.

## Publicar uma atualização
1. Aumente `version` em `package.json` e rode `npm run dist`.
2. Crie no GitHub uma versão `vX.Y.Z` com o arquivo `ATLAS-Setup-X.Y.Z.exe`. Rascunhos e pré-lançamentos são ignorados pelo botão de atualização.

`node e2e/isolamento.mjs` abre um projeto com configurações hostis no Claude Code instalado, com chave e servidor falsos, e confere que nada delas vale.

`npm run e2e:conta` testa limites do plano, memória por sessão, login, entrevista, aprovações, avaliações, trabalho, conexões e rotinas com a sua conta real do Claude e gasta um pouco do plano.
