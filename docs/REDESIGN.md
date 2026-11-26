# Revisão visual

O site ganhou acesso centralizado, navegação lateral com menu móvel, resumo de saldo e depósitos em um único bloco, QR com área própria, histórico e extrato em tabelas adaptáveis, catálogo e perfil reorganizados. A administração usa a mesma hierarquia visual e confirmações para bloqueio, ajuste de pontos, rotação de credenciais e entrega de resgates.

No 3D, a tela é dedicada ao modelo. A barra inferior reúne os comandos, e fichas e recursos aparecem sob demanda. Arraste para orbitar, use a roda para zoom e o botão direito para deslocar. No toque, o OrbitControls está configurado para um dedo girar e dois ampliarem ou deslocarem. Visualizar recentraliza, Vistas muda o ângulo e Restaurar volta ao estado inicial. Selecionar peças e alternar interior ou vista explodida preserva o enquadramento. Os atalhos de tela cheia e de ocultar controles ficam no cabeçalho.

Arquivos principais alterados:

- Site: `src/app/style.css`, `page.tsx`, `brand.tsx`, `auth-form.tsx` e componentes e páginas de `src/app/painel`.
- 3D privado: `simulator/src/ui/App.tsx`, `style.css`, `simulator/src/machine/CameraRig.tsx`, `gesture.ts`, `gesture.test.ts`, `Scene.tsx` e `Display.tsx`. O build do simulador foi recompilado.

O backup foi comparado com o projeto entregue. A geometria, as trajetórias e os tempos, a cópia aprovada, o gateway privado, as APIs, as migrações, a autenticação e as transações coincidem com a versão anterior.

## Verificações

- Builds de produção e TypeScript passaram com a versão de Node indicada para publicação. O simulador passou em 14 testes, incluindo três de distinção entre clique, arrasto e pinça.
- A suíte do site passou com PostgreSQL local isolado. Exercitou cadastro, login, recuperação, proteção administrativa, QR, pontos, transações, resgates e isolamento das operações simuladas. O gateway aceitou só as três credenciais sintéticas e recusou HTML, assets e API sem autorização.
- No navegador, foram conferidos login, painel, QR, filtro e detalhes do histórico, resgate e abertura e cancelamento de diálogo administrativo. Layouts foram conferidos em resoluções de computador, notebook, tablet e celular. As larguras emuladas pequenas não apresentaram rolagem horizontal indevida.
- No 3D foram verificados arrasto sobre o modelo, roda, deslocamento com botão direito, vistas frontal, traseira, lateral e superior, porta aberta, prensa, interior, vista explodida, display, ficha, restauração e órbita durante pausa. PET, metal e papel terminaram com registro e zero pontos reais.
- A pinça real e a tela cheia nativa ficaram sem confirmação no navegador integrado. O teste de geometria de gestos cobre rejeição de clique incidental após duas entradas. O console 3D ficou sem avisos. No site houve um aviso de recarregamento do Next durante o desenvolvimento. Vercel, Neon e dispositivos físicos ficaram fora da validação.
- A logo oficial segue pendente de recebimento. O nome em texto usado nas capturas não é uma nova logo.
