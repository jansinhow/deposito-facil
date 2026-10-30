-- Depósito A: u1 dono, u3 entregador. Depósito B: u2 dono.
insert into auth.users(id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000b2'), ('00000000-0000-0000-0000-0000000000a3');
insert into depositos(id, nome, slug, codigo_convite) values
  ('aaaaaaaa-0000-0000-0000-000000000000', 'Depósito A', 'dep-a', 'AAAAAA'),
  ('bbbbbbbb-0000-0000-0000-000000000000', 'Depósito B', 'dep-b', 'BBBBBB');
insert into membros(deposito_id, user_id, papel, nome) values
  ('aaaaaaaa-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a1', 'dono', 'Ana'),
  ('bbbbbbbb-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000b2', 'dono', 'Beto'),
  ('aaaaaaaa-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000a3', 'entregador', 'Caio');
insert into produtos(id, deposito_id, codigo, nome, preco, custo, cheios, vazios, minimo, ciclo_dias) values
  ('11111111-0000-0000-0000-000000000000', 'aaaaaaaa-0000-0000-0000-000000000000', 'P13', 'Gás 13 kg', 110, 84, 10, 0, 5, 35);
insert into clientes(id, deposito_id, nome, telefone, endereco, bairro) values
  ('cccccccc-0000-0000-0000-000000000000', 'bbbbbbbb-0000-0000-0000-000000000000', 'Cliente B', '(21) 99999-0000', 'Rua B', 'Centro');
insert into pedidos(deposito_id, numero, cliente_id, canal, status, pagamento) values
  ('bbbbbbbb-0000-0000-0000-000000000000', 1, 'cccccccc-0000-0000-0000-000000000000', 'telefone', 'novo', 'pix');

-- Dono de A não vê nada de B
select tst.como('00000000-0000-0000-0000-0000000000a1');
select tst.igual((select count(*) from pedidos)::int, 0, 'dono de A não vê pedidos de B');
select tst.igual((select count(*) from clientes)::int, 0, 'dono de A não vê clientes de B');
select tst.igual((select count(*) from depositos)::int, 1, 'dono de A vê só o próprio depósito');
reset role;

-- Entregador não lança caixa nem muda preço
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.falha($$insert into movimentos(deposito_id, tipo, forma, valor, descricao) values ('aaaaaaaa-0000-0000-0000-000000000000','saida','dinheiro',10,'x')$$,
  'row-level security', 'entregador não lança movimento de caixa');
update produtos set preco = 1 where id = '11111111-0000-0000-0000-000000000000';
reset role;
select tst.igual((select preco from produtos where id = '11111111-0000-0000-0000-000000000000'), 110::numeric, 'entregador não muda preço');

-- Entregador só envia localização com expediente ligado, e só a própria
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.falha($$insert into localizacoes(deposito_id, entregador_id, lat, lng, precisao) values ('aaaaaaaa-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a3',-22.7,-42.8,10)$$,
  'row-level security', 'sem expediente não envia localização');
reset role;
update membros set expediente_ativo = true where user_id = '00000000-0000-0000-0000-0000000000a3';
select tst.como('00000000-0000-0000-0000-0000000000a3');
insert into localizacoes(deposito_id, entregador_id, lat, lng, precisao) values ('aaaaaaaa-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a3',-22.7,-42.8,10);
select tst.falha($$insert into localizacoes(deposito_id, entregador_id, lat, lng, precisao) values ('aaaaaaaa-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a1',-22.7,-42.8,10)$$,
  'row-level security', 'entregador não envia localização em nome de outro');
reset role;

-- Visitante sem login não lê tabelas
select tst.como(null, 'anon');
select tst.falha('select count(*) from pedidos', 'permission denied', 'anônimo não lê pedidos');
select tst.falha('select count(*) from clientes', 'permission denied', 'anônimo não lê clientes');
reset role;

-- Dia do caixa no fuso de Brasília
select tst.igual(dia_local('2026-10-30 02:30:00+00'), date '2026-10-29', '23:30 em Brasília conta no dia 29');
