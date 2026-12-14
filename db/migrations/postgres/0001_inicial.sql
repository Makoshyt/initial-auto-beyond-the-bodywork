-- Migração 0001 gerada pela Database Factory do DevBrain AI (postgres). Não edite: crie 0002+.
CREATE TABLE contas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome TEXT NOT NULL,
    email VARCHAR(254) NOT NULL CHECK (email LIKE '%_@_%'),
    senha_hash TEXT NOT NULL,
    ativo BOOLEAN,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (email)
);
CREATE TABLE veiculos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    fabricante TEXT NOT NULL,
    modelo TEXT NOT NULL,
    geracao TEXT,
    versao TEXT,
    motor TEXT NOT NULL,
    potencia NUMERIC(14,2) NOT NULL,
    torque NUMERIC(14,2) NOT NULL,
    peso NUMERIC(14,2) NOT NULL,
    tracao TEXT NOT NULL,
    descricao TEXT,
    hash_3d TEXT NOT NULL,
    licenca TEXT NOT NULL,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE componentes (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome TEXT NOT NULL,
    descricao TEXT,
    funcao TEXT,
    relacoes_mecanicas TEXT,
    sintomas_falha TEXT,
    status_verificacao TEXT,
    referencias TEXT,
    veiculo_id BIGINT NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_componentes_veiculo_id ON componentes (veiculo_id);
CREATE TABLE sistemas (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome TEXT NOT NULL,
    descricao TEXT,
    componentes TEXT,
    veiculo_id BIGINT NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_sistemas_veiculo_id ON sistemas (veiculo_id);
CREATE TABLE pacotes_ivf (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome TEXT NOT NULL,
    manifesto TEXT NOT NULL,
    hash_manifesto TEXT NOT NULL,
    licenca TEXT NOT NULL,
    veiculo_id BIGINT NOT NULL REFERENCES veiculos(id) ON DELETE RESTRICT,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ix_pacotes_ivf_veiculo_id ON pacotes_ivf (veiculo_id);
