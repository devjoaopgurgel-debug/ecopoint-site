# Validação da máquina

No projeto do simulador, execute `npm test` para conferir tara, percurso, intertravamentos, rejeição e capacidade. No projeto do site, use `node --import tsx scripts/test-online-demo.mjs` para validar a integração e `node scripts/integration-browser.mjs` para verificá-la no navegador com PostgreSQL descartável. Os testes do motor e das condições de falha ficam no simulador.
