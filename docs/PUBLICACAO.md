# Publicação do ECOPOINT

Crie dois projetos independentes na Vercel, com Node.js 24 e raízes `ECOPOINT_SITE` e `ECOPOINT_3D_PRIVADO`. Use ambientes e bancos distintos para produção e prévias. A demonstração vinculada a contas só funciona no banco isolado do iniciador Windows.

## Site e Neon

1. Crie uma branch ou banco Neon de produção. Configure `DATABASE_URL` com a conexão pooled e `DATABASE_URL_DIRECT` com a conexão direta no terminal responsável pelas migrações. Execute `npm ci` e `npm run db:migrate` a partir da pasta do site. As migrações são versionadas e interrompem a execução se um arquivo já aplicado tiver mudado. A migração 002 arquiva o catálogo antigo e preserva o histórico.
2. Configure `BETTER_AUTH_URL` com a origem HTTPS do site, `BETTER_AUTH_SECRET` com um segredo independente e aleatório, `RESEND_API_KEY`, `MAIL_FROM` com domínio validado e `REQUIRE_EMAIL_VERIFICATION=true`. A autenticação de produção na Vercel exige verificação e configuração de envio. Valide cadastro, recuperação e entrega de e-mail antes de divulgar o site.
3. Cadastre a primeira conta administrativa e verifique seu e-mail. Defina ECOPOINT_BOOTSTRAP_ADMIN_EMAIL no terminal e execute npm run db:seed no banco escolhido. As demais concessões e remoções são auditadas no painel.
4. Configure `ECOPOINT_CERT_SIGNATURES_APPROVED=true` para as novas emissões com o modelo já autorizado pelos três fundadores. Mantenha `resources/certificate/signed.png` sob os recursos de servidor. A rota privada gera o PDF em memória com o nome e a data registrados. Confirme a emissão e o download no ambiente publicado.
5. Se for disponibilizar a demonstração anônima no 3D hospedado, crie um papel PostgreSQL com login dedicado, sem associação a administradores. Conceda somente acesso ao esquema demonstrativo e à tabela anônima:

```sql
GRANT USAGE ON SCHEMA demo TO ecopoint_demo;
GRANT SELECT, INSERT, UPDATE ON demo.operations TO ecopoint_demo;
```

Configure `DEMO_DATABASE_URL` com esse papel e verifique que ele recebe erro de permissão ao ler `public.point_wallets`. Use `DEMO_API_TOKEN` aleatório de 32 bytes em Base64 URL tanto no site quanto no gateway. Os testes locais verificaram o isolamento do papel.

## 3D privado

Versione `simulator/dist` na raiz privada. A rota do gateway verifica a credencial antes de servir HTML, JavaScript, fontes, texturas e API. Configure `ECOPOINT_SITE_URL` com a origem HTTPS do site e `ECOPOINT_3D_MEMBERS` como JSON com exatamente três contas individuais, cada uma com uma senha aleatória e independente de pelo menos 32 caracteres.

Ative **Vercel Authentication** com proteção de todos os deployments e convide somente os três integrantes. Confira a aplicação de proteção também no domínio de produção e em todas as URLs diretas. Use a MFA da conta Vercel para esses integrantes. Para administradores do site, autenticação em duas etapas via Better Auth requer habilitação, migração e fluxo de recuperação próprios e permanece pendente.

Antes de distribuir a URL, verifique em sessão anônima que o HTML, um recurso real em `/assets` e a API são bloqueados. Teste as três contas autorizadas de forma independente. Verifique também as regras de privacidade e autorizações aplicáveis antes de coletar dados reais, inclusive de estudantes menores de idade.

- [Proteção de deployments de produção na Vercel](https://vercel.com/changelog/protect-production-deployments-for-free-on-every-plan)
- [Variáveis de ambiente na Vercel](https://vercel.com/docs/environment-variables)

A compilação foi feita localmente. A publicação, a entrega de e-mail externo, as credenciais e a configuração final de Neon e Vercel dependem das contas do projeto.
