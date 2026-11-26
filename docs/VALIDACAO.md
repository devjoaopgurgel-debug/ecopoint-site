# Validação da revisão funcional

- Node.js 24.22.3, PostgreSQL embarcado em loopback, migrações versionadas e preparação portátil pelo iniciador. O ZIP extraído em outra pasta passou com banco inicializado do zero, Node portátil e npm em modo offline após instalação. O Node.js 26 instalado no ambiente foi contornado pela seleção automática da versão 24.
- Build de produção do site, gateway e simulador, TypeScript e testes automatizados do simulador. A auditoria das dependências de produção retornou zero vulnerabilidades conhecidas na data da consulta.
- Testes HTTP cobrindo cadastro, recuperação e verificação por e-mail local, permissões, limites de login, rotação do QR, carteira, depósito concorrente, certificado gratuito, reemissão, download privado e os seis selos gratuitos. O render de um nome composto longo preservou a legibilidade em duas linhas.
- Testes da integração de feira cobrindo PET, metal e papel, cancelamento, repetição concorrente, crédito somente no banco local e rejeição de visitantes no gateway. O papel usado na simulação anônima falhou ao tentar ler uma carteira. As três credenciais individuais foram aceitas pelo gateway.
- Chrome desktop e tela móvel com navegação, calculadora, emissão, revogação de certificado, revisão de depósito, selo e captura da balança. Os três ciclos animados foram concluídos no navegador com a mesma conta e encontrados no histórico. O teste óptico usou câmera simulada com o QR efetivamente gerado pelo site. A webcam física e o notebook da feira ainda precisam de um ensaio.
- O teste do painel administrativo confirmou pesquisa, bloqueio e desbloqueio, decisão de exclusão, ajuste, aprovação concorrente sem duplicação, rejeição sem crédito, desativação de selo, estorno histórico, configuração de máquina e filtro de auditoria.
- PDF de exemplo efetivamente emitido. O renderizador confirmou A4 horizontal, acentos, logo, código, data e as três assinaturas gráficas autorizadas. A prévia pública usa a versão do leiaute sem as assinaturas.
- Validação da navegação restrita a URLs loopback, com solicitações externas bloqueadas no navegador de teste. O adaptador de rede do Windows continuou ativo. Neon, Vercel, entrega externa de e-mail e equipamento físico aguardam configuração e validação no destino.

## Alterações principais

Os pontos podiam divergir entre o visor e o servidor, os QR do 3D eram fixos, a revisão de depósito não concluía a operação e o catálogo anterior exigia pontos. A revisão concentrou essas mudanças em src/lib/conversion.ts, src/lib/fair.ts, src/lib/awards.ts, src/lib/certificate-pdf.ts, src/app/painel/admin e simulator/src/ui.

As migrações adicionadas são 002_final_funcional.sql (certificados, selos, revisão e feira), 003_qr_rotation.sql (revogação do QR e índices) e 004_machine_events.sql (relato idempotente de falhas). Os dados e migrações de versões anteriores permanecem preservados.

As capturas ilustram registros sintéticos e ficam em `docs/capturas-final`. O teste de navegador pode ser repetido com a demonstração em execução e Chrome instalado. Na pasta do site, instale `playwright-core@1.55.0` com `npm install --prefix .local/qa --save-exact playwright-core@1.55.0` e execute `node scripts/browser-final.cjs --todos-materiais`.

Com o mesmo preparo do Playwright, execute node scripts/admin-browser-test.cjs para repetir as verificações administrativas em dados sintéticos.
