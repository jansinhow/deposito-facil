-- Testes vindos da revisão final.
insert into auth.users(id) values ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a3'),
  ('00000000-0000-0000-0000-0000000000a4'), ('00000000-0000-0000-0000-0000000000b1'), ('00000000-0000-0000-0000-0000000000a5');
select tst.como('00000000-0000-0000-0000-0000000000b1'); select criar_deposito('Depósito B', 'Bia'); reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table ctx as select criar_deposito('Depósito A', 'Ana') as dep;
grant select on ctx to authenticated, anon;
reset role;
create temp table conv as select c.codigo from convites c where c.deposito_id = (select dep from ctx);
grant select on conv to authenticated;
select tst.como('00000000-0000-0000-0000-0000000000a3'); select entrar_com_convite((select codigo from conv), 'Marcos'); reset role;
select tst.como('00000000-0000-0000-0000-0000000000a4'); select entrar_com_convite((select codigo from conv), 'Diego'); reset role;
create temp table ids as select (select id from produtos where codigo='P13' and deposito_id=(select dep from ctx)) g,
  (select id from produtos where codigo='20 L' and deposito_id=(select dep from ctx)) a;
grant select on ids to anon, authenticated;

-- C1: acerto do dia funciona e pode ser refeito
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table pa as select * from criar_pedido((select dep from ctx), '{"nome":"Maria","telefone":"21988112040","endereco":"Rua A","bairro":"C"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'telefone','dinheiro','00000000-0000-0000-0000-0000000000a3','',null);
grant select on pa to authenticated;
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a3'); select concluir_entrega((select id from pa), 'dinheiro', null, true); reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
select tst.igual(registrar_acerto((select dep from ctx), '00000000-0000-0000-0000-0000000000a3', dia_local(now()), 100), 110.00::numeric, 'acerto calcula o esperado');
select registrar_acerto((select dep from ctx), '00000000-0000-0000-0000-0000000000a3', dia_local(now()), 110);
select tst.igual((select valor from acertos), 110.00::numeric, 'acerto refeito substitui o anterior');
reset role;

-- C2: funções internas não podem ser chamadas pela API
select tst.como('00000000-0000-0000-0000-0000000000b1');
select tst.falha($$select _criar_pedido((select dep from ctx), '{"nome":"X","telefone":"21988112040","endereco":"Hack"}', jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'telefone','fiado',null,'',null,false)$$,
  'permission denied', 'logado de outro depósito não chama _criar_pedido');
select tst.falha($$select _exigir((select dep from ctx), array['dono'])$$, 'permission denied', 'logado não chama _exigir');
reset role;
select tst.como(null, 'anon');
select tst.falha($$select _validar_gp((select dep from ctx), '[]')$$, 'permission denied', 'anônimo não chama _validar_gp');
reset role;

-- C3: todas as tabelas que o site escuta estão no tempo real
select tst.igual((select count(*) from pg_publication_tables where pubname='supabase_realtime' and schemaname='public'
  and tablename in ('pedidos','produtos','clientes','movimentos','acertos','membros','localizacoes','depositos'))::int, 8, 'as 8 tabelas do site estão no tempo real');

-- I4: entregador vê só pedidos livres e os dele, e só os clientes desses pedidos
select tst.como('00000000-0000-0000-0000-0000000000a1');
select criar_pedido((select dep from ctx), '{"nome":"Cliente do Diego","telefone":"21977776666","endereco":"Rua D","bairro":"C"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'telefone','pix','00000000-0000-0000-0000-0000000000a4','',null);
select criar_pedido((select dep from ctx), '{"nome":"Cliente livre","telefone":"21955554444","endereco":"Rua L","bairro":"C"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'telefone','pix',null,'',null);
update clientes set nome = nome where false;
insert into clientes(deposito_id, nome, telefone) values ((select dep from ctx), 'Sem pedido', '21900000000');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.igual((select count(*) from pedidos)::int, 2, 'Marcos vê o pedido dele e o livre, não o do Diego');
select tst.igual((select count(*) from clientes where nome in ('Cliente do Diego','Sem pedido'))::int, 0, 'Marcos não vê clientes de outros');
select tst.igual((select count(*) from clientes)::int, 2, 'Marcos vê Maria e Cliente livre');
select tst.igual((select count(*) from pedido_itens)::int, 2, 'Marcos vê itens só dos pedidos visíveis');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a4');
select tst.igual((select count(*) from acertos)::int, 0, 'Diego não vê acerto do Marcos');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
select tst.igual((select count(*) from pedidos)::int, 3, 'dono vê todos os pedidos');
reset role;

-- I5: só o dono vê e troca o código de convite
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.igual((select count(*) from convites)::int, 0, 'entregador não lê o convite');
select tst.falha($$select gerar_novo_convite((select dep from ctx))$$, 'permissão', 'entregador não gera convite');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
select tst.igual(length((select codigo from convites)), 8, 'convite tem 8 caracteres');
select gerar_novo_convite((select dep from ctx));
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a5');
select tst.falha($$select entrar_com_convite((select codigo from conv), 'Novo')$$, 'convite não encontrado', 'código antigo deixa de valer');
reset role;

-- I6: pedido público com texto gigante ou lista de itens abusiva é recusado
select tst.como(null, 'anon');
select tst.falha($$select * from criar_pedido_publico('deposito-a', jsonb_build_object('nome','K','telefone','21995126640','endereco',repeat('x',5000),'bairro','B'),
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'pix', '', null)$$, 'muito longo', 'endereço gigante recusado');
select tst.falha($$select * from criar_pedido_publico('deposito-a', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',20), jsonb_build_object('produto_id',(select a from ids),'qtd',20)), 'pix', '', null)$$,
  'repetido', 'mesmo produto duas vezes recusado');
select tst.falha($$select * from criar_pedido_publico('deposito-a', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}',
  (select jsonb_agg(jsonb_build_object('produto_id',(select a from ids),'qtd',1)) from generate_series(1,11)), 'pix', '', null)$$,
  'no máximo', 'mais de 10 itens recusado');
select tst.falha($$select * from criar_pedido_publico('deposito-a', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'gasdopovo', '', repeat('9',200))$$, 'muito longo', 'vale gigante recusado');
reset role;

-- I7: dono não liga expediente de ninguém nem mexe no próprio papel; papel só pela função
select tst.como('00000000-0000-0000-0000-0000000000a1');
update membros set expediente_ativo = true where user_id = '00000000-0000-0000-0000-0000000000a3';
update membros set papel = 'entregador' where user_id = auth.uid();
reset role;
select tst.igual((select expediente_ativo from membros where user_id='00000000-0000-0000-0000-0000000000a3'), false, 'dono não liga o rastreio do entregador');
select tst.igual((select papel from membros where user_id='00000000-0000-0000-0000-0000000000a1'), 'dono', 'dono não se rebaixa por update direto');
select tst.como('00000000-0000-0000-0000-0000000000a1');
select definir_papel('00000000-0000-0000-0000-0000000000a4', 'atendente');
select tst.falha($$select definir_papel('00000000-0000-0000-0000-0000000000a1', 'entregador')$$, 'seu próprio papel', 'dono não muda o próprio papel');
select tst.falha($$select definir_papel('00000000-0000-0000-0000-0000000000a4', 'dono')$$, 'atendente ou entregador', 'não cria outro dono');
select tst.falha($$select definir_papel('00000000-0000-0000-0000-0000000000b1', 'atendente')$$, 'não encontrad', 'não mexe em gente de outro depósito');
reset role;
select tst.igual((select papel from membros where user_id='00000000-0000-0000-0000-0000000000a4'), 'atendente', 'dono promove a atendente');
select tst.como('00000000-0000-0000-0000-0000000000a4');
select tst.falha($$select definir_papel('00000000-0000-0000-0000-0000000000a3', 'atendente')$$, 'permissão', 'atendente não muda papéis');
reset role;

-- I15: instalador não mexe em objetos de outro sistema no mesmo projeto
select tst.como(null, 'anon');
select tst.igual(funcao_de_outro_sistema(), 1, 'função de outro sistema continua acessível');
select tst.igual((select count(*) from tabela_de_outro_sistema)::int, 0, 'tabela de outro sistema continua acessível');
reset role;

-- Teste ao vivo: dono sem entregador precisa conseguir concluir venda de balcão / entrega própria
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table pb as select * from criar_pedido((select dep from ctx), '{"nome":"Balcão","telefone":"21911112222","endereco":"Retirou no balcão","bairro":"C"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'balcao','dinheiro',null,'',null);
grant select on pb to authenticated;
select concluir_entrega((select id from pb), 'dinheiro', null, true);
select tst.igual((select status from pedidos where id=(select id from pb)), 'entregue', 'dono conclui pedido novo sem entregador');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table pn as select * from criar_pedido((select dep from ctx), '{"nome":"Outro","telefone":"21933334444","endereco":"Rua X","bairro":"C"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',1)), 'telefone','pix',null,'',null);
grant select on pn to authenticated;
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.falha($$select concluir_entrega((select id from pn), 'pix', null, true)$$, 'não está em rota', 'entregador precisa pegar antes de concluir');
reset role;
