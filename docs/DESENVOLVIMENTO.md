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

## Ligar as atualizações automáticas
1. Defina `publish` em `electron-builder.yml`, por exemplo `{ provider: generic, url: https://seu-endereco }`.
2. Aumente `version` em `package.json` e rode `npm run dist`.
3. Publique o instalador, o `.blockmap` e o `latest.yml`.

Assine o instalador antes de distribuir ao público.
