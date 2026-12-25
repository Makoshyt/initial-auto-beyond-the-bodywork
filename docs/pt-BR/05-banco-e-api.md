# Banco de dados e API

> Modelo de dados do catálogo, motivo de cada índice, decisão de não guardar binários e exemplos
> de requisição e resposta. O contrato completo da API é o
> [`openapi.json`](../api/openapi.json), gerado das rotas; o modelo é definido pelas migrações em
> `apps/api/migrations`. O teste `apps/api/src/docs.test.ts` compara este documento com os dois:
> tabelas, colunas, chaves estrangeiras, índices, endpoints e respostas de exemplo.

## Visão geral

- Um **pacote IVF** corresponde a uma linha de `vehicle_version`. O `id` do manifest é o `slug`
  dessa linha e o `{slug}` das rotas de veículo.
- `manufacturer`, `vehicle` (o modelo), `generation` e `engine` são **compartilhados** entre pacotes.
- As demais tabelas são **conteúdo do pacote**: têm `vehicle_version_id` e são substituídas por
  inteiro quando o pacote é importado de novo (`npm run db:seed`).
- A API só lê. Quem escreve no banco são os comandos `db:migrate` e `db:seed`.

## Diagrama ER

`PK` é chave primária, `FK` é chave estrangeira e `UK` é coluna única sozinha. As chaves únicas
compostas estão em [Índices criados por chaves](#índices-criados-por-chaves). As colunas opcionais
estão marcadas; as outras são `NOT NULL`.

```mermaid
erDiagram
    manufacturer ||--o{ vehicle : "fabrica"
    vehicle ||--o{ generation : "tem"
    generation ||--o{ vehicle_version : "tem"
    manufacturer |o--o{ engine : "fabrica"
    engine |o--o{ vehicle_version : "equipa"

    vehicle_version ||--o{ license : "declara"
    vehicle_version ||--o{ reference : "cita"
    vehicle_version ||--o{ asset : "usa"
    vehicle_version ||--o{ spec : "especifica"
    vehicle_version ||--o{ mechanical_system : "agrupa"
    vehicle_version ||--o{ component : "contém"
    vehicle_version ||--o{ component_reference : "escopo"
    vehicle_version ||--o{ component_relation : "escopo"
    vehicle_version ||--o{ failure_symptom : "escopo"

    license ||--o{ asset : "licencia"
    reference |o--o{ spec : "fundamenta"
    mechanical_system ||--o{ component : "reúne"
    component ||--o{ component_reference : "cita"
    reference ||--o{ component_reference : "é citada em"
    component ||--o{ component_relation : "origem e destino"
    reference |o--o{ component_relation : "fundamenta"
    component ||--o{ failure_symptom : "apresenta"
    reference |o--o{ failure_symptom : "fundamenta"

    manufacturer {
        bigint id PK
        slug_text slug UK
        text name
    }
    vehicle {
        bigint id PK
        bigint manufacturer_id FK
        slug_text slug
        text name "modelo"
    }
    generation {
        bigint id PK
        bigint vehicle_id FK
        slug_text slug
        text name
    }
    engine {
        bigint id PK
        bigint manufacturer_id FK "opcional"
        slug_text slug UK
        text code
    }
    vehicle_version {
        bigint id PK
        bigint generation_id FK
        bigint engine_id FK "opcional"
        slug_text slug UK "id do manifest"
        text name
        localized_text title "opcional"
        localized_text history "opcional"
        integer year_start
        integer year_end "opcional"
        text ivf_version "opcional"
        jsonb cameras "opcional"
        jsonb animations "opcional"
    }
    license {
        bigint id PK
        bigint vehicle_version_id FK
        integer position
        slug_text slug
        text spdx
        text holder
        text attribution "opcional"
        text url "opcional, https"
    }
    reference {
        bigint id PK
        bigint vehicle_version_id FK
        integer position
        slug_text slug
        text kind
        text title
        text author "opcional"
        text publisher "opcional"
        integer year "opcional"
        text url "opcional, https"
        date accessed "opcional"
        text locator "opcional"
    }
    asset {
        bigint id PK
        bigint vehicle_version_id FK
        bigint license_id FK
        integer position
        slug_text slug
        text path "caminho do GLB ou procedural"
        text sha256 "obrigatório para GLB"
        integer bytes "obrigatório para GLB"
        boolean demonstration
        localized_text description "opcional"
    }
    spec {
        bigint id PK
        bigint vehicle_version_id FK
        bigint reference_id FK "opcional"
        integer position
        text key
        localized_text label "opcional"
        text value_text "um dos dois valores"
        numeric value_number "um dos dois valores"
        text unit
        verification_status status
    }
    mechanical_system {
        bigint id PK
        bigint vehicle_version_id FK
        integer position
        slug_text slug
        text kind
        localized_text name
        localized_text description "opcional"
    }
    component {
        bigint id PK
        bigint vehicle_version_id FK
        bigint mechanical_system_id FK
        integer position
        slug_text slug
        localized_text name
        localized_text function
        localized_text description
        text node_name "nó do modelo 3D"
        verification_status status
        jsonb explode_offset "opcional"
        jsonb interactions "opcional"
    }
    component_reference {
        bigint component_id PK, FK
        bigint reference_id PK, FK
        bigint vehicle_version_id FK
        integer position
    }
    component_relation {
        bigint id PK
        bigint vehicle_version_id FK
        bigint component_id FK
        bigint target_component_id FK
        bigint reference_id FK "opcional"
        integer position
        text type
        localized_text description "opcional"
        verification_status status
    }
    failure_symptom {
        bigint id PK
        bigint vehicle_version_id FK
        bigint component_id FK
        bigint reference_id FK "opcional"
        integer position
        localized_text description
        verification_status status
    }
```

O banco tem ainda `schema_migrations`, o histórico do runner de migrações, sem relação com o catálogo.

### Regras garantidas pelo banco

- **Sem referências entre pacotes.** As chaves estrangeiras do conteúdo são compostas,
  `(x_id, vehicle_version_id)`: uma peça não consegue citar a fonte de outro veículo.
- **Verificado exige fonte.** Em `spec`, `component_relation` e `failure_symptom`, um `CHECK` recusa
  `status = 'verified'` sem `reference_id`. Em `component`, a regra envolve duas tabelas e é
  garantida pelo validador IVF antes da importação.
- **Um valor por especificação.** `spec` tem exatamente um entre `value_text` e `value_number`.
- **Exclusão.** Apagar uma `vehicle_version` leva junto o conteúdo do pacote (`CASCADE`). Uma linha
  em uso, como uma licença citada por um asset, não pode ser apagada sozinha (`NO ACTION`).
- **Domínios.** `slug_text` valida o formato e usa collation `C`; `localized_text` é um objeto JSON
  com `en` obrigatório; `verification_status` é `verified` ou `unverified`.

### Por que há colunas `jsonb`

Textos localizados, câmeras, animações, interações e offsets são sempre lidos junto com a linha
dona e nunca filtrados nem usados em junções. Normalizá-los criaria tabelas e junções sem uso. O
que é consultado ou precisa de integridade (sistemas, peças, relações, fontes) está em tabelas.

## Índices

Os índices abaixo são justificados pelas consultas e pelas chaves estrangeiras do código, não por
medições: não há `EXPLAIN` nem tempos registrados. Com só o pacote de exemplo, é esperado que o
PostgreSQL prefira ler as tabelas inteiras.

### Índices criados por chaves

Toda chave primária e toda restrição `UNIQUE` já cria um índice, que também atende buscas pelas
primeiras colunas. Por isso as chaves estrangeiras que abrem um desses índices não ganham outro.

| Tabela (colunas) | Para que serve |
| --- | --- |
| `id` de cada tabela (chave primária) | Destino das junções e das chaves estrangeiras simples |
| `component_reference (component_id, reference_id)` (chave primária) | Impede citar a mesma fonte duas vezes; lista as fontes de uma peça |
| `manufacturer (slug)` | `/manufacturers/{slug}`, filtro `?manufacturer=`, cursor da listagem e upsert da importação |
| `vehicle (manufacturer_id, slug)` | Modelo único por fabricante (upsert); junção de fabricante para modelos |
| `generation (vehicle_id, slug)` | Geração única por modelo (upsert); junção de modelo para gerações |
| `engine (slug)` | Upsert do motor na importação |
| `vehicle_version (slug)` | Todas as rotas `/vehicles/{slug}`, cursor da listagem e upsert da importação |
| `license (vehicle_version_id, slug)` | Id único no pacote; resolve a licença dos assets na importação; lista as licenças do pacote |
| `license (id, vehicle_version_id)` | Exigido como alvo da chave estrangeira composta de `asset` |
| `reference (vehicle_version_id, slug)` | Id único no pacote; `/vehicles/{slug}/references` em ordem; resolve `sourceRef` na importação |
| `reference (id, vehicle_version_id)` | Exigido como alvo das chaves estrangeiras compostas das tabelas que citam fontes |
| `asset (vehicle_version_id, slug)` | Id único no pacote; indicador `demonstration` e lista de assets do manifest |
| `spec (vehicle_version_id, key)` | Chave única no pacote; ficha técnica e especificações resumidas da garagem |
| `mechanical_system (vehicle_version_id, slug)` | Id único no pacote; sistemas do veículo; resolve o sistema de cada peça na importação |
| `mechanical_system (id, vehicle_version_id)` | Exigido como alvo da chave estrangeira composta de `component` |
| `component (vehicle_version_id, slug)` | Id único no pacote; página de peças em ordem de cursor; busca de uma peça do veículo |
| `component (vehicle_version_id, node_name)` | Integridade: cada nó 3D pertence a uma só peça do pacote |
| `component (id, vehicle_version_id)` | Exigido como alvo das chaves estrangeiras compostas de relações, sintomas e citações |
| `component_relation (component_id, position)` | Relações de uma peça, já em ordem; cascata ao apagar a peça de origem |
| `failure_symptom (component_id, position)` | Sintomas de uma peça, já em ordem; cascata ao apagar a peça |

A collation `C` de `slug_text` deixa o índice na mesma ordem de bytes do cursor da API. Com ela, a
paginação `slug > cursor ORDER BY slug LIMIT n` pode percorrer o índice sem ordenar o resultado.

### Índices explícitos

O PostgreSQL não indexa chaves estrangeiras sozinho. Sem índice, apagar a linha referenciada obriga
a ler toda a tabela que aponta para ela.

| Índice | Tabela (coluna) | Justificativa |
| --- | --- | --- |
| `vehicle_version_generation_id_idx` | `vehicle_version (generation_id)` | Junção de fabricante até as versões: contagem de veículos e filtro `?manufacturer=` |
| `component_mechanical_system_id_idx` | `component (mechanical_system_id)` | Contagem de peças por sistema e filtro `?system=`; checagem ao apagar sistemas na reimportação |
| `component_slug_idx` | `component (slug)` | `/components/{id}` procura a peça sem saber o veículo; a chave única começa por `vehicle_version_id` e não atende |
| `component_relation_target_component_id_idx` | `component_relation (target_component_id)` | Cascata ao apagar a peça de destino, em toda reimportação |
| `spec_reference_id_idx` | `spec (reference_id)` | Checagem ao apagar fontes, em toda reimportação |
| `component_reference_reference_id_idx` | `component_reference (reference_id)` | Checagem ao apagar fontes; a chave primária começa por `component_id` e não atende |
| `component_relation_reference_id_idx` | `component_relation (reference_id)` | Checagem ao apagar fontes, em toda reimportação |
| `failure_symptom_reference_id_idx` | `failure_symptom (reference_id)` | Checagem ao apagar fontes, em toda reimportação |
| `asset_license_id_idx` | `asset (license_id)` | Checagem ao apagar licenças, em toda reimportação |
| `component_reference_vehicle_version_id_idx` | `component_reference (vehicle_version_id)` | Cascata ao apagar um pacote inteiro |
| `component_relation_vehicle_version_id_idx` | `component_relation (vehicle_version_id)` | Cascata ao apagar um pacote inteiro |
| `failure_symptom_vehicle_version_id_idx` | `failure_symptom (vehicle_version_id)` | Cascata ao apagar um pacote inteiro |
| `vehicle_version_engine_id_idx` | `vehicle_version (engine_id)` | Checagem ao apagar um motor sem uso |
| `engine_manufacturer_id_idx` | `engine (manufacturer_id)` | Checagem ao apagar um fabricante; o importador ainda deixa a coluna nula |

Os cinco últimos só servem à manutenção manual, porque nenhum comando do projeto apaga pacotes,
motores ou fabricantes. Foram mantidos porque o catálogo recebe poucas escritas, então o custo de
atualizá-los é baixo.

### O que não tem índice de propósito

- `position`: só ordena linhas de um pacote ou de uma peça, que são poucas (até 500 peças por pacote).
- `status`, `kind` e `demonstration`: têm poucos valores distintos e nenhum endpoint filtra por eles.
- Colunas `jsonb`: nenhuma consulta procura dentro delas, então um índice GIN não teria uso.

## Binários fora do banco

**Decisão:** o banco nunca guarda arquivos 3D nem imagens. A tabela `asset` guarda só o caminho
relativo ao pacote, o SHA-256, o tamanho, a licença e a descrição.

**Motivos:**

- Os arquivos já são versionados e revisados junto com o pacote IVF; uma cópia no banco poderia divergir.
- Um GLB pode ter até 25 MB (26214400 bytes). Em `bytea`, ele aumentaria backups e réplicas e
  passaria pela memória da API a cada leitura.
- Arquivos estáticos podem ser servidos com cache e requisições parciais por um servidor web ou CDN,
  sem ocupar conexões do PostgreSQL.

**Como a integridade é mantida:**

- O `db:seed` confere o tamanho e o SHA-256 de cada GLB antes de gravar qualquer linha.
- Um `CHECK` exige `sha256` e `bytes` para todo arquivo real e recusa caminhos absolutos ou com `..`.
- A chave estrangeira obrigatória `license_id` impede registrar um asset sem licença.
- Geometria procedural usa `procedural:<id>` e não tem arquivo, hash nem tamanho.

**Consequências:** o backup do banco não inclui os modelos, que devem ser preservados com o
repositório. O banco não percebe se um arquivo mudar ou sumir depois da importação; rodar
`npm run db:seed` de novo confere os hashes. A API devolve os metadados dos assets em `/ivf`, mas não
tem endpoint de download. Hoje isso não faz falta: o único pacote, `ae86-demo`, é procedural.

## Contratos da API

### Endpoints

| Endpoint | Resposta | Erros próprios |
| --- | --- | --- |
| `GET /health` | Estado da API e do banco | 503 |
| `GET /api/v1/manufacturers` | Página de fabricantes | 400 |
| `GET /api/v1/manufacturers/{slug}` | Um fabricante | 400, 404 |
| `GET /api/v1/vehicles` | Página de veículos (`?manufacturer=` filtra) | 400 |
| `GET /api/v1/vehicles/{slug}` | Veículo com ficha técnica, sistemas e referências | 400, 404 |
| `GET /api/v1/vehicles/{slug}/ivf` | Manifest IVF remontado do banco | 400, 404 |
| `GET /api/v1/vehicles/{slug}/components` | Página de peças (`?system=` filtra) | 400, 404 |
| `GET /api/v1/vehicles/{slug}/components/{componentId}` | Peça com relações, sintomas e fontes | 400, 404 |
| `GET /api/v1/vehicles/{slug}/references` | Todas as referências do pacote | 400, 404 |
| `GET /api/v1/components/{id}` | A mesma peça mais o campo `vehicle` (`?vehicle=` escolhe o veículo) | 400, 404, 409 |

Qualquer endpoint pode responder também 429 e 500.

### Convenções

- **Paginação:** `limit` vai de 1 a 50 (padrão 20). `nextCursor` é o valor a enviar em `cursor` para
  obter a página seguinte, ou `null` na última. A ordem é sempre por slug ou id.
- **Textos localizados:** objetos por idioma, com `en` sempre presente. O cliente escolhe o idioma.
- **Status:** cada especificação, peça, relação e sintoma informa `verified` ou `unverified`.
  `sourceRef` aponta para o `id` de uma referência do veículo, ou é `null`.
- **Ausências:** campos opcionais sem valor vêm como `null`. As exceções são `keySpecs`, que só traz
  as colunas declaradas pelo pacote, e o manifest de `/ivf`, que omite o que não existe.
- **CORS:** só as origens de `CORS_ORIGINS` recebem os cabeçalhos, e só para leitura.

### Exemplos de sucesso

Os exemplos são respostas reais da API para o pacote de demonstração. Todos os dados técnicos dele
estão com status `unverified`: aguardam revisão humana. Nos exemplos marcados como **trecho**, as listas
mostram só os primeiros itens; nada mais foi alterado. Com a API local, use por exemplo:

```bash
curl "http://127.0.0.1:3000/api/v1/vehicles?limit=1"
```

#### Estado da API

```http
GET /health
```

Resposta `200 OK`:

```json
{ "status": "ok" }
```

#### Listar fabricantes

```http
GET /api/v1/manufacturers
```

Resposta `200 OK`:

```json
{
  "items": [{ "slug": "toyota", "name": "Toyota", "vehicleCount": 1 }],
  "nextCursor": null
}
```

#### Obter um fabricante

```http
GET /api/v1/manufacturers/toyota
```

Resposta `200 OK`:

```json
{ "slug": "toyota", "name": "Toyota", "vehicleCount": 1 }
```

#### Listar veículos

```http
GET /api/v1/vehicles?manufacturer=toyota&limit=1
```

Resposta `200 OK`. O pacote não declara potência, torque nem peso, então `keySpecs` não os traz:

```json
{
  "items": [
    {
      "slug": "ae86-demo",
      "name": {
        "en": "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)",
        "pt-BR": "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)"
      },
      "manufacturer": { "slug": "toyota", "name": "Toyota" },
      "model": "Sprinter Trueno",
      "generation": "AE86",
      "version": "4A-GE (demonstration)",
      "years": { "start": 1983, "end": 1987 },
      "demonstration": true,
      "keySpecs": {
        "engine": {
          "key": "engine.code",
          "label": { "en": "Engine code", "pt-BR": "Código do motor" },
          "value": "4A-GE",
          "unit": "",
          "sourceRef": "toyota-4age-repair-manual",
          "status": "unverified"
        },
        "drivetrain": {
          "key": "drivetrain.layout",
          "label": { "en": "Drive layout", "pt-BR": "Tração" },
          "value": "Front engine, rear-wheel drive",
          "unit": "",
          "sourceRef": "toyota-ae86-new-car-features",
          "status": "unverified"
        }
      }
    }
  ],
  "nextCursor": null
}
```

#### Obter um veículo

```http
GET /api/v1/vehicles/ae86-demo
```

Resposta `200 OK` (**trecho**):

```json trecho
{
  "slug": "ae86-demo",
  "name": {
    "en": "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)",
    "pt-BR": "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)"
  },
  "manufacturer": { "slug": "toyota", "name": "Toyota" },
  "model": "Sprinter Trueno",
  "generation": "AE86",
  "version": "4A-GE (demonstration)",
  "years": { "start": 1983, "end": 1987 },
  "demonstration": true,
  "keySpecs": {
    "engine": {
      "key": "engine.code",
      "label": { "en": "Engine code", "pt-BR": "Código do motor" },
      "value": "4A-GE",
      "unit": "",
      "sourceRef": "toyota-4age-repair-manual",
      "status": "unverified"
    },
    "drivetrain": {
      "key": "drivetrain.layout",
      "label": { "en": "Drive layout", "pt-BR": "Tração" },
      "value": "Front engine, rear-wheel drive",
      "unit": "",
      "sourceRef": "toyota-ae86-new-car-features",
      "status": "unverified"
    }
  },
  "history": {
    "en": "Compact rear-wheel-drive coupé of the 1980s, remembered for its twin-cam 4A-GE engine. This package is an educational demonstration: the geometry is procedural and not an exact replica, and every historical or technical statement is pending human review against the cited references.",
    "pt-BR": "Cupê compacto de tração traseira dos anos 1980, lembrado pelo motor de duplo comando 4A-GE. Este pacote é uma demonstração educacional: a geometria é procedural e não é réplica exata, e toda afirmação histórica ou técnica aguarda revisão humana com base nas referências citadas."
  },
  "specs": [
    {
      "key": "engine.code",
      "label": { "en": "Engine code", "pt-BR": "Código do motor" },
      "value": "4A-GE",
      "unit": "",
      "sourceRef": "toyota-4age-repair-manual",
      "status": "unverified"
    }
  ],
  "systems": [
    {
      "id": "body",
      "kind": "body",
      "name": { "en": "Body", "pt-BR": "Carroceria" },
      "description": {
        "en": "Body shell and moving panels (demonstration geometry).",
        "pt-BR": "Estrutura da carroceria e painéis móveis (geometria demonstrativa)."
      },
      "componentCount": 4
    }
  ],
  "references": [
    {
      "id": "heywood-ice-fundamentals",
      "kind": "book",
      "title": "Internal Combustion Engine Fundamentals",
      "author": "John B. Heywood",
      "publisher": "McGraw-Hill",
      "year": 1988,
      "url": null,
      "accessed": null,
      "locator": "to be confirmed (chapters on engine design and operating parameters)"
    }
  ]
}
```

#### Listar peças de um sistema

```http
GET /api/v1/vehicles/ae86-demo/components?system=body&limit=2
```

Resposta `200 OK`. Para a página seguinte, repita a requisição com `&cursor=door-left`:

```json
{
  "items": [
    {
      "id": "body-shell",
      "system": "body",
      "name": { "en": "Body shell", "pt-BR": "Carroceria" },
      "status": "unverified"
    },
    {
      "id": "door-left",
      "system": "body",
      "name": { "en": "Left door", "pt-BR": "Porta esquerda" },
      "status": "unverified"
    }
  ],
  "nextCursor": "door-left"
}
```

#### Obter uma peça

```http
GET /api/v1/vehicles/ae86-demo/components/valve-cover
```

Resposta `200 OK`:

```json
{
  "id": "valve-cover",
  "system": "engine",
  "name": { "en": "Valve cover", "pt-BR": "Tampa de válvulas" },
  "status": "unverified",
  "function": {
    "en": "Seals the top of the cylinder head and keeps oil inside.",
    "pt-BR": "Veda o topo do cabeçote e mantém o óleo dentro."
  },
  "description": {
    "en": "Cover over the camshafts and valve train.",
    "pt-BR": "Tampa sobre os comandos e o trem de válvulas."
  },
  "nodeName": "Engine_ValveCover",
  "sourceRefs": ["toyota-4age-repair-manual"],
  "relations": [
    {
      "type": "mounted-on",
      "target": "cylinder-head",
      "description": null,
      "sourceRef": "toyota-4age-repair-manual",
      "status": "unverified"
    }
  ],
  "failureSymptoms": [
    {
      "description": {
        "en": "Oil seepage around the cover gasket.",
        "pt-BR": "Vazamento de óleo ao redor da junta da tampa."
      },
      "sourceRef": "toyota-4age-repair-manual",
      "status": "unverified"
    }
  ]
}
```

`GET /api/v1/components/valve-cover` devolve o mesmo objeto com o campo `"vehicle": "ae86-demo"`.

#### Listar referências

```http
GET /api/v1/vehicles/ae86-demo/references
```

Resposta `200 OK` (**trecho**). Esta lista não é paginada:

```json trecho
{
  "items": [
    {
      "id": "heywood-ice-fundamentals",
      "kind": "book",
      "title": "Internal Combustion Engine Fundamentals",
      "author": "John B. Heywood",
      "publisher": "McGraw-Hill",
      "year": 1988,
      "url": null,
      "accessed": null,
      "locator": "to be confirmed (chapters on engine design and operating parameters)"
    }
  ]
}
```

#### Obter o manifest IVF

```http
GET /api/v1/vehicles/ae86-demo/ivf
```

Resposta `200 OK` (**trecho**). O asset procedural tem só metadados, sem `sha256` nem `bytes`:

```json trecho
{
  "ivfVersion": "0.1",
  "id": "ae86-demo",
  "name": {
    "en": "Toyota AE86 Sprinter Trueno 4A-GE (demonstration)",
    "pt-BR": "Toyota AE86 Sprinter Trueno 4A-GE (demonstração)"
  },
  "history": {
    "en": "Compact rear-wheel-drive coupé of the 1980s, remembered for its twin-cam 4A-GE engine. This package is an educational demonstration: the geometry is procedural and not an exact replica, and every historical or technical statement is pending human review against the cited references.",
    "pt-BR": "Cupê compacto de tração traseira dos anos 1980, lembrado pelo motor de duplo comando 4A-GE. Este pacote é uma demonstração educacional: a geometria é procedural e não é réplica exata, e toda afirmação histórica ou técnica aguarda revisão humana com base nas referências citadas."
  },
  "vehicle": {
    "manufacturer": "Toyota",
    "model": "Sprinter Trueno",
    "generation": "AE86",
    "version": "4A-GE (demonstration)",
    "years": { "start": 1983, "end": 1987 }
  },
  "specs": [
    {
      "key": "engine.code",
      "label": { "en": "Engine code", "pt-BR": "Código do motor" },
      "value": "4A-GE",
      "unit": "",
      "sourceRef": "toyota-4age-repair-manual",
      "status": "unverified"
    }
  ],
  "systems": [
    {
      "id": "body",
      "kind": "body",
      "name": { "en": "Body", "pt-BR": "Carroceria" },
      "description": {
        "en": "Body shell and moving panels (demonstration geometry).",
        "pt-BR": "Estrutura da carroceria e painéis móveis (geometria demonstrativa)."
      }
    }
  ],
  "components": [
    {
      "id": "body-shell",
      "system": "body",
      "name": { "en": "Body shell", "pt-BR": "Carroceria" },
      "function": {
        "en": "Carries the mechanical systems and protects the occupants.",
        "pt-BR": "Sustenta os sistemas mecânicos e protege os ocupantes."
      },
      "description": {
        "en": "Simplified procedural body of a hatchback coupé. Demonstration geometry, not an exact replica.",
        "pt-BR": "Carroceria procedural simplificada de um cupê hatchback. Geometria demonstrativa, não é réplica exata."
      },
      "status": "unverified",
      "sourceRefs": ["toyota-ae86-new-car-features"],
      "nodeName": "Body_Shell",
      "explodeOffset": [0, 0, 0],
      "interactions": [{ "type": "select" }, { "type": "hide" }]
    }
  ],
  "cameras": [
    {
      "id": "exterior-three-quarter",
      "label": { "en": "Three-quarter front", "pt-BR": "Três quartos dianteira" },
      "mode": "exterior",
      "position": [4.5, 1.8, 5],
      "target": [0, 0.6, 0],
      "fov": 40,
      "minDistance": 3,
      "maxDistance": 12
    }
  ],
  "animations": [
    {
      "id": "four-stroke-cycle",
      "type": "four-stroke-cycle",
      "label": {
        "en": "Four-stroke cycle (educational animation, not a physical simulation)",
        "pt-BR": "Ciclo de quatro tempos (animação educacional, não é simulação física)"
      },
      "targets": ["piston-1", "piston-2", "piston-3", "piston-4"],
      "params": {
        "cylinders": 4,
        "firingOrder": [1, 3, 4, 2],
        "crankRadius": 0.04,
        "rodLength": 0.13,
        "cycleSeconds": 2,
        "axis": "z"
      }
    }
  ],
  "assets": [
    {
      "id": "ae86-demo-geometry",
      "path": "procedural:ae86-demo",
      "license": "initial-auto-mit",
      "demonstration": true,
      "description": {
        "en": "Demonstration geometry — not an exact replica",
        "pt-BR": "Geometria demonstrativa — não é réplica exata"
      }
    }
  ],
  "licenses": [
    {
      "id": "initial-auto-mit",
      "spdx": "MIT",
      "holder": "INITIAL AUTO contributors",
      "attribution": "Procedural demonstration geometry and texts written for the INITIAL AUTO project. Toyota, AE86, Sprinter Trueno and 4A-GE are trademarks of their owners; this project is not affiliated with or endorsed by them."
    }
  ],
  "references": [
    {
      "id": "toyota-4age-repair-manual",
      "kind": "manual",
      "title": "4A-GE engine repair manual (edition and publication number to be confirmed by human review)",
      "publisher": "Toyota Motor Corporation",
      "locator": "to be confirmed"
    }
  ]
}
```

### Exemplos de erro

Todo erro usa `application/problem+json` (RFC 9457). `instance` é o caminho pedido, sem a query
string. Um erro 500 tem sempre o mesmo detalhe genérico; a causa fica só no log do servidor.

#### Parâmetro inválido

```http
GET /api/v1/vehicles?limit=0
```

Resposta `400 Bad Request`. Parâmetros desconhecidos e slugs fora do formato também dão 400:

```json
{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "The request has invalid parameters.",
  "instance": "/api/v1/vehicles",
  "errors": [{ "in": "querystring", "path": "/limit", "message": "must be >= 1" }]
}
```

#### Recurso inexistente

```http
GET /api/v1/vehicles/unknown-car
```

Resposta `404 Not Found`:

```json
{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Vehicle \"unknown-car\" was not found.",
  "instance": "/api/v1/vehicles/unknown-car"
}
```

#### Id de peça presente em vários veículos

```http
GET /api/v1/components/hood
```

Resposta `409 Conflict`, só quando mais de um veículo do catálogo tem uma peça com esse id. Com o
pacote de exemplo sozinho, a resposta é 200:

```json
{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Component \"hood\" exists in more than one vehicle. Choose one with the \"vehicle\" query parameter.",
  "instance": "/api/v1/components/hood"
}
```

#### Limite de requisições

```http
GET /api/v1/manufacturers
```

Resposta `429 Too Many Requests`, depois de 100 requisições por minuto do mesmo IP (`RATE_LIMIT_MAX`).
O cabeçalho `Retry-After` traz a espera em segundos, e o texto de `detail` varia com ela:

```json
{
  "type": "about:blank",
  "title": "Too Many Requests",
  "status": 429,
  "detail": "Rate limit exceeded, retry in 1 minute",
  "instance": "/api/v1/manufacturers"
}
```

#### Banco indisponível

```http
GET /health
```

Resposta `503 Service Unavailable`, quando o banco falha ou não responde em 2 segundos:

```json
{
  "type": "about:blank",
  "title": "Service Unavailable",
  "status": 503,
  "detail": "The catalog database is unavailable.",
  "instance": "/health"
}
```

## Como manter este documento

- **Mudou o banco?** Crie uma nova migração e atualize o diagrama e as tabelas de índices.
- **Mudou uma rota ou um DTO?** Rode `npm run api:openapi` e atualize a tabela de endpoints e os exemplos.
- `npm test` aponta o que ficou desatualizado. As justificativas e os motivos dependem de revisão humana.

Decisões relacionadas em [`docs/DECISOES.md`](../DECISOES.md): D49 a D56.
