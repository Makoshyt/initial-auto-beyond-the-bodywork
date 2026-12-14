-- Seeds fictícios gerados pela Database Factory. Nenhum dado real.
SELECT set_config('app.contas_id', '1', false);
INSERT INTO contas (nome, email, senha_hash, ativo) VALUES ('Texto fictício 1', 'pessoa1@exemplo.invalid', '!desativado', TRUE);
INSERT INTO contas (nome, email, senha_hash, ativo) VALUES ('Texto fictício 2', 'pessoa2@exemplo.invalid', '!desativado', FALSE);
INSERT INTO veiculos (fabricante, modelo, geracao, versao, motor, potencia, torque, peso, tracao, descricao, hash_3d, licenca) VALUES ('Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 19.90, 19.90, 19.90, 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1');
INSERT INTO veiculos (fabricante, modelo, geracao, versao, motor, potencia, torque, peso, tracao, descricao, hash_3d, licenca) VALUES ('Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 29.90, 29.90, 29.90, 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2');
INSERT INTO veiculos (fabricante, modelo, geracao, versao, motor, potencia, torque, peso, tracao, descricao, hash_3d, licenca) VALUES ('Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 39.90, 39.90, 39.90, 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3');
INSERT INTO componentes (nome, descricao, funcao, relacoes_mecanicas, sintomas_falha, status_verificacao, referencias, veiculo_id) VALUES ('Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 1);
INSERT INTO componentes (nome, descricao, funcao, relacoes_mecanicas, sintomas_falha, status_verificacao, referencias, veiculo_id) VALUES ('Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 2);
INSERT INTO componentes (nome, descricao, funcao, relacoes_mecanicas, sintomas_falha, status_verificacao, referencias, veiculo_id) VALUES ('Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 3);
INSERT INTO sistemas (nome, descricao, componentes, veiculo_id) VALUES ('Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 1);
INSERT INTO sistemas (nome, descricao, componentes, veiculo_id) VALUES ('Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 2);
INSERT INTO sistemas (nome, descricao, componentes, veiculo_id) VALUES ('Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 3);
INSERT INTO pacotes_ivf (nome, manifesto, hash_manifesto, licenca, veiculo_id) VALUES ('Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 'Texto fictício 1', 1);
INSERT INTO pacotes_ivf (nome, manifesto, hash_manifesto, licenca, veiculo_id) VALUES ('Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 'Texto fictício 2', 2);
INSERT INTO pacotes_ivf (nome, manifesto, hash_manifesto, licenca, veiculo_id) VALUES ('Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 'Texto fictício 3', 3);
SELECT set_config('app.contas_id', '2', false);
