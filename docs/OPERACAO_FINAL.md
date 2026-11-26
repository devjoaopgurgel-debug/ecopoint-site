# ECOPOINT 2.0 · Operação e recuperação

## Publicação dos projetos existentes

O site público tem domínio `https://ecopoint2026.vercel.app`. O endereço do visualizador é o domínio Production associado ao projeto privado `ecopoint-3d` na Vercel. Os repositórios são independentes, com Node.js 24. Preserve as configurações de domínio, autenticação, e-mail e certificados de cada projeto.

A [integração online](INTEGRACAO_ONLINE.md) usa o banco vazio `ecopoint_online_demo` na branch Neon `production`. O código consulta o QR mediante duas funções específicas em `neondb`, usando um papel separado. As operações finalizadas e os pontos simulados podem ser conferidos em `online_demo.cycles` no banco demonstrativo. O saldo e o histórico reais continuam na base principal. O login privado da máquina e o token entre os servidores têm funções distintas.

Ao publicar alterações nessa integração, prepare os recursos e as variáveis de Production, publique primeiro o site e confirme a associação do commit ao domínio. Depois publique o 3D e confirme acesso privado, QR e um ciclo controlado. As variáveis secretas ficam no gerenciador de segredos, com permissões de Production.

## Recuperação sem perda de dados

Antes das alterações, anote o ID do deployment atualmente associado a cada domínio e os hashes Git de ambos. Use a lista de Deployments da Vercel para confirmar que os IDs são elegíveis ao retorno. Na Vercel Hobby, a reversão instantânea é limitada ao deployment imediatamente anterior.

1. Se houver regressão no 3D, volte primeiro o 3D ao deployment anterior pelo **Instant Rollback**. Confirme o domínio, o HTML protegido e a resposta de acesso anônimo.
2. Se houver regressão no site, volte ao deployment anterior do site e confirme login, painel e certificados. O deployment anterior preserva a configuração de ambiente usada no seu próprio build.
3. Para suspender a integração em uma futura publicação, configure `ECOPOINT_ONLINE_DEMO=false` em Production e publique um build autorizado. Na Neon, revogue temporariamente o login somente dos dois papéis exclusivos da demonstração, se precisar isolar o serviço até corrigir a configuração. O banco e as tabelas permanecem disponíveis para inspeção pelo proprietário. Reative os papéis existentes quando estiver pronto para retomar.
4. Para desfazer código no Git use `git revert` nos commits específicos, preservando o histórico. Acompanhe o deployment resultante. Após Instant Rollback, confira se a promoção automática de Production foi retomada.

[Vercel Instant Rollback](https://vercel.com/docs/instant-rollback) · [Papéis PostgreSQL na Neon](https://neon.com/docs/manage/roles)

## E-mail

Resend é o provedor padrão. Seu domínio de testes restringe a entrega ao endereço da conta Resend. Para abrir cadastro e recuperação ao público, use um domínio ou subdomínio com DNS controlado pelo projeto ou por uma instituição parceira e verifique-o no Resend. O endereço `vercel.app` é hospedado e seu DNS não pertence ao projeto.

O código também aceita Brevo em plano gratuito, condicionado à ativação da conta e à verificação do remetente pelo provedor. Configure `ECOPOINT_MAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` e, opcionalmente, `BREVO_SENDER_NAME`. Mantenha `REQUIRE_EMAIL_VERIFICATION=true`. Brevo informa que pode reescrever temporariamente o domínio de remetentes não autenticados. Valide a entrega para uma caixa controlada externa e teste o link de recuperação antes de abrir o cadastro. Um domínio já disponível continua sendo a solução mais estável.

[Limite do domínio de testes do Resend](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain) · [Plano gratuito Brevo](https://help.brevo.com/hc/en-us/articles/208589409-About-Brevo-s-pricing-plans) · [Autenticação de remetente no Brevo](https://help.brevo.com/hc/en-us/articles/16045394674066-Troubleshooting-Domain-authentication)

## Feira em Windows x64

Em um computador com acesso à internet, extraia e mantenha as pastas `ECOPOINT_SITE` e `ECOPOINT_3D_PRIVADO` lado a lado. Execute `ECOPOINT_SITE\INICIAR_ECOPOINT_SITE.bat --preparar` para preparar as dependências e o Node portátil. Para transportar uma instalação limpa, copie os dois projetos com seus `node_modules` e a pasta `.runtime`. Deixe os `.env.local`, arquivos de acesso e a pasta `.local` de fora da cópia. Quando executar o iniciador no notebook compatível preparado, ele cria a base e os acessos fictícios locais, então abre o site em `http://127.0.0.1:3080`. O visualizador em `http://127.0.0.1:3081` usa o login `ecopoint` e a senha local exibida no arquivo de acessos.

Ensaie a abertura com rede desconectada no notebook de destino antes do evento. No teste de QR, permita o uso da câmera para o visualizador ou use o código manual. O arquivo de recuperação de senha da feira é local. Feche o iniciador ao terminar. Para diagnosticar portas ocupadas, verifique instâncias anteriores do próprio ECOPOINT antes de tentar novamente. O banco demonstrativo local é separado da Neon.

O backup de código é gerado dos commits verificados. Para preparar novamente a execução offline, instale as dependências antes da feira. A cópia de transferência preparada precisa das dependências instaladas, do Node portátil e do build `simulator/dist`.
