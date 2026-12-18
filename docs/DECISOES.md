# Decisões técnicas — INITIAL AUTO — Beyond the Bodywork

> Registro gerado pelo DevBrain AI (Modo Autônomo de Decisões Técnicas) a partir da autorização PROJ-005 (2026-12-13T23:08:37-03:00). Escolhas técnicas reversíveis foram feitas pelo Engine; ajustes podem ser pedidos na entrega. O executor acrescenta abaixo as decisões tomadas durante o desenvolvimento.

## Decisões iniciais

### D1 · Linguagem e framework do backend (desvio)
- **Escolha:** Node.js + TypeScript + Fastify no lugar de Java/Spring Boot
- **Alternativas consideradas:** Java + Spring Boot, Express, NestJS
- **Justificativa:** Não há JDK/Maven no ambiente e os testes aceitos são só npm test ou unittest. Fastify oferece validação por JSON Schema e OpenAPI nativos, e uma linguagem única reaproveita o validador IVF entre frontend e API. O contrato OpenAPI permite migrar para Spring Boot no futuro.
- **Reversível:** sim

### D2 · Migrações de banco (desvio)
- **Escolha:** Migrações SQL versionadas (V001__*.sql) com runner próprio no estilo Flyway
- **Alternativas consideradas:** Flyway, node-pg-migrate, Knex migrations
- **Justificativa:** Flyway exige JVM, que não está disponível. Arquivos SQL puros no padrão de nomes do Flyway mantêm a compatibilidade para adotar Flyway depois; o runner tem checksum e transação.
- **Reversível:** sim

### D3 · Framework do frontend (stack)
- **Escolha:** React + Vite (SPA com rotas lazy)
- **Alternativas consideradas:** Next.js, Astro
- **Justificativa:** A experiência é majoritariamente client-side (WebGL). Vite gera um build estático simples de hospedar, com code splitting fino, sem servidor Node em produção.
- **Reversível:** sim

### D4 · Motor 3D (biblioteca)
- **Escolha:** Three.js com React Three Fiber e Drei
- **Alternativas consideradas:** Babylon.js, Three.js imperativo
- **Justificativa:** Ecossistema maduro, suporte a glTF/Meshopt, renderização sob demanda e integração declarativa com o estado React.
- **Reversível:** sim

### D5 · Modelo 3D do primeiro veículo (produto)
- **Escolha:** Geometria procedural própria do AE86, rotulada como demonstração
- **Alternativas consideradas:** Modelo CC BY de repositórios públicos, Modelo comprado
- **Justificativa:** Sem acesso à rede não é possível verificar autoria e licença. A geometria própria elimina o risco legal e valida a tecnologia, e o pipeline GLB fica pronto para um modelo licenciado.
- **Reversível:** sim

### D6 · Compressão de modelos (biblioteca)
- **Escolha:** Meshopt como padrão; Draco e KTX2 opcionais documentados
- **Alternativas consideradas:** Draco, KTX2/Basis obrigatório
- **Justificativa:** O decoder Meshopt é leve, em JS/WASM, e servido localmente sem CDN; o pipeline roda em gltf-transform sem binários nativos.
- **Reversível:** sim

### D7 · Testes (testes)
- **Escolha:** Vitest com jsdom e lógica 3D isolada em funções puras
- **Alternativas consideradas:** Jest, Playwright E2E
- **Justificativa:** Vitest integra nativamente com Vite e TS. Navegadores e E2E não estão disponíveis, então E2E e Lighthouse ficam como roteiro manual e workflow de CI.
- **Reversível:** sim

### D8 · Organização do repositório (organizacao)
- **Escolha:** Monorepo por pastas (apps/web, apps/api, packages/ivf) com um package.json na raiz
- **Alternativas consideradas:** npm workspaces, Repositórios separados
- **Justificativa:** Restrição do ambiente (node_modules só na raiz). Mantém baixo acoplamento por pastas e imports relativos com aliases do TS.
- **Reversível:** sim

### D9 · Licença do código (produto)
- **Escolha:** MIT
- **Alternativas consideradas:** Apache 2.0
- **Justificativa:** Simples e amplamente adotada em portfólios. Os ativos têm licenças registradas à parte.
- **Reversível:** sim

### D10 · Segurança do formato IVF (seguranca)
- **Escolha:** Pacotes puramente declarativos: animações por tipos permitidos, sem scripts, shaders ou URLs externas, com hash e limites de tamanho
- **Alternativas consideradas:** Plugins JS por veículo
- **Justificativa:** Impede a execução arbitrária de código por pacotes de terceiros, conforme exigido.
- **Reversível:** sim

### D11 · Fonte de dados do frontend (arquitetura)
- **Escolha:** Interface VehicleRepository com implementação estática (IVF embutido) e HTTP (API)
- **Alternativas consideradas:** Somente API, Somente estático
- **Justificativa:** Permite validar o 3D antes do backend e publicar o frontend estático; a API é adicionada sem alterar componentes.
- **Reversível:** sim

### D12 · Driver PostgreSQL (biblioteca)
- **Escolha:** pg (JS puro) com queries parametrizadas e sem ORM
- **Alternativas consideradas:** Prisma, TypeORM, Drizzle
- **Justificativa:** Prisma está bloqueado. O domínio é pequeno, e SQL explícito dá controle de índices e consultas eficientes.
- **Reversível:** sim

### D13 · Infraestrutura Docker e CI (infraestrutura)
- **Escolha:** Dockerfile, docker-compose.yml e workflows do GitHub Actions criados como especificação, sem execução local
- **Alternativas consideradas:** Omitir infraestrutura
- **Justificativa:** Não há Docker no ambiente, mas os arquivos atendem ao pedido de portfólio e à instalação simplificada.
- **Reversível:** sim

### D14 · Imagens da landing (produto)
- **Escolha:** Ilustrações vetoriais próprias no lugar de fotografias
- **Alternativas consideradas:** Fotos de bancos de imagem, Renders do modelo
- **Justificativa:** Evita problemas de licença e garante LCP rápido. Fotografias licenciadas podem entrar depois com crédito.
- **Reversível:** sim

## Premissas de produto (padrões conservadores, ajustáveis)

- **Idiomas:** Inglês como padrão e fallback; português do Brasil completo — ajuste: Adicionar arquivos em apps/web/src/locales e chaves i18n nos pacotes IVF
- **Status dos dados técnicos:** Todo valor começa 'unverified' e só vira 'verified' após revisão humana com fonte citada — ajuste: Editar o campo status no manifest IVF via pull request
- **Limites de pacotes IVF:** Manifest até 256 KB, GLB até 25 MB, até 500 componentes — ajuste: Constantes em packages/ivf/src/limits.ts
- **Rate limit da API:** 100 requisições por minuto por IP, em memória — ajuste: Variável de ambiente RATE_LIMIT_MAX
- **Paginação:** limit padrão 20, máximo 50, cursor por slug — ajuste: Constantes no módulo vehicles da API
- **Orçamento de bundle:** JS inicial da landing até 120 KB gzip — ajuste: Arquivo tools/bundle-budget.json
- **Movimento:** prefers-reduced-motion desativa transições de câmera e inicia animações pausadas — ajuste: Toggle de movimento na UI e tokens de duração
- **Coleta de dados:** Sem analytics, cookies ou rastreamento; apenas localStorage para idioma e preferências — ajuste: Decisão futura registrada em ADR
- **Navegadores suportados:** Últimas 2 versões de Chrome, Firefox, Safari e Edge, com fallback sem WebGL — ajuste: Campo browserslist no package.json

## Limitações deste ambiente

- Java, Spring Boot, Bean Validation e Flyway não podem ser executados ou testados neste ambiente (sem JVM). — alternativa: API em Fastify/TypeScript com camadas equivalentes, JSON Schema para validação e migrações SQL compatíveis com o padrão Flyway.
- Não há Docker para executar Docker Compose. — alternativa: Arquivos Docker criados como especificação e desenvolvimento local com npm e o PostgreSQL de teste.
- Não há navegador para testes E2E, de responsividade real, Lighthouse ou medição de FPS. — alternativa: Testes em jsdom com matchMedia mockado, roteiro manual de medição e workflow de CI preparado; as métricas são registradas só quando medidas.
- Não há acesso à rede para pesquisar concorrentes, modelos 3D e fontes de dados técnicos. — alternativa: Discovery qualitativo marcado 'a verificar', geometria procedural própria e dados com status 'unverified' até a revisão humana.
- Blender não é executado pelo agente. — alternativa: Geometria procedural em código e fluxo de preparação no Blender documentado para contribuidores.
- Não há fotografias automotivas licenciadas disponíveis. — alternativa: Ilustrações vetoriais próprias; fotografias entram após verificação de licença.

## Ambiente e testes

- Perfil de verificação: `node` → `npm test`
- Dependências: instaladas pelo Engine pelas regras assinadas na autorização (ver `politica_ambiente`).

## Ações que exigem autorização específica (não incluídas)

- [Outros projetos ou recursos compartilhados protegidos] Incorporar modelos 3D, fotografias ou dados técnicos de terceiros do AE86 ou de outros veículos — risco: Violação de direitos autorais ou de licença (NC/ND, ripagem de jogos) e uso indevido de marcas.; recomendação: O responsável verifica autoria e licença (preferir CC0/CC BY 4.0), registra em ASSETS-LICENSES.md e aprova antes do commit.
- [Push, publicação ou deploy externo] Criar repositório público no GitHub e publicar o código e a demonstração — risco: Exposição pública irreversível de conteúdo e histórico de commits.; recomendação: Revisar licenças, créditos, ausência de segredos e avisos de não afiliação antes de publicar.
- [Infraestrutura fora das permissões existentes] Deploy público do frontend e da API e provisionamento de PostgreSQL gerenciado — risco: Custos, superfície de ataque e necessidade de gerenciar credenciais de produção.; recomendação: Começar com hospedagem estática gratuita só do frontend (modo estático) e avaliar a API depois com aprovação explícita.

## Decisões durante o desenvolvimento

<!-- O executor acrescenta aqui: D<n> · tema — escolha, justificativa, limitação. -->

### D15 · Project references do TypeScript
- **Escolha:** `tsconfig.base.json` (strict, `composite`, `emitDeclarationOnly`) e um `tsconfig.json` por pasta (`packages/ivf`, `apps/api`, `apps/web`, `tests`), referenciados pelo `tsconfig.json` da raiz; saídas em `.tsbuild/` (ignorado no git).
- **Justificativa:** `tsc -b` faz checagem incremental por pasta sem workspaces; a execução real fica com Vite/tsx/Vitest, então o tsc só emite declarações.
- **Limitação:** módulos de outras pastas são importados por caminho relativo (sem aliases de pacote); `packages/ivf-examples` contém apenas dados e não tem tsconfig.

### D16 · Configuração do Vitest
- **Escolha:** um único `vitest.config.ts` na raiz com `cacheDir: /tmp/vitest` e dois projetos (`test.projects`): `node` (`tests/**`, `packages/**`, `apps/api/**`) e `web` (`apps/web/**/*.test.{ts,tsx}`, ambiente `jsdom`, plugin `@vitejs/plugin-react` e setup `tests/setup/dom.ts`, que registra `@testing-library/jest-dom/vitest` e faz `cleanup()` após cada teste). Testes de fumaça em cada pasta.
- **Justificativa:** `node_modules` é somente leitura; um único `vitest run` cobre o monorepo, e o ambiente é decidido pela pasta, sem comentários por arquivo. `globals` fica desativado (imports explícitos), por isso o cleanup do Testing Library é registrado no setup.
- **Limitação:** arquivos `*.test.tsx` de `apps/web` ficam fora do `tsc -b` (checados apenas pelo transform do Vitest); scripts `dev:web`, `dev:api` e `ivf:validate` apontam para módulos entregues nas próximas tarefas.

### D17 · Discovery qualitativo por categorias
- **Escolha:** `docs/pt-BR/01-discovery.md` analisa categorias de concorrentes (configuradores, visualizadores de motor, galerias 3D) sem citar produtos por nome; toda afirmação sobre terceiros leva o marcador **a verificar**, objetivos de performance são rotulados como **meta** (não medidos) e há uma tabela "Registro de verificação" para confirmar itens com fonte via pull request. Um teste (`tests/docs-discovery.test.ts`) garante as seções exigidas, a presença de "a verificar" e a ausência de percentuais e cifras de mercado.
- **Justificativa:** sem rede não é possível citar fontes; nomear produtos ou atribuir números seria afirmação factual sem fonte.
- **Limitação:** o teste só detecta padrões numéricos óbvios; a revisão humana continua necessária para afirmações qualitativas.

### D18 · Política de modelos 3D e licenças
- **Escolha:** `docs/pt-BR/02-modelos-3d-e-licencas.md` define critérios de aceitação (autoria, licença, redistribuição, modificação, atribuição, hospedagem pública), aceita só CC0 1.0, CC BY 4.0, obra própria publicada nessas licenças e geometria procedural do projeto (MIT); rejeita NC, ND, ripagens de jogos, licenças de loja sem redistribuição e licença ausente; CC BY-SA exige ADR antes do primeiro uso. O MVP usa geometria procedural própria rotulada "Demonstration geometry — not an exact replica". O teste `tests/docs-licenciamento-3d.test.ts` garante seções, licenças, checklist e o rótulo.
- **Justificativa:** o repositório é público e o pipeline sempre gera obra derivada, então redistribuição e modificação são obrigatórias; sem rede não há como verificar licenças de terceiros (D5).
- **Limitação:** a política não é aconselhamento jurídico; a verificação de cada ativo é manual, feita pelo mantenedor no pull request.

### D19 · JSON Schema do IVF 0.1
- **Escolha:** `packages/ivf/schema/ivf-0.1.schema.json` (draft 2020-12, sem `$id` publicado) com `additionalProperties: false` em todo objeto de forma fixa, limites de tamanho em strings e arrays e textos localizados como mapas `locale → texto` com `en` obrigatório. Regras de segurança no próprio schema: assets só como caminho relativo `.glb` (sem `/` inicial, esquema, `\` ou `..`) ou `procedural:<slug>`; GLB exige `sha256` e `bytes` (≤ 25 MB); URLs de licenças e referências só `https://` (bloqueia `javascript:`, `data:`, `http:`); animações limitadas a `four-stroke-cycle`, `crank-rotation` e `hinge` com parâmetros fechados; licenças limitadas a `MIT`, `CC0-1.0` e `CC-BY-4.0` (política D18); `status: verified` exige `sourceRef` (ou `sourceRefs` em componentes). Parâmetros da animação usam proporções em unidades de cena (`crankRadius`, `rodLength`), não dados técnicos. Limites espelhados em `packages/ivf/src/limits.ts` e testados em `packages/ivf/src/schema.test.ts` (Ajv 2020, `strictTypes` desligado porque os ramos `if/then` não repetem `type`).
- **Justificativa:** o schema é a primeira barreira contra pacotes maliciosos (D10) e deixa o erro apontar o caminho exato (`instancePath`).
- **Limitação:** referências cruzadas (sourceRef existente, system/target/license declarados, ids únicos, `years.end ≥ start`) e o tamanho do manifest (256 KB) ficam para as checagens semânticas do validador; CC BY-SA não é aceito pelo schema até haver ADR.

### D20 · Validador IVF em TypeScript
- **Escolha:** `packages/ivf/src/validate.ts` exporta `validateManifest(value, { sourceBytes? })` e `validateManifestText(text)`, que retornam `{ valid, errors: [{ path, message, kind }], manifest? }`. Ordem: tamanho (≤ 256 KB em bytes UTF-8, medido antes do `JSON.parse` no texto) → JSON Schema (Ajv 2020 + ajv-formats, `allErrors`) → checagens semânticas (ids únicos por seção, chaves de spec e `nodeName` únicos, `system` declarado, `relations[].target` existente e diferente do próprio componente, todo `sourceRef`/`sourceRefs` existente em `references`, alvos de animação existentes, `license` de asset declarada, caminho de asset confinado ao pacote, `years.end ≥ start`, `minDistance ≤ maxDistance`, `firingOrder` coerente com `cylinders`). `path` é um JSON Pointer (RFC 6901); erros `required`/`additionalProperties` apontam para a propriedade exata e o erro genérico do `if` é omitido. No máximo 100 erros são reportados. O schema é importado como módulo JSON (o `rootDir` de `packages/ivf` passou a ser a própria pasta) e os tipos do manifest ficam em `src/types.ts`.
- **Justificativa:** o módulo não importa `node:*`, então o frontend pode reutilizá-lo; checagens semânticas só rodam quando o schema passa, porque dependem da forma garantida por ele. A confinação de caminhos é verificada de novo de forma léxica (defesa em profundidade além do pattern do schema, inclusive contra `%2e%2e`).
- **Limitação:** a confinação é léxica (não resolve symlinks nem verifica a existência, o `sha256` ou o tamanho real do GLB no disco — isso fica para a CLI); erros semânticos aparecem só depois que os erros de schema são corrigidos; o Ajv compila o schema com `new Function`, o que exige ajuste de CSP se usado no navegador.

### D21 · Pacote de exemplo ae86-demo
- **Escolha:** `packages/ivf-examples/ae86-demo/vehicle.ivf.json` (o manifest de um pacote IVF passa a se chamar `vehicle.ivf.json`) com 24 componentes em 4 sistemas (`body`, `wheels`, `engine`, `exhaust`): carroceria, capô e portas com dobradiça (`open`), 4 rodas, bloco, cabeçote, tampa de válvulas, pistões e bielas 1–4, virabrequim, comandos de admissão e escape e coletores. Asset único `procedural:ae86-demo` com `demonstration: true` e licença MIT do projeto. Todo `status` é `unverified`; cada spec tem `sourceRef` para uma de três referências bibliográficas (manual de reparo do 4A-GE, "new car features" do AE86 e Heywood, *Internal Combustion Engine Fundamentals*) cuja edição/localização está marcada "to be confirmed". Potência, torque e peso foram omitidos por variarem por mercado/ano. Textos em `en` e `pt-BR`. O teste `tests/ivf-example-ae86.test.ts` valida o pacote com `validateManifestText` e garante: componentes exigidos, nada `verified`, specs com `sourceRef` declarada, todos os textos nos dois idiomas, asset demonstrativo e README com o rótulo.
- **Justificativa:** sem rede não há como confirmar fontes; manter tudo `unverified` com a referência a confirmar segue a premissa de produto e deixa a revisão humana trocar o status via pull request. Câmeras, dobradiças, offsets e proporções da animação são unidades de cena, não dados técnicos.
- **Limitação:** os valores numéricos (cilindrada, diâmetro, curso etc.) são de conhecimento geral e ainda não foram conferidos na fonte; os sintomas de falha são descrições educacionais genéricas; a CLI `ivf:validate` passou a existir na D22.

### D22 · CLI de validação IVF
- **Escolha:** `packages/ivf/src/cli.ts` (executado por `npm run ivf:validate -- <dir|arquivo>` via `tsx`) exporta `runCli(argv, io, cwd)` — testável sem subprocesso — e só roda sozinho quando é o módulo de entrada. Busca recursiva de `*.ivf.json` (ordem alfabética, ignora `node_modules` e pastas ocultas, profundidade ≤ 16, até 1000 manifests); cada manifest é medido com `lstat` antes da leitura (≤ 256 KB), validado com `validateManifestText` e, se válido, tem seus assets `.glb` conferidos no disco (arquivo regular dentro do pacote, sem symlink em nenhum segmento, ≤ 25 MB, `bytes` e `sha256` iguais aos declarados, hash calculado por stream sem interpretar o GLB). Saída: `✔ arquivo — valid IVF 0.1 (N components)` ou `✖ arquivo — N error(s)` seguido de `  <JSON Pointer> [kind] mensagem` e o resumo `N valid, M invalid`. Códigos de saída: 0 válido, 1 inválido/caminho inexistente/nenhum manifest, 2 uso incorreto. Caminhos relativos são resolvidos a partir de `INIT_CWD` (diretório de quem chamou o `npm run`).
- **Justificativa:** o pacote é dado não confiável: a CLI só lê arquivos (sem `import()`, `eval`, `child_process` ou `vm` — verificado por teste), não segue symlinks (evita escapar do pacote) e escapa caracteres de controle e de bidi vindos do pacote (nome de arquivo ou mensagens) para não manipular o terminal.
- **Limitação:** o GLB não é analisado estruturalmente (só tamanho e hash); arquivos que mudem entre o `lstat` e a leitura (TOCTOU) não são tratados; a correção da contagem de componentes da D21 (24, não 26) foi feita nesta tarefa.

### D23 · Suíte de testes de aceitação do IVF
- **Escolha:** `tests/ivf/` concentra os testes de aceitação do formato, separados dos testes unitários de `packages/ivf/src`. `fixtures.ts` define um catálogo único de casos inválidos (campo extra na raiz e num componente, relation inexistente, `sourceRef` inexistente em spec e em relation, caminhos `../x.glb`, `models/../../x.glb` e `/etc/x.glb`, URL `javascript:` em referência e licença, id duplicado em componentes e referências), cada um derivado de uma cópia do `ae86-demo` que quebra só uma regra e devolve o JSON Pointer esperado. `validator.test.ts` verifica o exemplo válido, cada caso (caminho, `kind` e mensagem; nenhum erro fora do caminho quebrado), o limite de 256 KB (exatamente no limite passa, +1 byte falha antes do parse) e esquemas de URL. `cli.test.ts` reaproveita o catálogo para checar a saída `  <JSON Pointer> [kind]` e os códigos 0/1/2 em processo (`runCli`) e também em um processo Node.js real (`node --import tsx packages/ivf/src/cli.ts`).
- **Justificativa:** um só catálogo garante que validador e CLI rejeitem os mesmos casos; testar o processo real confirma que o código de saída chega ao sistema operacional (`process.exitCode`), não só o valor retornado por `runCli`.
- **Limitação:** os testes de processo dependem do loader `tsx` instalado em `node_modules` e levam alguns segundos (timeout de 60 s); arquivos temporários ficam em `os.tmpdir()` e são removidos após cada teste.

### D24 · Especificação IVF em inglês (docs/ivf/SPEC.md)
- **Escolha:** `docs/ivf/SPEC.md` em inglês (público internacional) descreve estrutura do pacote e do manifest, ordem de validação, versionamento `MAJOR.MINOR` (sem PATCH; em `0.x` um MINOR pode quebrar; um schema por versão, `ivf-<versão>.schema.json`), regras de segurança (D10), exemplo comentado e guia de pull request com checklist. O schema e o validador são normativos: em caso de divergência, o código prevalece e o documento é corrigido. O exemplo comentado é um trecho do `ae86-demo` em bloco `jsonc` com comentários só em linhas próprias (`//`), sem dados novos. O teste `tests/docs-ivf-spec.test.ts` remove essas linhas e valida o exemplo com `validateManifestText`, além de conferir que todos os valores de enum do schema (sistemas, relações, interações, modos de câmera, animações, licenças, tipos de referência) e os limites de `IVF_LIMITS` aparecem no documento.
- **Justificativa:** a especificação fica amarrada ao código por teste, evitando documentação desatualizada; o trecho do exemplo real não introduz valores técnicos sem fonte.
- **Limitação:** o teste confere presença de valores e a validade do exemplo, não a exatidão de cada frase; a regra "um validador `X.N` aceita `X.0`…`X.N`" é política para versões futuras (hoje só `"0.1"` é aceito).

### D25 · App web com Vite, Tailwind CSS v4 e rotas lazy
- **Escolha:** `vite.config.ts` na raiz com `root: apps/web`, `@vitejs/plugin-react` e `@tailwindcss/vite`, cache em `/tmp/vite-initial-auto`, build em `dist/web`, servidor/preview em `127.0.0.1` (scripts `dev:web` = `vite`, `build` = `tsc -b && vite build`, `preview:web`). `apps/web/index.html` carrega `src/main.tsx`, que importa as fontes (`@fontsource-variable/archivo`, `@fontsource/jetbrains-mono`), `styles.css` (`@import "tailwindcss" source("../")` + tokens básicos em `@theme`) e monta `createBrowserRouter(routes)`. `src/routes.tsx` é a tabela única de rotas (também usada nos testes com `createMemoryRouter`): layout `AppLayout` (skip link, navegação mínima, `<main id="main">`, `Suspense` em volta do `Outlet`) com as páginas `/`, `/garage`, `/garage/:vehicleId`, `/explore/:vehicleId` e `/about` carregadas por `React.lazy` (um chunk por página), `*` → 404 e `errorElement` genérico (sem detalhes internos). `:vehicleId` só aceita slug (`[a-z0-9]` com hífens simples, ≤ 64); qualquer outro valor mostra a 404. Títulos de página com `<title>` do React 19.
- **Justificativa:** `React.lazy` + `Suspense` é a forma mais simples de dividir o código por rota sem loaders; a landing fica num chunk sem three.js (o viewer entrará só pelo chunk de `/explore`). Um teste (`tests/web-vite-setup.test.ts`) importa a configuração do Vite e confere root, cache e plugins, verifica o carregamento lazy de cada página e que os arquivos do chunk da landing não importam `three`/`@react-three/*`; `apps/web/src/routes.test.tsx` renderiza cada rota, a 404 e a navegação.
- **Limitação:** os textos ainda estão só em inglês (i18n en/pt-BR e design system completo, logo e favicon vêm nas próximas tarefas); o teste de "sem three.js" é estático (imports dos arquivos), não uma análise do bundle gerado; o CSS não é processado nos testes (Vitest ignora CSS por padrão).

### D26 · Design tokens em duas camadas e vermelho acessível para texto
- **Escolha:** `styles.css` usa `@theme static` (todos os tokens viram variáveis CSS) com primitivos (`carbon #0A0A0A`, `graphite #141414`, `editorial #F4F4F0`, `signal #E32636`, `metal #8A8F98`, `hairline #2B2B2B`) e papéis semânticos (`ink`, `panel`, `paper`, `muted`, `accent`, `focus`) que apontam para os primitivos; os componentes existentes continuam usando os papéis. Foi acrescentado `signal-bright #FF4D5A` como `accent`/`focus`. Escala tipográfica fluida (`clamp` em rem + vw, de 360 a 1440 px), `@utility` para `type-hero/display/headline/data/eyebrow` e `grid-editorial` (12 colunas em todas as larguras), espaçamentos semânticos, durações zeradas por `prefers-reduced-motion` e foco visível global. Fontes importadas por arquivo: `@fontsource-variable/archivo/wdth.css` (eixos de peso e largura) e `@fontsource/jetbrains-mono/400.css` e `700.css`. Os valores são espelhados em `apps/web/src/design/tokens.ts`, junto com `contrastRatio()`.
- **Justificativa:** o vermelho da especificação dá 4,33:1 sobre o carbono e 4,03:1 sobre o grafite, abaixo do AA (4,5:1) para texto normal, o que geraria violação `color-contrast` (serious) no axe. `#FF4D5A` dá 6,09:1 e 5,67:1. O `#E32636` segue como cor da marca para display, preenchimentos e bordas (≥ 3:1). `tokens.test.ts` confere sincronia CSS↔TS, a cor de cada par aprovado e as razões publicadas em `docs/pt-BR/03-design-system.md` (tolerância de 0,01).
- **Limitação:** a cor de texto de destaque não é exatamente o `#E32636` pedido; o grid mantém 12 colunas também no celular (colunas estreitas, conteúdo em `col-span-12`); o teste lê o CSS-fonte, não o CSS gerado pelo Tailwind.

### D27 · Logotipo em polígonos e ícones PNG gerados por plugin do Vite
- **Escolha:** logotipo original (`apps/web/public/logo.svg`) com as letras de "INITIAL AUTO" desenhadas à mão como polígonos retos numa grade de altura 36 (traço 7, cantos chanfrados em U e O), seguido de duas "linhas de pista" vermelhas paralelas à perna do A (inclinação 1:4); variante `logo-mono.svg` com a mesma geometria em `currentColor`. Favicon `favicon.svg` com o monograma "IA" + duas linhas de pista sobre um quadrado carbono (grade 64). A geometria do monograma é a fonte única em `tools/brand/icons.ts` (`MARK_SHAPES`), que também contém um rasterizador (preenchimento par-ímpar com superamostragem 4×4) e um codificador PNG em Node puro (`node:zlib` + CRC-32 próprio). O plugin `brandIconsPlugin` (registrado em `vite.config.ts`) serve `apple-touch-icon.png` (180), `icon-192.png` e `icon-512.png` no `vite dev` e os emite no `vite build`. `manifest.webmanifest` e `index.html` (favicon, apple-touch-icon, manifest e `theme-color`) os referenciam. O cabeçalho do app usa `logo.svg` com `alt="INITIAL AUTO"`. Autoria e licença (MIT) registradas em `CREDITS.md`, junto com as fontes OFL. Nova pasta `tools/` com projeto TypeScript próprio (referenciado pela raiz e por `tests`).
- **Justificativa:** letras em polígonos não dependem de fontes nem de licença de tipografia e não derivam de marcas de terceiros; o executor não consegue gravar arquivos binários, e gerar os PNG a partir da mesma geometria garante que favicon e ícones nunca divirjam (`tests/brand-identity.test.ts` compara os caminhos do SVG com `MARK_SHAPES`, decodifica o PNG e confere as cores em pontos do desenho). O vermelho `#E32636` é usado só como elemento gráfico (4,33:1 sobre o carbono, acima de 3:1 do WCAG 1.4.11).
- **Limitação:** os PNG não ficam versionados; quem servir só a pasta `public/` sem o Vite não terá o apple-touch-icon. O desenho não foi revisado visualmente em navegador neste ambiente (sem navegador); a legibilidade do favicon em 16 px deve ser conferida manualmente. Os ícones são quadrados sem área de segurança `maskable` (só `purpose: any`).

### D28 · Componentes base do design system
- **Escolha:** componentes React próprios em `apps/web/src/components/ui` (sem biblioteca de UI): `Button` (`primary`/`outline`/`icon`, união discriminada que exige `label` no ícone) e `buttonClasses()` para links com aparência de botão; `NavigationLink` (NavLink com `aria-current` + sublinhado); `Header` (skip link, logotipo, `<nav>`); `Footer` (`contentinfo`, resumo de `CREDITS.md`, aviso de geometria demonstrativa); `SpecList`/`SpecRow` (`dt`/`dd`, valor, unidade, `StatusBadge`, fonte); `StatusBadge`; `SectionHeading` (`h2`–`h4`). `AppLayout` passou a usar `Header`/`Footer` e a landing usa `buttonClasses("primary")`. Todos os textos têm padrão em inglês e são props, para a tarefa de i18n. Regra de dados aplicada no componente: `effectiveStatus()` rebaixa para "unverified" qualquer valor "verified" sem fonte; `safeExternalHref()` só gera link para URLs `http(s)` absolutas sem credenciais (o resto vira texto em `<cite>`).
- **Justificativa:** poucos componentes, estilizados com os tokens do Tailwind, não justificam dependência nova; manter as regras "nada verificado sem fonte" e "sem URL insegura" dentro do `SpecRow` evita que páginas futuras as esqueçam. `ui.test.tsx` cobre comportamento, axe-core (sem violações serious/critical nos componentes compostos e na rota `/`) e procura `shadow`, `gradient`, `backdrop`, `blur` no código-fonte dos componentes.
- **Limitação:** o axe roda em jsdom com `color-contrast` desligado (o CSS do Tailwind não é aplicado nos testes; contraste é verificado por cálculo em `tokens.test.ts`); a checagem de "sem sombras/gradientes" é textual sobre os fontes de `components/ui`, não sobre o CSS gerado; a aparência não foi revisada em navegador.

### D29 · i18n com i18next, recursos embutidos e detecção própria
- **Escolha:** `apps/web/src/i18n/index.ts` cria a instância i18next (singleton registrado com `initReactI18next`) com os recursos `apps/web/src/locales/en.json` e `pt-BR.json` importados no bundle, `initAsync: false`, `fallbackLng: "en"`, `supportedLngs: ["en","pt-BR"]` e `useSuspense: false`. Detecção própria (sem `i18next-browser-languagedetector`): escolha salva em `localStorage` (chave `initial-auto.language`, só valores exatos suportados) → primeiro idioma suportado de `navigator.languages` (qualquer `pt-*` vira `pt-BR`, qualquer `en-*` vira `en`) → inglês. Só a escolha explícita no seletor é persistida. O evento `languageChanged` atualiza `<html lang>`. O seletor (`components/LanguageSwitcher.tsx`) é um `<select>` nativo com rótulo oculto e opções em endônimo com `lang` próprio, injetado no `Header` pela nova prop `actions` (o `Header` continua sem depender do i18n). `AppLayout`, páginas, `PageLoading` e `RouteError` usam `useTranslation`.
- **Justificativa:** dois idiomas e um arquivo pequeno cada não justificam backend HTTP nem pacote extra de detecção; recursos embutidos tornam a inicialização síncrona (sem flash de chaves e sem atraso no LCP da landing). Ler e gravar o `localStorage` com `try/catch` evita quebra em modo privado. Um teste garante que `en.json` e `pt-BR.json` têm as mesmas chaves e os mesmos placeholders.
- **Limitação:** os dois idiomas entram no chunk principal (poucos KB); com mais idiomas, convém carregar recursos sob demanda. O `index.html` estático continua com `lang="en"` até o JavaScript rodar. `pt-PT` é atendido com pt-BR. Textos dos pacotes IVF (por idioma no manifest) serão ligados ao idioma ativo nas tarefas da garagem e do explorador.

### D30 · Hero da landing como SVG inline próprio (sem arquivo para preload)
- **Escolha:** a arte do hero é um componente React (`apps/web/src/components/hero/HeroIllustration.tsx`) que desenha em SVG inline a silhueta lateral do veículo demonstrativo (AE86 demo) com linhas técnicas: linha do solo, eixos das rodas, grade de referência, compartimento do motor tracejado em vermelho e cotas de entre-eixos e comprimento **sem números**. `width`/`height` fixos (1200 × 480), `viewBox` e `aspect-ratio` (classe `aspect-[5/2]`) reservam o espaço antes da pintura (CLS zero). Cores vêm de `palette` (tokens). `role="img"` com `<title>`/`<desc>` localizados (en/pt-BR) e legenda visível "ilustração demonstrativa" em `<figcaption>`. A geometria (caminho da carroceria, rodas, compartimento do motor) é exportada como constantes para teste.
- **Justificativa:** inline elimina a requisição da imagem no caminho crítico — o "preload" pedido fica atendido por construção (o desenho chega no mesmo chunk JS da landing, sem fetch extra; tamanho não medido aqui); um `<link rel="preload">` para um arquivo não usado na primeira pintura geraria aviso "preloaded but not used". Sem `<text>` no SVG, não há fontes a carregar nem medidas não verificadas apresentadas como dados. Desenho em código (polígonos e arcos) mantém autoria original verificável e dispensa fotografia de terceiros (D14).
- **Limitação:** a landing é uma rota lazy, então o hero aparece após o chunk da landing (não está no HTML estático); proporções ilustrativas, não revisadas visualmente em navegador neste ambiente. Não há versão em arquivo `.svg` em `public/` — o fallback sem WebGL (F9) poderá reutilizar o componente. Fotografias reais só entram com licença verificada (`CREDITS.md`).

### D31 · Landing page sem three.js e microinterações só com transform sob `motion-safe:`
- **Escolha:** `apps/web/src/pages/LandingPage.tsx` tem quatro blocos: hero (eyebrow, `h1` "Beyond the Bodywork" em `type-hero`, lead, CTA "Enter the garage" para `/garage`, link secundário para a âncora `#landing-ivf` e a ilustração do D30), "Inside the machine" (quatro destaques qualitativos — vista explodida, ciclo de quatro tempos, peça por peça, dados com fonte — sem números nem métricas), "Open format, open source" (três pontos do IVF e um trecho do manifest real `ae86-demo`, conferido por teste contra o arquivo) e o rodapé compartilhado do `AppLayout` (créditos e aviso de geometria demonstrativa). Microinterações: elevação dos cartões (`-translate-y-1`) e deslocamento da seta dos links (`translate-x-1`), apenas `transition-transform` e todas com prefixo `motion-safe:`. O texto do hero não é animado. Textos en/pt-BR em `landing.*`.
- **Justificativa:** `motion-safe:` gera as regras dentro de `@media (prefers-reduced-motion: no-preference)`, então quem pede movimento reduzido não recebe nenhuma transição (além do zeramento global de durações em `styles.css`). Animar só `transform` evita layout/paint. Não animar o título evita atrasar o LCP. A verificação "a rota / não carrega three" é feita por `tests/landing-page.test.ts`, que percorre o grafo de imports estáticos a partir de `LandingPage.tsx` e falha se alcançar `three`, `@react-three/*`, arquivos de viewer/explore ou qualquer `import()` dinâmico.
- **Limitação:** a checagem é estática sobre os fontes (não analisa o chunk gerado pelo `vite build`, que não roda nos testes); a regra de movimento é verificada por varredura das classes no código-fonte, já que o jsdom não aplica CSS. O `Button` base mantém `transition-colors` (mudança de cor de estado, não microinteração de movimento). Aparência e desempenho não foram medidos em navegador neste ambiente.

### D32 · Testes de aceitação da landing e contraste calculado em código
- **Escolha:** `apps/web/src/pages/landing.acceptance.test.tsx` renderiza a landing pelas rotas reais (shell completo) com Testing Library e verifica: um único `h1` e CTA com link para `/garage` (e navegação efetiva); troca de idioma pelo seletor do cabeçalho alterando textos, `<title>`, `<html lang>` e o valor salvo no `localStorage`; skip link como primeiro elemento focável por teclado, apontando para o `<main>` (`tabindex="-1"`); axe-core sem violações `serious`/`critical` em en e pt-BR (no `body`) e regras de documento (`document-title`, `html-has-lang`, `html-lang-valid`, `valid-lang`). O contraste dos tokens é testado com uma implementação WCAG 2.x independente da de `tokens.ts` (com conferência cruzada): todo par aprovado para texto normal e todo papel de texto usado na landing atinge ≥ 4,5:1, e nenhum par abaixo disso é aprovado para texto normal.
- **Justificativa:** a regra `color-contrast` do axe depende de layout e cores computadas que o jsdom não fornece; desativá-la no axe e calcular o contraste dos tokens em código dá uma verificação determinística. Uma segunda implementação da fórmula evita que um erro em `tokens.ts` passe despercebido pelo próprio teste.
- **Limitação:** o contraste é verificado sobre os tokens, não sobre os pixels renderizados (sobreposições, opacidade e imagens não são cobertas); a auditoria axe em navegador real fica para o CI/roteiro manual.

### D33 · Store do explorador com zustand, ids do pacote e fatores normalizados
- **Escolha:** `apps/web/src/features/explorer/store.ts` (zustand 5, sem three.js) guarda `mode`, `selectedId`, `isolatedIds`, `bodyVisible`, `openings` (fator 0..1 por id de componente — capô e portas são os componentes com interação `open` no IVF), `explode` (0..1) e `cameraId` (id de preset de câmera do pacote). Ações validam a entrada (modo desconhecido ignorado, ids vazios rejeitados, valores fora de 0..1 limitados e não finitos viram 0). `createExplorerStore(overrides)` cria stores independentes (testes, múltiplos viewers) e `reset()` restaura o estado inicial configurado, sem compartilhar arrays/objetos; `useExplorerStore` é o hook global. Helpers puros `isComponentVisible` e `selectOpening` serão usados pela cena.
- **Justificativa:** manter a lógica fora do Three.js permite testar tudo em jsdom (D7); usar ids e fatores normalizados deixa a cena traduzir o estado em transformações a partir das dobradiças e offsets declarados no pacote, sem que a store invente recursos.
- **Limitação:** a store não conhece o pacote — quais modos/peças/câmeras existem é filtrado pela toolbar e pela cena (tarefas seguintes); um id inexistente no pacote é aceito pela store e simplesmente não tem efeito na cena.

### D34 · Capacidades derivadas do pacote por função pura
- **Escolha:** `apps/web/src/features/explorer/capabilities.ts` exporta `getCapabilities(manifest)`, que devolve `modes` (na ordem de `EXPLORER_MODES`), `supports` (booleano por chave: exterior, engine, transmission, suspension, brakes, exploded, openHood, openDoors, hideBody, animations) e as listas de ids que a cena usa (`hoodIds`, `doorIds`, `openableIds`, `bodyIds`, `explodableIds`, `selectableIds`, `isolatableIds`, `animations`). Regras: um modo de sistema existe se há componente num sistema daquele `kind` (Exterior ↔ `body`); `exploded` exige `explodeOffset` finito e não nulo; abrir exige interação `open` com dobradiça válida (pivô finito, eixo x/y/z, ângulo ≠ 0); `hideBody` exige componente de sistema `body` com interação `hide`; animações só com tipo conhecido e todos os alvos declarados. A entrada é tipada estruturalmente (subconjunto de `IvfManifest`) e entradas malformadas resultam em "nada suportado", sem exceção.
- **Justificativa:** a UI mostra apenas o que o pacote declara (F2/F3) e a regra fica testável em jsdom sem WebGL (D7); o tipo estrutural evita acoplar o app ao build de `packages/ivf` e aceita manifests vindos tanto do repositório estático quanto da API (D11).
- **Limitação:** o IVF 0.1 não tem campo de papel para aberturas, então capô e portas são reconhecidos pela convenção de id (token `hood`/`bonnet` e `door`); outras aberturas (ex.: tampa do porta-malas) ficam só em `openableIds`. Um campo explícito pode entrar numa versão futura do formato.

### D35 · Geometria procedural do ae86-demo em módulo puro de Three.js
- **Escolha:** `apps/web/src/features/explorer/procedural/ae86Demo.ts` exporta `buildAe86Demo()`, que cria uma instância independente (raiz `AE86_Demo`) com um nó por componente IVF, com nome igual ao `nodeName`, filho direto de uma raiz sem transformação. Assim, `explodeOffset` e pivôs de dobradiça do manifest valem direto na posição local. Capô e portas têm a origem no pivô declarado (abrir = girar o nó no eixo do manifest). O virabrequim e os comandos têm a origem no eixo (Z local). O pistão tem a origem no pino e a biela na cabeça maior, com `crankSliderPose()` (cinemática biela-manivela pura) definindo a pose de repouso: cilindros 1 e 4 no PMS e 2 e 3 no PMI. A carroceria usa blocos chanfrados (`ExtrudeGeometry` com bevel de 1 segmento) e perfis laterais com caixa de roda. Para reduzir draw calls, as peças estáticas da carroceria são fundidas por material (`mergeGeometries`), 4 pistões, 4 bielas, 4 rodas, 2 portas e 2 comandos compartilham geometria, e há um material por papel de superfície (11 no total, 32 meshes). Nós e meshes levam `userData.ivfNodeName` (picking) e `restPosition`/`restRotation` (restauração). `dispose()` libera geometrias e materiais uma única vez.
- **Justificativa:** gerar a geometria em código evita GLB binário sem fonte verificável (D5) e roda em jsdom sem WebGL (D7). Usar nomes e pivôs iguais aos do manifest permite que a cena aplique só os dados declarados no pacote.
- **Limitação:** a geometria é estilizada e não é réplica (proporções em unidades de cena, não medidas técnicas). Como os materiais são compartilhados, o destaque de seleção precisa de override por mesh, sem alterar o material. O bloco é opaco, então ver os pistões exige ocultar ou isolar o bloco, como o pacote permite.

### D36 · Convenção de eixos do IVF e correção do sinal das portas do exemplo
- **Escolha:** registrada em `docs/ivf/SPEC.md` a convenção glTF: +Y para cima, +Z para a frente do veículo e +X para o lado esquerdo, com 1 unidade de cena ≈ 1 m. Nessa convenção, a dobradiça das portas do `ae86-demo` girava a borda traseira para dentro da cabine, então os ângulos foram trocados (porta esquerda −60°, porta direita +60°). O capô (−55° em X) já estava correto.
- **Justificativa:** sem uma convenção explícita, pivô e ângulo de dobradiça são ambíguos entre pacotes. O teste da geometria aplica as dobradiças do manifest e verifica que capô e portas abrem para fora.
- **Limitação:** o validador ainda não verifica semanticamente o sentido de abertura (depende da geometria). Isso fica coberto só pelos testes do pacote de exemplo.

### D37 · Viewer R3F lazy, renderização sob demanda e câmera em funções puras
- **Escolha:** `apps/web/src/features/explorer/viewer/` separa a lógica dos componentes. A lógica fica em funções puras: `camera.ts` normaliza os presets de `cameras` do manifest (descarta vetores inválidos e ids duplicados, limita o FOV a 15–75°, limita o zoom a 0,5–50 unidades e sempre inclui a distância do próprio preset), escolhe o preset (id explícito → modo atual → primeiro → padrão interno), define os limites do OrbitControls (ângulo polar entre 0,15 rad e π/2 − 0,04, sem pan) e calcula as transições (900 ms, ease-in-out cúbico, alvo em linha reta e câmera interpolada em coordenadas esféricas pelo arco mais curto). `quality.ts` mapeia o `factor` do `PerformanceMonitor` para um DPR em [1, min(dpr do dispositivo, 2)], em passos de 0,25. Os componentes são `LazyViewer.tsx` (`React.lazy`, sem import estático de three/R3F/drei), `Viewer.tsx` (`Canvas frameloop="demand"`, DPR adaptativo e aviso de geometria demonstrativa em overlay DOM) e `Scene.tsx` (iluminação de estúdio com `Environment` local feito de `Lightformer`s, renderizado uma vez, sem HDR remoto nem `preset`; chão neutro; modelo criado num efeito e descartado no unmount; rig de câmera; aviso de perda de contexto WebGL). Durante uma transição o OrbitControls fica desativado e é reativado no fim. Sob `prefers-reduced-motion` a transição é instantânea e o damping é desligado. O primeiro posicionamento é sempre instantâneo. `models.ts` só constrói `procedural:<id conhecido>`; qualquer outro caminho (GLB, URL) não carrega nada por enquanto.
- **Justificativa:** com `frameloop="demand"` e o DPR adaptativo, a GPU fica ociosa quando nada muda (F13). Deixar a regra fora do R3F permite testá-la em jsdom sem WebGL (D7). O `Environment` com Lightformers dá reflexos de estúdio sem baixar arquivos (sem rede, D10). Interpolar em coordenadas esféricas faz a câmera contornar o carro em vez de atravessá-lo.
- **Limitação:** os testes não renderizam WebGL: `Viewer.test.tsx` substitui Canvas, drei e Scene por stubs DOM, e `Scene.tsx` é verificado por funções puras e checagens estáticas do código. Rotação, zoom e a qualidade visual reais exigem o roteiro manual em navegador. O viewer ainda não está ligado à página `/explore` nem aplica seleção, isolamento, aberturas e vista explodida à cena (tarefas seguintes). O carregamento de GLB fica para o pipeline de ativos.

### D38 · Seleção por raycast mapeado ao nodeName, destaque por variantes de material e lista acessível
- **Escolha:** as regras ficam em `features/explorer/selection.ts`, que é puro e não importa Three.js. Um acerto do raycast (`event.intersections` do R3F, em ordem de distância) sobe pela hierarquia até achar um nó cujo `userData.ivfNodeName` (ou `name`) seja um `nodeName` declarado, e então devolve o id do componente. Objetos invisíveis e peças esmaecidas ou ocultas pelo isolamento são ignorados, e o clique passa através deles. Só componentes com a interação `select` podem ser escolhidos. Um clique só conta se o ponteiro se moveu no máximo 6 px (`event.delta`), para que arrastar e girar a câmera não selecione nada. Cada componente recebe um estado visual: `hidden` (carroceria oculta, ou isolamento no estilo `hide`), `dimmed` (isolamento no estilo padrão `dim`), `selected`, `hovered` ou `normal`. `viewer/highlight.ts` aplica esse estado sem alterar os materiais compartilhados da geometria procedural: troca o material de cada mesh por uma variante clonada e guardada em cache (emissivo `palette.signal` com intensidade 0,45 na seleção e 0,2 no hover; opacidade 0,12 sem depthWrite no esmaecimento). O processo é reversível, e no unmount as variantes são descartadas e os originais restaurados. O hover só existe quando `(hover: hover) and (pointer: fine)` é verdadeiro e o evento vem de mouse ou caneta. Esc (listener em `window` enquanto o viewer está montado, e também na lista) limpa a seleção. `ComponentList.tsx` lista, fora do canvas e agrupados por sistema, os componentes selecionáveis como botões `aria-pressed`, com um botão "Isolar" só para quem declara `isolate`, além de "Limpar seleção" e "Mostrar todas as peças". Os nomes vêm do pacote, localizados (`localize.ts`: idioma exato → subtag primária → `en`).
- **Justificativa:** o mapeamento pelo `nodeName` é o mesmo contrato do IVF para GLB e para a geometria procedural, então a seleção funcionará com GLB sem mudanças. Variantes de material evitam que destacar um pistão acenda os quatro, porque eles compartilham material. O emissivo sutil é mais barato que um pós-processamento de contorno (sem passes extras, de acordo com F13). A lista compartilha a store com o canvas e funciona sem WebGL e por teclado (F9, acessibilidade).
- **Limitação:** o destaque é emissivo e não um contorno real (outline exigiria pós-processamento ou malhas duplicadas). Isso pode ser revisto após a medição de desempenho. As variantes têm a mesma aparência para todas as malhas de um mesmo material de origem. O raycast real, o hover e a aparência só podem ser verificados no roteiro manual em navegador. Nos testes, `Scene.tsx` é coberto por funções puras, pelo controlador aplicado à geometria real em jsdom e por checagens estáticas. A lista e o viewer ainda não estão montados na página `/explore`, o que fica para a tarefa da página e toolbar do explorador.

### D39 · Vista explodida e aberturas calculadas a partir da pose de repouso
- **Escolha:** a matemática fica em `features/explorer/articulation.ts`, que é puro e não importa Three.js. `computeExplodedPosition(base, offset, factor)` devolve `base + offset × factor`, com o fator limitado a 0..1 (valor não finito vira 0) e offset inválido ignorado. A abertura gira o nó em torno do `hinge` `open` declarado no IVF (`pivot`, `axis`, `angleDeg × fator`, regra da mão direita). A rotação vem primeiro e a translação da vista explodida depois, então uma porta aberta também se afasta na vista explodida. `buildArticulatedParts` usa as mesmas regras de `getCapabilities` (offset não nulo, hinge válido, sistema declarado) e exige `nodeName`. `viewer/articulator.ts` guarda a posição e o quaternion de repouso de cada nó uma vez e calcula cada pose a partir deles, sem acumular. Assim o fator 0 restaura exatamente o transform original, e `dispose()` devolve tudo ao repouso. A vista explodida segue o slider de imediato. As aberturas são animadas a 1,6/s (cerca de 0,6 s) com `useFrame`, pedem frames só enquanto se movem (`frameloop="demand"`) e são instantâneas sob `prefers-reduced-motion`. `ArticulationControls.tsx` fica fora do canvas e oferece: um `input type="range"` rotulado de 0 a 1 (passo 0,01, `aria-valuetext` em %); os botões `aria-pressed` "Ocultar carroceria", "Abrir capô" e "Abrir portas", cada um só quando o pacote declara o recurso; e "Restaurar", que chama `reset()` da store (montado, fechado, carroceria visível, sem seleção nem isolamento, câmera padrão) e fica desabilitado quando não há nada a restaurar. Capô e portas abrem e fecham em grupo: se todos estão abertos, fecham; senão, abrem.
- **Justificativa:** calcular sempre a partir do repouso torna o processo reversível por construção e evita deriva numérica. Funções puras e o controlador sobre objetos Three.js comuns são testáveis em jsdom sem WebGL (D7). Pelo D10, só o que o pacote declara se move.
- **Limitação:** os pivôs ficam no espaço do nó pai, o que pressupõe que os nós de componente são filhos diretos de uma raiz sem transform (convenção do IVF, ver SPEC). Hierarquias GLB mais profundas exigirão converter o pivô para o espaço local. A vista explodida move cada componente de uma vez, sem sequência por etapas. O efeito visual real só pode ser verificado no roteiro manual em navegador. Os controles ainda não estão montados na página `/explore` (tarefa da página/toolbar).
