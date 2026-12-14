# Banco de dados — proj_005_initial_auto___beyond

Gerado pela **Database Factory** do DevBrain AI. Fonte: `db/modelo.json`.

- Multi-tenant: **sim** (tenant: `contas`; coluna `contas_id`)
- Dialetos: SQLite (`db/migrations/sqlite`) e PostgreSQL (`db/migrations/postgres`), mesma numeração.
- Migrações versionadas: arquivos `NNNN_nome.sql`, aplicados em ordem e registrados em `schema_migrations` (com sha256; uma migração aplicada nunca é reescrita).
- Seeds fictícios: `db/seeds/<dialeto>/` (domínio `.invalid`, sem senhas reais).
- Credenciais: só em `.env` (ignorado pelo Git, modo 600). Nunca as copie para o código.

## Isolamento entre contas

- PostgreSQL: Row Level Security **forçada** em todas as tabelas com `contas_id`; a aplicação conecta com um papel sem privilégios de dono e define `SET app.contas_id = <id da conta>` em cada transação. Sem o valor, nenhuma linha aparece.
- SQLite: o isolamento é da camada de acesso da aplicação (todas as consultas filtram por `contas_id`), coberto por testes.

## Tabelas

### `contas` — Representa contas de usuários ou empresas que utilizam a plataforma
| Coluna | Tipo | Regras |
|---|---|---|
| id | inteiro | chave primária |
| nome | texto | obrigatório |
| email | email | obrigatório · único |
| senha_hash | senha_hash | obrigatório |
| ativo | booleano | — |
| criado_em | data_hora | padrão: agora |

### `veiculos` — Representa os veículos disponíveis na plataforma
| Coluna | Tipo | Regras |
|---|---|---|
| id | inteiro | chave primária |
| fabricante | texto | obrigatório |
| modelo | texto | obrigatório |
| geracao | texto | — |
| versao | texto | — |
| motor | texto | obrigatório |
| potencia | decimal | obrigatório |
| torque | decimal | obrigatório |
| peso | decimal | obrigatório |
| tracao | texto | obrigatório |
| descricao | texto | — |
| hash_3d | texto | obrigatório |
| licenca | texto | obrigatório |
| criado_em | data_hora | padrão: agora |

### `componentes` — Representa os componentes dos veículos
| Coluna | Tipo | Regras |
|---|---|---|
| id | inteiro | chave primária |
| nome | texto | obrigatório |
| descricao | texto | — |
| funcao | texto | — |
| relacoes_mecanicas | texto | — |
| sintomas_falha | texto | — |
| status_verificacao | texto | — |
| referencias | texto | — |
| veiculo_id | inteiro | obrigatório · FK `veiculos(id)` · índice |
| criado_em | data_hora | padrão: agora |

### `sistemas` — Representa os sistemas dos veículos
| Coluna | Tipo | Regras |
|---|---|---|
| id | inteiro | chave primária |
| nome | texto | obrigatório |
| descricao | texto | — |
| componentes | texto | — |
| veiculo_id | inteiro | obrigatório · FK `veiculos(id)` · índice |
| criado_em | data_hora | padrão: agora |

### `pacotes_ivf` — Representa os pacotes do INITIAL Vehicle Format
| Coluna | Tipo | Regras |
|---|---|---|
| id | inteiro | chave primária |
| nome | texto | obrigatório |
| manifesto | texto | obrigatório |
| hash_manifesto | texto | obrigatório |
| licenca | texto | obrigatório |
| veiculo_id | inteiro | obrigatório · FK `veiculos(id)` · índice |
| criado_em | data_hora | padrão: agora |
