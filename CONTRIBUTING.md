# Como contribuir

1. Prepare o ambiente com [docs/DESENVOLVIMENTO.md](docs/DESENVOLVIMENTO.md).
2. Faça uma mudança por vez e acrescente um teste que falhe sem ela.
3. Rode `npm run typecheck`, `npm test` e `npm run e2e`. Se mexer no motor, rode também `npm run perf`.
4. Registre o que muda para quem usa em [CHANGELOG.md](CHANGELOG.md).

## Regras do projeto
- **Nada de atividade inventada.** Um personagem só trabalha se houver um evento. Dados simulados levam a marca de demonstração.
- **Só agir com ordem da pessoa.** Não crie canal que edite agentes, skills ou memórias. Ferramenta nova passa por `core/company/policy.ts` e, na dúvida, pergunta. Aprovar e recusar só valem para um pedido em espera, mostrado inteiro.
- **Sem agentes inventados.** Uma dedução, como a de gerente, aparece como proposta.
- **Só integrações oficiais**, sem extrair credenciais.
- **Arte original.** Não copie código ou imagens de outros projetos. A pasta `escritorios` é referência visual.
- Textos da interface em português, curtos e diretos.
