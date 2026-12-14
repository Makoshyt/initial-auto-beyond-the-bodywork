# 01 · Discovery — INITIAL AUTO — Beyond the Bodywork

> **Natureza deste documento.** Discovery **qualitativo**, escrito sem acesso à rede. Não há
> pesquisa de mercado, entrevistas, medições nem números coletados. Toda observação sobre
> produtos de terceiros é uma hipótese de trabalho e está marcada como **a verificar** até que
> um contribuidor a confirme com fonte citada (link, data de acesso e trecho relevante).
> Nenhum concorrente é citado por nome para evitar afirmações factuais sem fonte.

## Convenções

| Marcador | Significado |
| --- | --- |
| **a verificar** | Hipótese plausível, ainda sem fonte. Não deve ser usada como fato em README, landing ou ficha técnica. |
| **decisão** | Escolha do projeto (registrada em `docs/DECISOES.md`), não um fato sobre o mercado. |
| **meta** | Objetivo de projeto ainda **não medido**. Só vira métrica após medição real com condições de teste documentadas. |

Para promover um item de **a verificar** a confirmado, abra um pull request que acrescente a
referência na seção [Registro de verificação](#registro-de-verificação).

## 1. Problema e público

- **Problema:** quem se interessa por mecânica automotiva costuma encontrar, de um lado,
  experiências visuais focadas na carroceria e, de outro, material técnico em texto ou
  diagramas estáticos, com pouca ponte entre os dois. **a verificar**
- **Público-alvo (hipótese):** entusiastas, estudantes de cursos técnicos e de engenharia,
  educadores e desenvolvedores 3D que queiram contribuir com veículos. **a verificar**
- **Fora do público:** profissionais em busca de diagnóstico ou procedimento de manutenção
  real (fora do escopo do projeto).

## 2. Análise qualitativa de categorias de concorrentes

A análise é por **categoria**, não por produto. As características abaixo descrevem padrões
que esperamos encontrar; cada uma precisa de confirmação.

### 2.1 Configuradores de montadoras

- **O que costumam oferecer (a verificar):** visual de alta fidelidade do exterior e do
  interior, troca de cores, rodas e acabamentos, câmeras pré-definidas.
- **Limitações prováveis (a verificar):** foco comercial (preço, versões, concessionárias);
  pouco ou nenhum acesso a componentes mecânicos; restritos aos modelos atuais da própria
  marca; formato de dados fechado.
- **Lição para o INITIAL AUTO:** presets de câmera e transições suaves são uma expectativa do
  público; o projeto deve igualar a sensação de cuidado visual sem a camada comercial
  (marketplace e monetização estão fora do escopo).

### 2.2 Visualizadores educacionais de motor

- **O que costumam oferecer (a verificar):** animações do ciclo de quatro tempos, cortes de
  cilindro, explicações de componentes isolados.
- **Limitações prováveis (a verificar):** motores genéricos, desvinculados de um veículo real;
  conteúdo frequentemente em vídeo (não interativo) ou em plataformas proprietárias; nem
  sempre indicam fontes do conteúdo técnico.
- **Lição:** a animação do motor deve ser interativa (play, pausa, velocidade), calculada por
  cinemática biela-manivela e acompanhada de aviso explícito de que é **educacional, não uma
  simulação física**.

### 2.3 Galerias e repositórios de modelos 3D

- **O que costumam oferecer (a verificar):** visualização 3D genérica (órbita, zoom, às vezes
  vista explodida), grande variedade de modelos enviados por usuários.
- **Limitações prováveis (a verificar):** licenças heterogêneas e às vezes ambíguas; modelos
  sem semântica (malhas sem nome de peça, função ou relação mecânica); qualidade e escala
  inconsistentes; risco de modelos extraídos de jogos sem autorização.
- **Lição:** a semântica (o que é cada peça e como se relaciona) é o valor central; licença e
  autoria devem ser dados obrigatórios do pacote, não metadado opcional.

### 2.4 Síntese

| Aspecto | Configuradores | Visualizadores de motor | Galerias 3D | INITIAL AUTO (decisão) |
| --- | --- | --- | --- | --- |
| Foco | Venda (a verificar) | Ensino (a verificar) | Exibição (a verificar) | Ensino + exploração |
| Acesso à mecânica | Baixo (a verificar) | Alto, genérico (a verificar) | Variável (a verificar) | Alto, por veículo |
| Formato aberto | Não (a verificar) | Raro (a verificar) | Arquivo 3D sem semântica (a verificar) | IVF aberto + JSON Schema |
| Fontes citadas | — (a verificar) | Variável (a verificar) | Raro (a verificar) | Obrigatórias por valor |
| Código aberto | Não (a verificar) | Raro (a verificar) | Raro (a verificar) | Sim (MIT) |

## 3. Diferenciais

1. **Formato aberto IVF (decisão).** Um veículo é um pacote declarativo: manifest JSON validado
   por JSON Schema + GLB. O manifest descreve componentes, sistemas, relações mecânicas,
   câmeras, pontos de interação, offsets de desmontagem, animações de tipos permitidos,
   licenças e referências. Qualquer pessoa pode criar e validar um pacote com a CLI.
2. **Foco educacional (decisão).** Cada peça tem função, descrição, relações e sintomas de
   falha possíveis, todos com referência; o que não tem fonte aparece como **não verificado**.
3. **Dados verificáveis (decisão).** Todo valor técnico tem unidade, fonte e status; o padrão é
   `unverified` até revisão humana.
4. **Open source e contribuição internacional (decisão).** Código MIT, interface em inglês e
   português do Brasil, textos localizados dentro do pacote IVF e contribuições por pull request
   (sem upload público).
5. **Segurança por desenho (decisão).** Pacotes sem scripts, shaders ou URLs externas; hash e
   limites de tamanho (manifest até 256 KB, GLB até 25 MB, até 500 componentes).
6. **Honestidade visual (decisão).** A geometria do AE86 é procedural e própria, identificada
   visivelmente como demonstração, não réplica exata.

Hipótese a validar com usuários: a combinação "veículo específico + mecânica explicada +
fontes" seria pouco comum entre as categorias acima. **a verificar**

## 4. Referências visuais (descritas em texto)

Sem imagens de terceiros neste repositório. As referências abaixo são direções de estilo
descritas em palavras; nenhuma reproduz uma marca, jogo ou obra específica.

- **Editorial automotivo:** fundo escuro e neutro, um único veículo em destaque com luz de
  recorte lateral, muito espaço negativo, tipografia grande e condensada para títulos e
  monoespaçada para dados técnicos (fontes já previstas: Archivo variável e JetBrains Mono).
- **Prancha técnica / desenho de corte:** linhas finas, cotas e rótulos com linhas-guia,
  paleta reduzida com uma cor de destaque para a peça selecionada.
- **Vista explodida de manual:** peças afastadas ao longo de eixos claros, preservando a
  ordem de montagem; o slider deve permitir ver o estado intermediário e voltar ao montado.
- **Interface discreta:** painéis translúcidos e compactos que não competem com o 3D; no
  mobile, bottom sheet arrastável.
- **Coleção de museu, não vitrine:** a garagem apresenta fichas editoriais, sem preços, selos
  de oferta ou chamadas comerciais.
- **Landing:** ilustração vetorial própria do veículo como imagem estática (sem fotografia e
  sem WebGL no carregamento inicial).

## 5. Estratégia de performance

Todas as metas abaixo são **metas**, não medições. Nenhum resultado será publicado sem medição
real e registro das condições de teste (dispositivo, navegador, rede, build).

- **Landing sem WebGL:** a primeira tela é HTML/CSS com ilustração vetorial otimizada; o
  bundle de three.js, React Three Fiber e Drei é carregado só na rota do explorador (rotas
  lazy e code splitting do Vite). Meta: JS inicial da landing até 120 KB gzip.
- **Renderização sob demanda:** `frameloop="demand"`; quadros apenas quando há interação,
  animação ativa ou mudança de estado.
- **Qualidade adaptativa:** DPR adaptativo e modo reduzido (via `PerformanceMonitor` do Drei)
  com meta de 30 FPS em dispositivos modestos.
- **Ativos leves:** GLB com compressão Meshopt por padrão (decoder local, sem CDN); Draco e
  KTX2 opcionais e documentados; geometria procedural do AE86 com contagem de polígonos
  contida.
- **Lógica isolada:** cinemática do motor, offsets de explosão e estado de seleção como funções
  puras testáveis, fora do loop de renderização.
- **Descarte de recursos:** liberar geometrias, materiais e texturas ao desmontar o viewer;
  tratar perda de contexto WebGL caindo para o fallback.
- **Movimento reduzido:** `prefers-reduced-motion` desativa transições de câmera e inicia
  animações pausadas.
- **Medição (pendente):** Lighthouse, FPS e tamanho de bundle não podem ser medidos neste
  ambiente; ficam como roteiro manual e workflow de CI. **a verificar**

## 6. Riscos

| Risco | Impacto | Mitigação |
| --- | --- | --- |
| Uso indevido de modelos, fotos ou dados de terceiros | Legal e de reputação | Geometria própria; licença e autoria obrigatórias no IVF; ilustrações próprias; revisão humana antes de incorporar ativos externos |
| Uso de marcas e nomes de modelos sugerir afiliação | Legal | Aviso de não afiliação e uso apenas nominativo dos nomes **a verificar com orientação jurídica** |
| Dados técnicos incorretos apresentados como fato | Credibilidade | Status `unverified` por padrão; fonte obrigatória para `verified`; sinalização visual |
| Pacote IVF malicioso ou malformado | Segurança | Formato declarativo, JSON Schema + checagens semânticas, limites de tamanho, hash, sem URLs externas |
| WebGL indisponível ou perda de contexto | Acessibilidade e alcance | Detecção e fallback completo (imagem, lista de componentes, mesmo painel educacional) |
| Peso do 3D em dispositivos modestos | Experiência | Carregamento sob demanda, frameloop demand, DPR adaptativo, modo reduzido |
| Animação confundida com simulação real | Educacional | Aviso explícito e permanente na interface |
| Escopo crescer além do MVP | Prazo | Lista explícita de fora do escopo; coleção futura só no roadmap |
| Ausência de testes em navegador real | Qualidade | Testes jsdom, lógica em funções puras, roteiro manual e CI preparados |
| Baixa adesão de contribuidores | Sustentabilidade | Spec IVF clara, CLI de validação, guia de contribuição, exemplo completo **a verificar após publicação** |

## 7. Escopo do MVP

### Dentro

- Especificação IVF 0.1 com JSON Schema, validador TypeScript, CLI e pacote `ae86-demo`.
- Landing cinematográfica sem WebGL e garagem virtual editorial.
- Explorador 3D: rotação, zoom com limites, presets de câmera, seleção, isolamento, ocultar
  carroceria, abrir capô e portas, vista explodida progressiva e reversível, restaurar.
- Modos Exterior, Engine e Exploded View (Transmission, Suspension e Brakes só se o pacote
  declarar componentes desses sistemas).
- Painel contextual de peça com referências e status de verificação.
- Animação educacional do ciclo de quatro tempos do motor 4A-GE com controles.
- Ficha técnica com unidade, fonte e status por valor; créditos e licenças.
- Fallback sem WebGL.
- API REST de catálogo (Fastify, OpenAPI, problem+json, CORS restrito, rate limit) e
  PostgreSQL com migrações versionadas e seed a partir de pacotes IVF validados.
- Interface em inglês e português do Brasil.
- Documentação open source (README, spec IVF, contribuição, roadmap, ADRs, créditos).

### Fora

- Marketplace, CRM, assinaturas ou monetização.
- Chatbots ou agentes de IA no produto.
- OBD-II, diagnóstico profissional e procedimentos de manutenção real.
- Simulação física avançada.
- Upload público de pacotes IVF.
- Autenticação, contas, Redis, mensageria, microsserviços, Kubernetes.
- Veículos da coleção futura (apenas no roadmap).
- Deploy público e criação de repositório remoto sem autorização.
- Analytics, cookies ou rastreamento.

## 8. Perguntas em aberto

- Quais fontes primárias (manuais de serviço, publicações do fabricante, literatura técnica)
  podem ser citadas para as especificações do AE86 e do motor 4A-GE, e sob quais condições
  de uso? **a verificar**
- Existe demanda de educadores por um formato aberto de veículos? **a verificar**
- Quais licenças de ativos aceitar por padrão (preferência inicial: CC0 e CC BY 4.0)?
  **a verificar**

## Registro de verificação

Nenhum item verificado até o momento. Formato esperado por entrada:

| Item | Fonte | Data de acesso | Verificado por |
| --- | --- | --- | --- |
| — | — | — | — |
