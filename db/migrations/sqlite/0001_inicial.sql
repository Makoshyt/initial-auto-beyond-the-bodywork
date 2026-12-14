-- Migração 0001 gerada pela Database Factory do DevBrain AI (sqlite). Não edite: crie 0002+.
CREATE TABLE contas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    email TEXT NOT NULL CHECK (email LIKE '%_@_%'),
    senha_hash TEXT NOT NULL,
    ativo INTEGER,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
    UNIQUE (email)
);
CREATE TABLE veiculos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    fabricante TEXT NOT NULL,
    modelo TEXT NOT NULL,
    geracao TEXT,
    versao TEXT,
    motor TEXT NOT NULL,
    potencia NUMERIC NOT NULL,
    torque NUMERIC NOT NULL,
    peso NUMERIC NOT NULL,
    tracao TEXT NOT NULL,
    descricao TEXT,
    hash_3d TEXT NOT NULL,
    licenca TEXT NOT NULL,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE TABLE componentes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    descricao TEXT,
    funcao TEXT,
    relacoes_mecanicas TEXT,
    sintomas_falha TEXT,
    status_verificacao TEXT,
    referencias TEXT,
    veiculo_id INTEGER NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX ix_componentes_veiculo_id ON componentes (veiculo_id);
CREATE TABLE sistemas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    descricao TEXT,
    componentes TEXT,
    veiculo_id INTEGER NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX ix_sistemas_veiculo_id ON sistemas (veiculo_id);
CREATE TABLE pacotes_ivf (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nome TEXT NOT NULL,
    manifesto TEXT NOT NULL,
    hash_manifesto TEXT NOT NULL,
    licenca TEXT NOT NULL,
    veiculo_id INTEGER NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX ix_pacotes_ivf_veiculo_id ON pacotes_ivf (veiculo_id);
