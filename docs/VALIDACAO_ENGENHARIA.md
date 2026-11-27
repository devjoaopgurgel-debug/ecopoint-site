# Validação da revisão de engenharia

Prepare uma instalação descartável dos dois projetos com Node.js 24, PostgreSQL embarcado e o build atualizado em `ECOPOINT_3D_PRIVADO/simulator/dist`. Mantenha os dois projetos lado a lado.

1. A partir do projeto do site, `INICIAR_ECOPOINT_SITE.bat --verificar` executa as suites de autenticação, permissões, depósito real simulado no banco de teste, resgates, certificados, e integração de feira. A regressão do QR comprova que uma sessão expirada deixa de permitir início e conclusão, mas pode cancelar um ciclo pendente.
2. Execute `node --import tsx scripts/test-online-demo.mjs` no site para validar os dois bancos locais e o gateway. Os testes comparam carteira, extrato, depósitos e máquinas antes e depois dos ciclos. Também verificam limites, bloqueios, idempotência e falhas na configuração.
3. Execute `npm --prefix simulator test` no 3D. Os testes verificam estados, continuidade, recuo antes da descarga, tamanhos, materiais, falhas, compartimentos, cancelamento e proteção do gateway.
4. Abra o iniciador de feira com `--sem-navegador`. Para os testes de navegador, use o Chrome e `playwright-core` instalado em `.local/qa` do site. Execute `node scripts/engineering-browser.cjs` para gerar capturas e medições. O ensaio restringe os dois projetos a origens locais e usa contas fictícias. `ECOPOINT_CAPTURE_DIR` escolhe a pasta de saída.
5. Execute `node scripts/browser-final.cjs` e `node scripts/admin-browser-test.cjs` na instalação descartável para cobrir páginas, certificados, selos, responsividade e administração.

O modo local registra pontos fictícios somente no banco embarcado. Em produção o gateway identificado conversa com funções de QR de privilégio mínimo e grava em outro banco. Rotação do QR e expiração são verificadas antes da conclusão. É necessária confirmação de chegada para emitir o pedido de conclusão. A regra de idempotência é compartilhada pelos clientes e pelo servidor.

O limite de erros de login do 3D é por origem verificada e instância. Retentativas recebem HTTP 429 com prazo. A memória de instâncias da Vercel é independente e reinicializável. HTTPS, segredo compartilhado forte, arquivos protegidos e cache privado continuam necessários. [Cabeçalhos de origem Vercel](https://vercel.com/docs/headers/request-headers)

## Entrega de e-mail

A revisão usa o provedor Resend por padrão e conserva o suporte opcional a Brevo. O plano gratuito do Brevo inclui e-mails transacionais e a documentação informa 300 envios diários no momento da consulta. A entrega externa depende da ativação da conta, de verificação do remetente e das regras de autenticação de domínio. Para Resend, o remetente de teste vai apenas para o proprietário da conta. Um subdomínio institucional com DNS já disponível permite validar um remetente sem comprar domínio. A validação externa exige uma caixa de teste consentida. [Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Plano Brevo](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) · [Autenticação Brevo](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication)
