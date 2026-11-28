# Pontos da máquina virtual

O painel, o perfil e o extrato somam os créditos confirmados em ecopoint_online_demo. PET de 38 g gera 3 pontos, metal de 24 g gera 4 e papel de 15 g gera 1. Cada ciclo concluído e vinculado gera um único crédito na transação de conclusão. As páginas atualizam ao retornar à aba e por solicitação do titular.

Recompensas conserva o catálogo da revisão 1565dd1. O certificado original e a coleção de selos seguem suas regras de emissão e desbloqueio. Certificados virtuais ativos de edições anteriores continuam disponíveis no perfil. Os cartões digitais retirados não aceitam novos resgates. O extrato conserva o débito anterior e o estorno correspondente, sem efeito sobre pontos ou estoque físicos.

## Instalação e reversão

Após a revisão 002, aplique 003_display_identity.sql na base de identidade neondb e 003_retire_cards.sql em ecopoint_online_demo, cada uma dentro de uma transação como proprietário. Faça um ensaio com ROLLBACK antes de COMMIT. As duas migrações podem ser repetidas. A chave do estorno é o resgate original. Confira quantidade, soma e titular pelos vínculos com reward_claims, e compare créditos, depósitos, estoque e certificados antes e depois.

A role de identidade só pode executar a função de primeiro nome com titular e impressão do QR concordantes, conta verificada e habilitada. Não recebe SELECT na tabela de usuários. O gateway continua exigindo login e comunicação servidor a servidor. O saldo devolvido com o recibo vem da carteira do titular da sessão validada. O navegador não envia nome, saldo ou pontos. A máquina mantém esses dados somente na memória da tela. Após 15 segundos da confirmação, limpa a identificação para o próximo visitante.

Para reverter o visualizador, restaure o deployment ee7fde9. Se for necessário recuar o site, preserve o bloqueio dos cartões e o extrato com estornos na correção de retorno: b2fa50f isoladamente reapresenta ofertas aposentadas e ignora os estornos. Preserve créditos, resgates, estornos, certificados e as migrações aditivas. Não reaplique a revisão 002 sobre a 003. A correção da tela independe das regras financeiras.

## Teste isolado

Com Node 24 e os dois builds, execute no site `node --import tsx scripts/test-online-demo.mjs` e `node scripts/integration-browser.mjs`. Esses testes criam bases descartáveis em loopback.
