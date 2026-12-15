# 03 · Design system — tokens e tipografia

Identidade visual do INITIAL AUTO: editorial, escura, técnica. Os tokens vivem em
`apps/web/src/styles.css` (bloco `@theme static` do Tailwind CSS v4) e são espelhados em
`apps/web/src/design/tokens.ts` para uso em TypeScript (materiais Three.js, overlays) e para a
verificação de contraste. O teste `apps/web/src/design/tokens.test.ts` mantém os dois arquivos e
este documento sincronizados.

## 1. Paleta

### Primitivos

| Token | Hex | Papel |
|---|---|---|
| `--color-carbon` | `#0A0A0A` | Fundo principal (carbono) |
| `--color-graphite` | `#141414` | Superfícies elevadas, painéis (grafite) |
| `--color-editorial` | `#F4F4F0` | Texto principal (branco editorial) |
| `--color-signal` | `#E32636` | Vermelho da marca: preenchimentos, tipografia grande, bordas |
| `--color-signal-bright` | `#FF4D5A` | Vermelho para texto pequeno, links e anel de foco em fundo escuro |
| `--color-metal` | `#8A8F98` | Texto secundário, metadados (cinza metálico) |
| `--color-hairline` | `#2B2B2B` | Filetes e divisórias **decorativas** (sem requisito de contraste) |

O `#E32636` atinge só 4,33:1 sobre o carbono: abaixo de 4,5:1, não serve para texto de tamanho
normal (WCAG 1.4.3). Por isso existe `signal-bright` (`#FF4D5A`), derivado do vermelho da marca
para texto e foco. O `signal` original continua sendo a cor da marca em áreas grandes.

### Papéis semânticos (usados pelos componentes)

| Papel | Aponta para | Utilitários Tailwind |
|---|---|---|
| `--color-ink` | `carbon` | `bg-ink`, `text-ink` |
| `--color-panel` | `graphite` | `bg-panel` |
| `--color-paper` | `editorial` | `text-paper`, `bg-paper` |
| `--color-muted` | `metal` | `text-muted` |
| `--color-accent` | `signal-bright` | `text-accent`, `bg-accent` |
| `--color-focus` | `signal-bright` | anel de foco global |

Os componentes usam os papéis; trocar um tema significa remapear os papéis, não editar componentes.

## 2. Contraste verificado por cálculo

Fórmula da WCAG 2.x: luminância relativa
`L = 0,2126·R + 0,7152·G + 0,0722·B`, com cada canal sRGB linearizado
(`c ≤ 0,04045 ? c/12,92 : ((c+0,055)/1,055)^2,4`), e razão `(L_clara + 0,05) / (L_escura + 0,05)`.
O cálculo está em `contrastRatio()` (`tokens.ts`), testado contra valores de referência
(preto/branco = 21:1; `#767676`/branco ≈ 4,54:1).

Limiares: **AA** texto normal ≥ 4,5:1 · **AA grande** (≥ 24 px, ou ≥ 18,66 px em negrito) e
componentes de interface/foco (1.4.11) ≥ 3:1 · **AAA** ≥ 7:1.

| Frente | Fundo | Razão | Nível | Uso aprovado |
|---|---|---|---|---|
| `editorial` | `carbon` | 17.96:1 | AAA | Texto corrido |
| `editorial` | `graphite` | 16.71:1 | AAA | Texto em painéis |
| `metal` | `carbon` | 6.09:1 | AA | Texto secundário |
| `metal` | `graphite` | 5.67:1 | AA | Texto secundário em painéis |
| `signal-bright` | `carbon` | 6.09:1 | AA | Texto de destaque, links, anel de foco |
| `signal-bright` | `graphite` | 5.67:1 | AA | Destaque em painéis |
| `carbon` | `signal-bright` | 6.09:1 | AA | Rótulo do botão primário |
| `carbon` | `editorial` | 17.96:1 | AAA | Skip link, blocos invertidos |
| `signal` | `carbon` | 4.33:1 | AA grande | Tipografia display, preenchimentos, bordas |
| `signal` | `graphite` | 4.03:1 | AA grande | Tipografia display em painéis |
| `editorial` | `signal` | 4.14:1 | AA grande | Rótulo grande sobre preenchimento da marca |
| `metal` | `editorial` | 2.95:1 | Reprovado | **Proibido** (cinza sobre fundo claro) |

Regras:

- Texto menor que 24 px (ou 18,66 px em negrito) nunca usa `signal`; use `accent`.
- `metal` só sobre `carbon`/`graphite`. Em superfícies claras, use `carbon`.
- `carbon` × `graphite` dá ~1,08:1: a diferença de superfície é decorativa e não pode ser a única
  pista de estado ou agrupamento.
- O anel de foco (`signal-bright`) passa de 3:1 nos dois fundos escuros (6,09 e 5,67).

## 3. Tipografia

Fontes self-hosted via Fontsource (nenhuma requisição a CDN), todas com `font-display: swap`:

| Família | Pacote | Arquivo importado (`main.tsx`) | Uso |
|---|---|---|---|
| Archivo Variable | `@fontsource-variable/archivo` | `wdth.css` (eixos `wght` 100–900 e `wdth` 62–125%) | Display e texto |
| JetBrains Mono | `@fontsource/jetbrains-mono` | `400.css`, `700.css` | Dados técnicos, unidades, rótulos |

Os arquivos `woff2` são divididos por `unicode-range` (latin, latin-ext, vietnamese…): o
navegador baixa só os subconjuntos usados na página.

### Escala fluida

`clamp(mín, base + inclinação·vw, máx)` interpolando entre viewport de 360 px e 1440 px. Mínimo e
máximo em `rem`, para respeitar o zoom e o tamanho de fonte do usuário (WCAG 1.4.4).

| Token | Mín (360 px) | Máx (1440 px) | Altura de linha | Uso |
|---|---|---|---|---|
| `--text-caption` | 12 px | 13 px | 1.5 | Legendas, fontes, dados |
| `--text-body` | 16 px | 18 px | 1.6 | Texto corrido |
| `--text-lead` | 18 px | 22 px | 1.5 | Linha fina, introduções |
| `--text-title` | 22 px | 32 px | 1.2 | Títulos de seção |
| `--text-headline` | 28 px | 48 px | 1.05 | Manchetes |
| `--text-display` | 40 px | 88 px | 0.95 | Títulos de página |
| `--text-hero` | 48 px | 128 px | 0.9 | Hero da landing |

Utilitários compostos (`@utility`):

- `type-hero`, `type-display`, `type-headline`: Archivo condensada pelo eixo de largura
  (`font-stretch` 72–85%), peso 750–850, espaçamento negativo.
- `type-data`: JetBrains Mono, `tabular-nums slashed-zero` (colunas de números alinhadas).
- `type-eyebrow`: rótulo em mono, caixa-alta, espaçamento 0.3em.

## 4. Grid editorial

`grid-editorial`: 12 colunas em todas as larguras (`--grid-columns: 12`), filhos posicionados com
`col-span-*` / `col-start-*`.

| Token | Valor | Observação |
|---|---|---|
| `--grid-gutter` | 12 px → 32 px (fluido) | Espaço entre colunas |
| `--grid-margin` | 20 px → 64 px (fluido) | Margem lateral |
| `--container-editorial` | 90rem (1440 px) | Largura máxima |
| `--container-measure` | 68ch | Medida de leitura (`max-w-(--container-measure)`) |

No celular, o conteúdo costuma ocupar `col-span-12`; a divisão fina aparece a partir de `md`.

## 5. Espaçamento

Base do Tailwind: `--spacing: 0.25rem` (`p-4` = 1rem). Ritmo semântico:

| Token | Valor | Uso |
|---|---|---|
| `--spacing-gutter` | = `--grid-gutter` | `gap-gutter` |
| `--spacing-margin` | = `--grid-margin` | `px-margin` |
| `--spacing-block` | 24 px → 44 px | Entre blocos de uma seção |
| `--spacing-section` | 64 px → 128 px | Entre seções |

## 6. Movimento

| Token | Valor | Uso |
|---|---|---|
| `--duration-instant` | 80 ms | Hover, pressão |
| `--duration-fast` | 160 ms | Troca de estado de controle |
| `--duration-base` | 240 ms | Padrão das transições (`--default-transition-duration`) |
| `--duration-slow` | 420 ms | Painéis, bottom sheet |
| `--duration-cinematic` | 900 ms | Transições de câmera, revelações da landing |
| `--ease-editorial` | `cubic-bezier(0.2, 0, 0, 1)` | Entrada (padrão) |
| `--ease-exit` | `cubic-bezier(0.4, 0, 1, 1)` | Saída |

Com `prefers-reduced-motion: reduce`, todas as `--duration-*` viram `0ms` e animações/transições
CSS são praticamente anuladas. Código TypeScript que anima (câmera, motor) deve consultar a mesma
media query, conforme as premissas do produto (transições de câmera desligadas, animações
iniciando pausadas).

## 7. Foco visível

Regra global em `@layer base`: todo `a`, `button`, campo, `summary` e elemento com `tabindex`
focável recebe, em `:focus-visible`, contorno de `2px` (`--focus-ring-width`) na cor `--color-focus`
com afastamento de `3px` (`--focus-ring-offset`). Em `forced-colors: active` o contorno usa
`Highlight`. Componentes não devem remover o contorno sem oferecer substituto equivalente.

## 8. Componentes base

Em `apps/web/src/components/ui` (exportados por `index.ts`). Estilo plano: **sem sombras,
gradientes, desfoque ou glassmorphism** — o teste `ui.test.tsx` procura esses utilitários no
código-fonte dos componentes.

| Componente | Regras de acessibilidade |
|---|---|
| `Button` (`primary`, `outline`, `icon`) | `type="button"` por padrão; alvo mínimo 44 × 44 px; `icon` exige `label` (vira `aria-label` e `title`) e esconde o ícone com `aria-hidden`. `buttonClasses()` aplica o mesmo visual a links. |
| `NavigationLink` | Página ativa com `aria-current="page"` e sublinhado (não só cor). |
| `Header` | Skip link como primeiro elemento focável, logotipo com `alt`, `<nav>` rotulada. Textos por props (i18n); prop `actions` recebe o seletor de idioma. |
| `Footer` | Landmark `contentinfo`, resumo de créditos/licenças espelhando `CREDITS.md` e aviso de geometria demonstrativa. |
| `SpecList` + `SpecRow` | Pares `dt`/`dd`; valor com unidade, `StatusBadge` e fonte. `verified` sem fonte é exibido como "Not verified"; valor desconhecido vira "—" com texto "Not available" para leitores de tela; links de fonte só `http(s)` absolutos, sem credenciais. Números formatados por `Intl.NumberFormat` do idioma. |
| `StatusBadge` | Texto escrito ("Not verified"/"Verified") + glifo diferente; nunca só cor. |
| `SectionHeading` | `h2`–`h4` (o `h1` é do título da página), eyebrow e linha fina opcionais. |

Cores usadas seguem os pares aprovados da seção 2 (`carbon` sobre `signal-bright` no botão
primário; bordas `metal`/`paper` ≥ 3:1).

## 9. Limitações

- As razões de contraste valem para cores sólidas. Texto sobre imagens ou gradientes precisa de
  verificação própria.
- O Vitest não processa CSS: o teste confere a declaração dos tokens, não o CSS gerado. A
  verificação visual em navegador fica no roteiro manual.
- Logo e favicon são tarefas separadas e serão registrados em `CREDITS.md`.
