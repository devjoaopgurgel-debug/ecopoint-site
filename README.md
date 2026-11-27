# ECOPOINT 2.0 · Sistema web

No Windows x64, o iniciador da demonstração configura PostgreSQL embarcado, 3D privado e contas de teste em loopback. Veja o arquivo de instruções na raiz do ZIP.

Next.js, React, TypeScript e Tailwind. Better Auth usa PostgreSQL, senha com hash da biblioteca e sessões em cookies. Drizzle executa consultas parametrizadas e transações. O saldo fica em uma carteira bloqueada por linha para operações concorrentes e é acompanhado de extrato.

1. Use Node.js 24 e um banco PostgreSQL dedicado. Execute `npm ci`.
2. Crie `.env.local` a partir de `.env.example`. Preencha URL do banco, URL do site e um segredo aleatório do Better Auth. Use a mesma origem no navegador e no arquivo.
3. Rode `npm run db:migrate` e `npm run dev`. A rota inicial abre login e cadastro.
4. Para cadastrar a primeira conta administrativa em um banco novo, confirme o e-mail dessa conta. Defina ECOPOINT_BOOTSTRAP_ADMIN_EMAIL no terminal e rode npm run db:seed. Mudanças posteriores são auditadas no painel.
5. Para recuperação e verificação de e-mail, configure remetente e chave Resend. Defina `REQUIRE_EMAIL_VERIFICATION=true` para exigir confirmação. O provedor real precisa de um remetente verificado e de um teste de entrega antes da publicação.

`npm run build` gera produção. `npm run typecheck` confere tipos. `npm test` executa a suíte sobre um ambiente de teste já iniciado na origem local. Use um banco local com nome iniciado por `ecopoint_`, um papel PostgreSQL restrito para o esquema de demonstração, `DEMO_API_TOKEN` e `ECOPOINT_TEST_MAILBOX` apontando para um arquivo local descartável. O servidor de desenvolvimento grava as mensagens de teste nesse arquivo. Use uma instância isolada, com verificação de e-mail desativada para a suíte padrão. Os testes criam contas sintéticas.

Os dados de captura são sintéticos. Os termos iniciais em `/termos` devem ser revisados pelo responsável antes de abrir cadastros ao público. A exclusão de conta é uma solicitação registrada para análise administrativa.

- [Publicação e variáveis](docs/PUBLICACAO.md)
- [Protocolo da máquina e do simulador](docs/INTEGRACAO.md)
- [Validação de engenharia e roteiro de testes](docs/VALIDACAO_ENGENHARIA.md)

- [Operação final e recuperação](docs/OPERACAO_FINAL.md)
- [Integração demonstrativa online](docs/INTEGRACAO_ONLINE.md)
