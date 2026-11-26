# ECOPOINT · PostgreSQL de produção

Destino previsto no plano Free: projeto **ecopoint-production**, branch **production**, região **AWS US East 2 (Ohio)**, banco **neondb**. No painel da Neon, selecione a branch e compare o endpoint do botão **Connect**, com pooling desativado, com o endereço direto informado pelo iniciador. O nome da branch é verificado no painel. A conexão verifica o certificado TLS, o banco, a role e se o servidor é gravável.

## Prévia e autorização

1. No painel da Neon, abra **Roles** na branch `production` e use **Reset password** para `neondb_owner`. Guarde a senha nova em um gerenciador de senhas.
2. Execute `NEON_PRODUCAO.bat` e informe somente a senha nova no campo oculto. O iniciador usa o Node.js 24 portátil quando disponível. Selecione o Node.js 24 LTS e instale as dependências opcionais se estiver usando outra cópia.
3. A prévia consulta o catálogo dentro de uma transação somente leitura e registra a identificação e os hashes em `.local/neon-production/preflight.json`. Este arquivo contém somente metadados. Aguarde a confirmação explícita do destino antes de autorizar a etapa seguinte.
4. Após autorização, execute `NEON_PRODUCAO.bat -Acao Aplicar`. Digite a frase vinculada à prévia que a janela mostrar. Informe a senha do proprietário e, em campos ocultos, uma senha independente de pelo menos 32 caracteres gerada no gerenciador para `ecopoint_app`. Use os caracteres A–Z, a–z, 0–9, hífen e sublinhado. A biblioteca cliente PostgreSQL gera o verificador SCRAM localmente. As duas senhas ficam apenas na memória dos processos locais durante a execução.

O procedimento aplica os quatro arquivos SQL originais e cria a role do site em uma transação. Se houver diferenças no esquema ou nos privilégios, a transação é revertida. A validação compara colunas, restrições e índices com uma base PostgreSQL descartável produzida a partir do pacote final. O resultado esperado é de 26 tabelas, 55 índices, 100 restrições, 28 chaves estrangeiras e 22 tabelas operacionais vazias. As regras de pontuação, os seis selos e a configuração do certificado são os dados iniciais do sistema.

O resultado confirmado fica em `.local/neon-production/aplicado.json`. A role do site é validada por uma segunda conexão, via pooler, com consultas somente leitura e conferência das permissões efetivas. O resultado fica em `.local/neon-production/credencial-validada.json`. Se apenas esta etapa falhar, execute `NEON_PRODUCAO.bat -Acao ValidarCredencial`.

## Variáveis para a etapa seguinte na Vercel

| Variável | Valor ou destino |
| --- | --- |
| `DATABASE_URL` | Conexão **pooled** da role `ecopoint_app` em `neondb`. No ambiente Production do projeto do site. Com o driver atual, use `?sslmode=verify-full` na URL. |
| `DATABASE_URL_DIRECT` | Conexão **direta** do proprietário, reservada ao terminal autorizado para migrações. O iniciador pede a senha localmente, sem depender desta variável. |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | Origem HTTPS do site e segredo gerado separadamente. |
| `RESEND_API_KEY`, `MAIL_FROM`, `REQUIRE_EMAIL_VERIFICATION` | Serviço e remetente a configurar antes da publicação. Use `true` para a verificação de e-mail. |
| `ECOPOINT_CERT_SIGNATURES_APPROVED` | Use `true` na publicação que inclui o modelo assinado aprovado. |

O site usa privilégios específicos nas tabelas da aplicação. A role do site não recebe propriedade, permissão de criar objetos persistentes ou acesso ao esquema `demo` e à tabela de migrações. As variáveis `DEMO_DATABASE_URL`, `DEMO_API_TOKEN` e `ECOPOINT_LOCAL_DEMO` devem ficar sem valor no projeto de produção desta etapa. As credenciais do proprietário e do site ficam em entradas separadas no gerenciador ou no ambiente autorizado. Use Node.js 24 também na etapa de publicação.

- [Redefinir senha e criar roles na Neon](https://neon.com/docs/manage/roles)
- [Conexões diretas e com pooling](https://neon.com/docs/connect/connect-from-any-app)
