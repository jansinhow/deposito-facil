-- u1 cria depósito (dono); u3 e u4 entram como entregadores pelo convite.
insert into auth.users(id) values
  ('00000000-0000-0000-0000-0000000000a1'), ('00000000-0000-0000-0000-0000000000a3'), ('00000000-0000-0000-0000-0000000000a4');

select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table ctx as select criar_deposito('Depósito Modelo', 'Ana') as dep;
grant select on ctx to authenticated, anon;
select tst.igual((select count(*) from produtos)::int, 3, 'depósito novo vem com 3 produtos');
select tst.igual((select papel from membros where user_id = auth.uid()), 'dono', 'quem cria é dono');
select tst.igual((select slug from depositos), 'deposito-modelo', 'slug sem acento');
reset role;
update produtos set cheios = 10, vazios = 0 where codigo = 'P13';
create temp table conv as select codigo_convite c from depositos;
grant select on conv to authenticated;

select tst.como('00000000-0000-0000-0000-0000000000a3');
select entrar_com_convite((select c from conv), 'Marcos');
select tst.igual(papel_em((select dep from ctx)), 'entregador', 'convite vira entregador');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a4');
select tst.falha($$select entrar_com_convite('ZZZZZZ', 'X')$$, 'código de convite', 'convite errado dá erro claro');
select entrar_com_convite(lower((select c from conv)), 'Diego');
reset role;

-- Balcão cria pedido; preço vem da tabela
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table p1 as select * from criar_pedido((select dep from ctx),
  '{"nome":"Maria","telefone":"(21) 98811-2040","endereco":"Rua A, 1","bairro":"Centro"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select id from produtos where codigo='P13'),'qtd',1,'preco',1)),
  'telefone','dinheiro',null,'',null);
grant select on p1 to authenticated;
select tst.igual((select preco from pedido_itens where pedido_id = (select id from p1)), 110.00::numeric, 'balcão: preço vem da tabela');
select tst.igual((select numero from p1), 1, 'primeiro pedido é número 1');
-- mesmo telefone com outra formatação reaproveita o cliente
select criar_pedido((select dep from ctx), '{"nome":"Maria S.","telefone":"21988112040","endereco":"Rua A, 1","bairro":"Centro"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select id from produtos where codigo='P13'),'qtd',1)), 'whatsapp','fiado',null,'',null);
select tst.igual((select count(*) from clientes)::int, 1, 'mesmo telefone = mesmo cliente');
reset role;

-- Dois entregadores disputam o pedido 1
select tst.como('00000000-0000-0000-0000-0000000000a3');
select pegar_pedido((select id from p1));
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a4');
select tst.falha($$select pegar_pedido((select id from p1))$$, 'Esse pedido já saiu com outro entregador', 'segundo entregador não pega');
select tst.falha($$select concluir_entrega((select id from p1), 'dinheiro', null, true)$$, 'não está com você', 'outro entregador não conclui');
reset role;

-- Entrega baixa estoque e soma vazio
select tst.como('00000000-0000-0000-0000-0000000000a3');
select concluir_entrega((select id from p1), 'dinheiro', null, true);
reset role;
select tst.igual((select cheios from produtos where codigo='P13'), 9, 'entrega baixa 1 cheio');
select tst.igual((select vazios from produtos where codigo='P13'), 1, 'entrega soma 1 vazio');
select tst.igual((select pago from pedidos where id = (select id from p1)), true, 'dinheiro fica pago');
select tst.falha($$select concluir_entrega((select id from p1), 'dinheiro', null, true)$$, 'não está em rota', 'não conclui duas vezes');

-- Gás do Povo
select tst.como('00000000-0000-0000-0000-0000000000a1');
create temp table gp as select * from criar_pedido((select dep from ctx), '{"nome":"Neide","telefone":"21974553190","endereco":"Rua B","bairro":"Apolo"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select id from produtos where codigo='P13'),'qtd',2)), 'balcao','dinheiro',
  '00000000-0000-0000-0000-0000000000a3','',null);
grant select on gp to authenticated;
select tst.falha($$select concluir_entrega((select id from gp), 'gasdopovo', '123', true)$$, '1 botijão P13', 'GP com 2 botijões dá erro');
select tst.falha($$select criar_pedido((select dep from ctx), '{"nome":"Neide","telefone":"21974553190","endereco":"Rua B","bairro":"Apolo"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select id from produtos where codigo='20 L'),'qtd',1)), 'balcao','gasdopovo',null,'',null)$$,
  '1 botijão P13', 'GP com água dá erro');
reset role;
update pedido_itens set qtd = 1 where pedido_id = (select id from gp);
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.falha($$select concluir_entrega((select id from gp), 'gasdopovo', '  ', true)$$, 'código do vale', 'GP sem vale dá erro');
select concluir_entrega((select id from gp), 'gasdopovo', '48213307', true);
reset role;
select tst.igual((select vale_status from pedidos where id=(select id from gp)), 'pendente', 'vale fica pendente');
select tst.como('00000000-0000-0000-0000-0000000000a1');
select marcar_vales_repassados(array[(select id from gp)]);
select tst.igual((select valor from movimentos where forma='repasse'), 105.00::numeric, 'repasse entra no caixa');
reset role;

-- Fiado: pedido 2 entregue como fiado; receber zera e lança entrada
select tst.como('00000000-0000-0000-0000-0000000000a1');
select atribuir_pedido((select id from pedidos where numero=2), '00000000-0000-0000-0000-0000000000a4');
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a4');
select concluir_entrega((select id from pedidos where numero=2), 'fiado', null, false);
reset role;
select tst.como('00000000-0000-0000-0000-0000000000a1');
select receber_fiado((select cliente_id from p1), 'pix');
select tst.igual((select count(*) from pedidos where pagamento='fiado' and not pago)::int, 0, 'fiado zerado');
select tst.igual((select valor from movimentos where categoria='Fiado'), 110.00::numeric, 'fiado recebido entra no caixa');
reset role;

-- Carga do fornecedor
select tst.como('00000000-0000-0000-0000-0000000000a1');
select registrar_carga((select id from produtos where codigo='P13'), 5, 80, 'pix');
reset role;
select tst.igual((select cheios from produtos where codigo='P13'), 12, 'carga soma cheios (10 − 3 entregas + 5)');
select tst.igual((select vazios from produtos where codigo='P13'), 0, 'carga devolve vazios (sem ficar negativo)');
select tst.igual((select valor from movimentos where categoria='Compra'), 400.00::numeric, 'carga lança saída');

-- Entregador não lança carga nem acerto
select tst.como('00000000-0000-0000-0000-0000000000a3');
select tst.falha($$select registrar_carga((select id from produtos where codigo='P13'), 5, 80, 'pix')$$, 'permissão', 'entregador não registra carga');
select definir_expediente(true);
reset role;
select tst.igual((select expediente_ativo from membros where nome='Marcos'), true, 'expediente liga');

-- Pedido público (sem login)
create temp table ids as select (select id from produtos where codigo='20 L') a, (select id from produtos where codigo='P13') g;
grant select on ids, p1 to anon;
select tst.como(null, 'anon');
create temp table pub as select * from criar_pedido_publico('deposito-modelo', '{"nome":"Kátia","telefone":"(21) 99512-6640","endereco":"Rua C, 9","bairro":"Ampliação"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',3,'preco',0.01)), 'pix', '', null);
reset role;
select tst.igual((select preco from pedido_itens i join pedidos p on p.id=i.pedido_id where p.canal='link' limit 1), 14.00::numeric, 'público: preço vem da tabela');
grant select on pub to anon;
select tst.como(null, 'anon');
select tst.igual((select status from situacao_publica((select token from pub))), 'novo', 'cliente acompanha pelo token');
select tst.falha($$select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select g from ids),'qtd',21)), 'pix', '', null)$$, 'entre 1 e 20', 'quantidade acima de 20 dá erro');
select tst.falha($$select * from criar_pedido_publico('nao-existe', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}', '[]', 'pix', '', null)$$,
  'depósito não encontrado', 'slug errado dá erro');
select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}', jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',1)), 'pix', '', null);
select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}', jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',1)), 'pix', '', null);
select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}', jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',1)), 'pix', '', null);
select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}', jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',1)), 'pix', '', null);
select tst.falha($$select * from criar_pedido_publico('deposito-modelo', '{"nome":"K","telefone":"21995126640","endereco":"R","bairro":"B"}',
  jsonb_build_array(jsonb_build_object('produto_id',(select a from ids),'qtd',1)), 'pix', '', null)$$, 'pedidos em aberto', '6º pedido aberto do mesmo telefone dá erro');
select tst.falha($$select pegar_pedido((select id from p1))$$, 'permission denied', 'anônimo não chama funções internas');
reset role;

-- Cardápio público: visitante vê nome do depósito e produtos com preço, sem custo/estoque
select tst.como(null, 'anon');
select tst.igual((select count(*) from cardapio_publico('deposito-modelo'))::int, 3, 'cardápio público lista 3 produtos');
select tst.igual((select deposito_nome from cardapio_publico('deposito-modelo') limit 1), 'Depósito Modelo', 'cardápio traz o nome do depósito');
select tst.igual((select count(*) from cardapio_publico('nao-existe'))::int, 0, 'slug errado devolve vazio');
reset role;
