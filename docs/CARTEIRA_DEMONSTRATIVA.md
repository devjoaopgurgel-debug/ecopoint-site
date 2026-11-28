# Carteira demonstrativa online

A migração 002 de infra/online-demo é exclusiva de ecopoint_online_demo. A carteira real, o estoque real e as regras de conversão física não participam dessas operações. O servidor conserva o peso e a pontuação de cada ciclo. PET de 38 g gera 3 pontos, metal de 24 g gera 4 e papel de 15 g gera 1.

O gatilho de conclusão grava o crédito na transação do ciclo. A chave primária é o identificador do ciclo. O extrato soma créditos e resgates imutáveis. Cada cartão é colecionável uma vez por pessoa. A função de resgate serializa pedidos da mesma pessoa e consulta o preço no catálogo. A role de execução só pode ler o livro de créditos e usar a função de resgate. O site deriva o titular da sessão autenticada.

Os selos virtuais são calculados sobre créditos persistidos, uma linha por pessoa e regra. Não precisam de um processo de atualização. O certificado gratuito exige pelo menos um crédito, usa a edição 2026-virtual e a autorização de assinatura existente. O titular e o status são conferidos também no download.

## Aplicar e conferir

A função migrateOnlineWallet de scripts/migrate-online-wallet.mjs recebe dois clientes PostgreSQL conectados por um operador autorizado. Ela confere os bancos pelo nome, mantém neondb em transação de leitura e bloqueia conclusões na base virtual durante a curta instalação. Execute primeiro com apply=false, que desfaz toda a simulação de migração, e depois com apply=true. O relatório contém somente contagens. O procedimento seleciona contas existentes, verificadas, habilitadas, exclui as contas sintéticas identificadas da auditoria e aceita somente ciclos concluídos ligados por sessão. A contabilização usa o valor originalmente confirmado e ignora uma chave já lançada. Uma rotação posterior do QR não invalida um ciclo antigo.

## Reversão

Antes do commit, qualquer erro desfaz a transação. Depois de publicar, restaure o deployment anterior do site (1565dd1). O 3D usa o mesmo contrato de recibos e a mesma senha. Mantenha as tabelas e o gatilho aditivos para preservar créditos e resgates já feitos. O site anterior ignora esses objetos. Aplique a revisão corrigida e repita a conferência idempotente. Evite restaurar um snapshot sobre transações recentes.

## Ensaios isolados

Após os builds, execute no site com Node 24: `node --import tsx scripts/test-online-demo.mjs` e `node scripts/integration-browser.mjs`. Os bancos criados para os testes ficam em loopback. As telas atualizam ao retornar à aba, ao navegar e pelo botão Atualizar carteira. Em janelas lado a lado, a carteira verifica a cada 30 segundos por até três minutos de atividade. Abas ocultas não consultam o banco. O histórico conserva seu acompanhamento temporário.
