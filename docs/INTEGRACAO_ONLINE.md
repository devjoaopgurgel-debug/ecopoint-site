# Demonstração online do ECOPOINT 3D

O gateway 3D continua protegido pelo login `ecopoint`. A leitura usa o QR pessoal de uma conta verificada e ativa. O navegador recebe uma sessão temporária e o rótulo genérico “Conta ECOPOINT”. A operação guarda o identificador interno da conta e a impressão digital do QR no banco demonstrativo. Nome, e-mail e QR em texto não são copiados para ele. A troca do QR e o bloqueio da conta são verificados de novo no início e na conclusão.

O servidor determina peso e pontos simulados (PET 38 g/3 pts, metal 24 g/4 pts, papel 15 g/1 pt). O 3D usa as animações existentes e comunica a conclusão. Operações online são gravadas em `online_demo.cycles`; para contabilizar pontos simulados, considere somente `state='completed'`. O painel normal continua consultando histórico e saldos reais. O fluxo de feira permanece local e conserva seus pontos fictícios já existentes.

## Recursos Neon a criar após autorização

Use o projeto atual e crie um **banco PostgreSQL vazio** chamado `ecopoint_online_demo` na mesma branch `production`. Os dois bancos compartilham os limites do projeto, com tabelas e permissões separadas. Não faça uma cópia da base de produção. Os arquivos de preparação abaixo são aplicados separadamente das quatro migrações do site.

1. Na conexão direta do proprietário à base existente `neondb`, execute `CREATE DATABASE ecopoint_online_demo;` como comando independente, fora de transação.
2. Conecte-se a `ecopoint_online_demo` como proprietário e execute [storage.sql](../infra/online-demo/storage.sql). O arquivo instala o esquema, a marca de instalação e o papel SQL `ecopoint_demo_runtime`, inicialmente `NOLOGIN`.
3. Na conexão direta do proprietário a `neondb`, execute [identity.sql](../infra/online-demo/identity.sql). O arquivo instala as duas funções específicas de consulta e o papel `ecopoint_demo_identity`, inicialmente `NOLOGIN`. Esse papel recebe somente execução das funções, sem leitura direta das tabelas da aplicação.
4. Gere duas senhas independentes em um gerenciador de senhas. Em um cliente PostgreSQL conectado com TLS (por exemplo, `psql`), use `\password ecopoint_demo_runtime` e `\password ecopoint_demo_identity`. Em seguida, habilite o login com `ALTER ROLE ecopoint_demo_runtime LOGIN;` e `ALTER ROLE ecopoint_demo_identity LOGIN;`. Os arquivos não contêm senhas. Utilize conexões pooled com `sslmode=verify-full` no site.

[Teste de papéis SQL na Neon](https://neon.com/docs/manage/roles) · [Comando de senha do psql](https://www.postgresql.org/docs/current/app-psql.html)

## Vercel

Os domínios oficiais são `ecopoint2026.vercel.app` e `ecopoint-3d.vercel.app`. A branch `ecopoint-2.0-final` guarda a revisão sem disparar implantações automáticas. Para liberar a revisão, vise explicitamente os dois projetos oficiais da Vercel com o hash conferido. Preserve o projeto secundário `ecopoint-site`. [Configuração Git da Vercel](https://vercel.com/docs/project-configuration/git-configuration)

Configure estas variáveis em **Production**. Use os campos de segredos do painel para URLs do banco, token e senha. Prévia e desenvolvimento devem usar recursos isolados próprios ou manter a integração online desabilitada.

| Projeto | Variável | Valor |
| --- | --- | --- |
| `ecopoint-site-ns19` | `ECOPOINT_ONLINE_DEMO` | `true` após preparar os dois bancos/papéis. |
| `ecopoint-site-ns19` | `ONLINE_DEMO_DATABASE_URL` | URL pooled de `ecopoint_demo_runtime`, banco `ecopoint_online_demo`, com `sslmode=verify-full`. |
| `ecopoint-site-ns19` | `ONLINE_DEMO_IDENTITY_DATABASE_URL` | URL pooled de `ecopoint_demo_identity`, banco `neondb`, com `sslmode=verify-full`. |
| Ambos | `DEMO_API_TOKEN` | O mesmo segredo nos dois servidores. Gere ≥32 bytes aleatórios e represente em Base64 URL sem preenchimento. |
| `ecopoint-3d` | `ECOPOINT_SITE_URL` | `https://ecopoint2026.vercel.app` |
| `ecopoint-3d` | `ECOPOINT_3D_MEMBERS` | Preserve o valor existente. JSON com a única chave `ecopoint` e a senha atual, de 12 a 128 caracteres. |

Preserve `DATABASE_URL` e as variáveis atuais de autenticação, e-mail e certificados do site. Deixe `ECOPOINT_LOCAL_DEMO` e `DEMO_DATABASE_URL` sem valor no ambiente online desta integração. O gateway 3D não recebe nenhuma URL de banco. A publicação deve incluir o build atualizado em `simulator/dist` no repositório 3D. [Variáveis de ambiente na Vercel](https://vercel.com/docs/environment-variables)

## Testar

Na pasta do site, com Node.js 24 e as dependências Windows instaladas, execute `node --import tsx scripts/test-online-demo.mjs`. Ele cria um PostgreSQL descartável na porta 55496 e testa os handlers reais do site e do gateway por HTTP local. Para a feira, use `INICIAR_ECOPOINT_SITE.bat --verificar` em uma cópia isolada dos dois projetos. Uma configuração antiga conserva a senha local que antes pertencia a `equipe1`, agora com o login `ecopoint`.
