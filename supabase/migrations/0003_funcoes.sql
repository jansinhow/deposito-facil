-- Depósito Fácil · 0003 · funções de negócio
-- Tudo que mexe em mais de uma tabela é feito aqui, numa transação só.
-- As funções rodam como "security definer" e conferem o papel de quem chama.

create or replace function public._exigir(dep uuid, papeis text[]) returns text
language plpgsql stable security definer set search_path = public as $$
declare p text;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para continuar'; end if;
  p := public.papel_em(dep);
  if p is null or not (p = any(papeis)) then raise exception 'Você não tem permissão para isso'; end if;
  return p;
end $$;

create or replace function public._slug(txt text) returns text language sql immutable as $$
  select trim(both '-' from regexp_replace(lower(translate(txt,
    'áàâãäéèêëíìîïóòôõöúùûüçñÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇÑ', 'aaaaaeeeeiiiiooooouuuucnAAAAAEEEEIIIIOOOOOUUUUCN')), '[^a-z0-9]+', '-', 'g'))
$$;

drop function if exists public._codigo();
create or replace function public._codigo(tamanho int default 8) returns text language sql volatile as $$
  select string_agg(substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', 1 + floor(random() * 32)::int, 1), '')
  from generate_series(1, tamanho)
$$;

-- Equipe ---------------------------------------------------------------

create or replace function public.criar_deposito(nome text, nome_dono text) returns uuid
language plpgsql security definer set search_path = public as $$
declare base text; s text; n int := 1; cod text; dep uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para continuar'; end if;
  if exists (select 1 from membros where user_id = auth.uid()) then raise exception 'Você já faz parte de um depósito'; end if;
  base := left(public._slug(nome), 50);
  if length(base) < 3 then base := 'deposito-' || base; end if;
  s := base;
  while exists (select 1 from depositos where slug = s) loop n := n + 1; s := base || '-' || n; end loop;
  insert into depositos(nome, slug) values (trim(nome), s) returning id into dep;
  loop cod := public._codigo(); exit when not exists (select 1 from convites where codigo = cod); end loop;
  insert into convites(deposito_id, codigo) values (dep, cod);
  insert into membros(deposito_id, user_id, papel, nome) values (dep, auth.uid(), 'dono', trim(nome_dono));
  insert into produtos(deposito_id, codigo, nome, preco, custo, minimo, ciclo_dias, ordem) values
    (dep, 'P13', 'Gás de cozinha 13 kg', 110, 84, 15, 35, 1),
    (dep, 'P45', 'Gás 45 kg (comercial)', 430, 345, 4, 20, 2),
    (dep, '20 L', 'Água mineral 20 L', 14, 7, 20, 8, 3);
  return dep;
end $$;

create or replace function public.entrar_com_convite(codigo text, nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare dep uuid;
begin
  if auth.uid() is null then raise exception 'Entre na sua conta para continuar'; end if;
  if exists (select 1 from membros where user_id = auth.uid()) then raise exception 'Você já faz parte de um depósito'; end if;
  select c.deposito_id into dep from convites c where c.codigo = upper(trim(entrar_com_convite.codigo));
  if dep is null then raise exception 'Código de convite não encontrado. Confira com o dono do depósito.'; end if;
  insert into membros(deposito_id, user_id, papel, nome) values (dep, auth.uid(), 'entregador', trim(nome));
  return dep;
end $$;

create or replace function public.gerar_novo_convite(dep uuid) returns text
language plpgsql security definer set search_path = public as $$
declare cod text;
begin
  perform public._exigir(dep, array['dono']);
  loop cod := public._codigo(); exit when not exists (select 1 from convites where codigo = cod); end loop;
  insert into convites(deposito_id, codigo) values (dep, cod)
  on conflict (deposito_id) do update set codigo = excluded.codigo, criado_em = now();
  return cod;
end $$;

create or replace function public.definir_papel(usuario uuid, papel text) returns void
language plpgsql security definer set search_path = public as $$
declare dep uuid;
begin
  select deposito_id into dep from membros where user_id = auth.uid();
  if dep is null then raise exception 'Você não faz parte de um depósito'; end if;
  perform public._exigir(dep, array['dono']);
  if usuario = auth.uid() then raise exception 'Você não pode mudar seu próprio papel.'; end if;
  if definir_papel.papel not in ('atendente','entregador') then raise exception 'O papel deve ser atendente ou entregador.'; end if;
  update membros set papel = definir_papel.papel where user_id = usuario and deposito_id = dep;
  if not found then raise exception 'Pessoa não encontrada neste depósito.'; end if;
end $$;

create or replace function public.definir_expediente(ativo boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update membros set expediente_ativo = ativo where user_id = auth.uid();
  if not found then raise exception 'Você não faz parte de um depósito'; end if;
end $$;

-- Pedidos --------------------------------------------------------------

create or replace function public._validar_gp(dep uuid, itens jsonb) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if jsonb_array_length(itens) <> 1
     or (itens->0->>'qtd')::int <> 1
     or not exists (select 1 from produtos where id = (itens->0->>'produto_id')::uuid and deposito_id = dep and codigo = 'P13') then
    raise exception 'O Gás do Povo cobre só 1 botijão P13 por entrega. Separe os outros itens em outro pedido.';
  end if;
end $$;

create or replace function public._criar_pedido(dep uuid, cliente jsonb, itens jsonb, canal text, pagamento text,
  entregador uuid, obs text, vale text, publico boolean) returns public.pedidos
language plpgsql security definer set search_path = public as $$
declare cid uuid; tel text; ped public.pedidos; it jsonb; prod public.produtos; num int; q int; obs_final text := coalesce(trim(obs), '');
begin
  if coalesce(trim(cliente->>'nome'), '') = '' or coalesce(trim(cliente->>'endereco'), '') = '' then
    raise exception 'Preencha nome e endereço para o entregador achar o cliente.';
  end if;
  if length(cliente->>'nome') > 80 then raise exception 'Nome muito longo (máximo 80 letras).'; end if;
  if length(cliente->>'telefone') > 30 then raise exception 'Telefone muito longo.'; end if;
  if length(cliente->>'endereco') > 200 then raise exception 'Endereço muito longo (máximo 200 letras).'; end if;
  if length(cliente->>'bairro') > 80 then raise exception 'Bairro muito longo.'; end if;
  if length(obs) > 300 then raise exception 'Observação muito longa (máximo 300 letras).'; end if;
  if length(vale) > 40 then raise exception 'Código do vale muito longo.'; end if;
  if itens is null or jsonb_typeof(itens) <> 'array' or jsonb_array_length(itens) = 0 then
    raise exception 'Escolha pelo menos um produto.';
  end if;
  if jsonb_array_length(itens) > 10 then raise exception 'Escolha no máximo 10 itens por pedido.'; end if;
  if (select count(distinct e->>'produto_id') from jsonb_array_elements(itens) e) <> jsonb_array_length(itens) then
    raise exception 'Produto repetido no pedido. Ajuste a quantidade em vez de repetir.';
  end if;
  for it in select * from jsonb_array_elements(itens) loop
    q := (it->>'qtd')::int;
    if q is null or q < 1 or q > 20 then raise exception 'A quantidade de cada produto deve ficar entre 1 e 20.'; end if;
    if not exists (select 1 from produtos where id = (it->>'produto_id')::uuid and deposito_id = dep) then
      raise exception 'Produto não encontrado neste depósito.';
    end if;
  end loop;
  if pagamento = 'gasdopovo' then perform public._validar_gp(dep, itens); end if;

  tel := nullif(regexp_replace(coalesce(cliente->>'telefone', ''), '\D', '', 'g'), '');
  if tel is not null then select id into cid from clientes where deposito_id = dep and telefone_digitos = tel; end if;
  if cid is null then
    insert into clientes(deposito_id, nome, telefone, endereco, bairro)
    values (dep, trim(cliente->>'nome'), coalesce(trim(cliente->>'telefone'), ''), trim(cliente->>'endereco'), coalesce(trim(cliente->>'bairro'), ''))
    on conflict (deposito_id, telefone_digitos) do update set nome = excluded.nome
    returning id into cid;
  elsif not publico then
    update clientes set nome = trim(cliente->>'nome'), endereco = trim(cliente->>'endereco'),
      bairro = coalesce(nullif(trim(cliente->>'bairro'), ''), bairro) where id = cid;
  else
    -- Pelo link público não sobrescrevemos o cadastro; se o endereço mudou, vai na observação.
    if exists (select 1 from clientes where id = cid and lower(endereco) <> lower(trim(cliente->>'endereco'))) then
      obs_final := trim('Endereço informado: ' || trim(cliente->>'endereco') || ' ' || coalesce(trim(cliente->>'bairro'), '') || '. ' || obs_final);
    end if;
  end if;

  if entregador is not null and not exists (select 1 from membros where deposito_id = dep and user_id = entregador and papel = 'entregador') then
    raise exception 'Entregador não encontrado neste depósito.';
  end if;

  perform 1 from depositos where id = dep for update;
  select coalesce(max(numero), 0) + 1 into num from pedidos where deposito_id = dep;
  insert into pedidos(deposito_id, numero, cliente_id, canal, status, entregador_id, pagamento, troca, obs, vale_codigo, despachado_em)
  values (dep, num, cid, canal, case when entregador is null then 'novo' else 'rota' end, entregador, pagamento,
    coalesce((cliente->>'troca')::boolean, true), left(obs_final, 300), nullif(trim(vale), ''),
    case when entregador is null then null else now() end)
  returning * into ped;
  insert into pedido_itens(pedido_id, deposito_id, produto_id, qtd, preco)
  select ped.id, dep, p.id, (e->>'qtd')::int, p.preco
  from jsonb_array_elements(itens) e join produtos p on p.id = (e->>'produto_id')::uuid;
  return ped;
end $$;

create or replace function public.criar_pedido(dep uuid, cliente jsonb, itens jsonb, canal text, pagamento text,
  entregador uuid, obs text, vale text) returns public.pedidos
language plpgsql security definer set search_path = public as $$
begin
  perform public._exigir(dep, array['dono','atendente']);
  return public._criar_pedido(dep, cliente, itens, canal, pagamento, entregador, obs, vale, false);
end $$;

create or replace function public.criar_pedido_publico(slug text, cliente jsonb, itens jsonb, pagamento text, obs text, vale text)
returns table(numero int, token uuid)
language plpgsql security definer set search_path = public as $$
declare dep uuid; tel text; ped public.pedidos;
begin
  select d.id into dep from depositos d where d.slug = criar_pedido_publico.slug;
  if dep is null then raise exception 'Depósito não encontrado. Confira o link.'; end if;
  if pagamento not in ('pix','dinheiro','cartao','gasdopovo') then raise exception 'Forma de pagamento inválida.'; end if;
  tel := regexp_replace(coalesce(cliente->>'telefone', ''), '\D', '', 'g');
  if length(tel) < 10 then raise exception 'Informe um WhatsApp com DDD.'; end if;
  if (select count(*) from pedidos p join clientes c on c.id = p.cliente_id
      where p.deposito_id = dep and c.telefone_digitos = tel and p.status in ('novo','rota')) >= 5 then
    raise exception 'Este telefone já tem 5 pedidos em aberto. Ligue para o depósito.';
  end if;
  if (select count(*) from pedidos p where p.deposito_id = dep and p.canal = 'link' and p.criado_em > now() - interval '1 hour') >= 60 then
    raise exception 'Muitos pedidos pelo link agora. Ligue para o depósito.';
  end if;
  if pagamento = 'gasdopovo' and coalesce(trim(vale), '') = '' then
    raise exception 'Digite o código do vale gerado no aplicativo Gás do Povo.';
  end if;
  ped := public._criar_pedido(dep, cliente, itens, 'link', pagamento, null, obs, vale, true);
  return query select ped.numero, ped.token_publico;
end $$;

create or replace function public.situacao_publica(token uuid)
returns table(numero int, status text, entregador_nome text, total numeric, pagamento text, deposito_nome text)
language sql stable security definer set search_path = public as $$
  select p.numero, p.status, m.nome, (select sum(i.qtd * i.preco) from pedido_itens i where i.pedido_id = p.id), p.pagamento, d.nome
  from pedidos p join depositos d on d.id = p.deposito_id
  left join membros m on m.user_id = p.entregador_id and m.deposito_id = p.deposito_id
  where p.token_publico = situacao_publica.token
$$;

create or replace function public.cardapio_publico(slug text)
returns table(deposito_nome text, produto_id uuid, codigo text, nome text, preco numeric)
language sql stable security definer set search_path = public as $$
  select d.nome, p.id, p.codigo, p.nome, p.preco
  from depositos d join produtos p on p.deposito_id = d.id
  where d.slug = cardapio_publico.slug order by p.ordem, p.codigo
$$;

create or replace function public.pegar_pedido(pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare dep uuid;
begin
  select deposito_id into dep from pedidos where id = pedido;
  if dep is null or public.papel_em(dep) is null then raise exception 'Pedido não encontrado.'; end if;
  perform public._exigir(dep, array['entregador']);
  update pedidos set status = 'rota', entregador_id = auth.uid(), despachado_em = now() where id = pedido and status = 'novo';
  if not found then raise exception 'Esse pedido já saiu com outro entregador.'; end if;
end $$;

create or replace function public.atribuir_pedido(pedido uuid, entregador uuid) returns void
language plpgsql security definer set search_path = public as $$
declare dep uuid;
begin
  select deposito_id into dep from pedidos where id = pedido;
  if dep is null then raise exception 'Pedido não encontrado.'; end if;
  perform public._exigir(dep, array['dono','atendente']);
  if not exists (select 1 from membros where deposito_id = dep and user_id = entregador and papel = 'entregador') then
    raise exception 'Entregador não encontrado neste depósito.';
  end if;
  update pedidos set status = 'rota', entregador_id = entregador, despachado_em = now() where id = pedido and status in ('novo','rota');
  if not found then raise exception 'Esse pedido já foi concluído ou cancelado.'; end if;
end $$;

create or replace function public.cancelar_pedido(pedido uuid) returns void
language plpgsql security definer set search_path = public as $$
declare dep uuid;
begin
  select deposito_id into dep from pedidos where id = pedido;
  if dep is null then raise exception 'Pedido não encontrado.'; end if;
  perform public._exigir(dep, array['dono','atendente']);
  update pedidos set status = 'cancelado' where id = pedido and status in ('novo','rota');
  if not found then raise exception 'Só dá para cancelar pedidos que ainda não foram entregues.'; end if;
end $$;

create or replace function public.concluir_entrega(pedido uuid, forma text, vale text, recolheu boolean) returns void
language plpgsql security definer set search_path = public as $$
declare p public.pedidos; papel text; itens jsonb; total_qtd int;
begin
  select * into p from pedidos where id = pedido for update;
  if p.id is null or public.papel_em(p.deposito_id) is null then raise exception 'Pedido não encontrado.'; end if;
  papel := public._exigir(p.deposito_id, array['dono','atendente','entregador']);
  -- Dono/atendente podem concluir um pedido novo direto (venda no balcão ou entrega feita por eles)
  if not (p.status = 'rota' or (p.status = 'novo' and papel in ('dono','atendente'))) then
    raise exception 'Este pedido não está em rota.';
  end if;
  if papel = 'entregador' and p.entregador_id is distinct from auth.uid() then raise exception 'Este pedido não está com você.'; end if;
  if forma not in ('pix','dinheiro','cartao','fiado','gasdopovo') then raise exception 'Forma de pagamento inválida.'; end if;
  select jsonb_agg(jsonb_build_object('produto_id', produto_id, 'qtd', qtd)), sum(qtd) into itens, total_qtd
  from pedido_itens where pedido_id = p.id;
  if forma = 'gasdopovo' then
    perform public._validar_gp(p.deposito_id, itens);
    if coalesce(trim(vale), '') = '' then raise exception 'Digite o código do vale. Ele é usado para conferir o repasse da Caixa.'; end if;
  end if;
  update produtos pr set cheios = greatest(pr.cheios - i.qtd, 0), vazios = pr.vazios + case when concluir_entrega.recolheu then i.qtd else 0 end
  from (select produto_id, sum(qtd) qtd from pedido_itens where pedido_id = p.id group by produto_id) i
  where pr.id = i.produto_id;
  update pedidos set status = 'entregue', entregue_em = now(), pagamento = forma, pago = forma <> 'fiado',
    pago_em = case when forma <> 'fiado' then now() end,
    vale_codigo = case when forma = 'gasdopovo' then trim(vale) end,
    vale_status = case when forma = 'gasdopovo' then 'pendente' end,
    recolheu = case when concluir_entrega.recolheu then total_qtd else 0 end
  where id = p.id;
end $$;

-- Caixa e estoque ------------------------------------------------------

create or replace function public.receber_fiado(cliente uuid, forma text) returns numeric
language plpgsql security definer set search_path = public as $$
declare dep uuid; nome text; total numeric;
begin
  select deposito_id, c.nome into dep, nome from clientes c where id = cliente;
  if dep is null then raise exception 'Cliente não encontrado.'; end if;
  perform public._exigir(dep, array['dono','atendente']);
  if forma not in ('dinheiro','pix','cartao') then raise exception 'Forma de pagamento inválida.'; end if;
  select sum(i.qtd * i.preco) into total from pedidos p join pedido_itens i on i.pedido_id = p.id
  where p.cliente_id = cliente and p.status = 'entregue' and p.pagamento = 'fiado' and not p.pago;
  if total is null then raise exception 'Este cliente não tem fiado em aberto.'; end if;
  update pedidos set pago = true, pago_em = now()
  where cliente_id = cliente and status = 'entregue' and pagamento = 'fiado' and not pago;
  insert into movimentos(deposito_id, tipo, forma, valor, descricao, categoria)
  values (dep, 'entrada', forma, total, 'Fiado recebido · ' || nome, 'Fiado');
  return total;
end $$;

create or replace function public.registrar_carga(produto uuid, qtd int, custo numeric, forma text) returns void
language plpgsql security definer set search_path = public as $$
declare pr public.produtos;
begin
  select * into pr from produtos where id = produto;
  if pr.id is null then raise exception 'Produto não encontrado.'; end if;
  perform public._exigir(pr.deposito_id, array['dono','atendente']);
  if qtd is null or qtd < 1 or qtd > 10000 then raise exception 'Informe a quantidade de cheios que chegou.'; end if;
  if custo is null or custo < 0 then raise exception 'Informe o custo por unidade.'; end if;
  if forma not in ('dinheiro','pix','cartao') then raise exception 'Forma de pagamento inválida.'; end if;
  update produtos set cheios = cheios + qtd, vazios = greatest(vazios - qtd, 0), custo = registrar_carga.custo where id = produto;
  if qtd * custo > 0 then
    insert into movimentos(deposito_id, tipo, forma, valor, descricao, categoria)
    values (pr.deposito_id, 'saida', forma, qtd * custo, 'Carga do fornecedor · ' || qtd || '× ' || pr.codigo, 'Compra');
  end if;
end $$;

create or replace function public.marcar_vales_repassados(pedidos_ids uuid[]) returns int
language plpgsql security definer set search_path = public as $$
declare dep uuid; n int; valor_vale numeric;
begin
  select deposito_id into dep from pedidos where id = pedidos_ids[1];
  if dep is null then raise exception 'Nenhum vale pendente selecionado.'; end if;
  perform public._exigir(dep, array['dono','atendente']);
  update pedidos set vale_status = 'repassado'
  where id = any(pedidos_ids) and deposito_id = dep and vale_status = 'pendente';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'Nenhum vale pendente selecionado.'; end if;
  select vale_valor into valor_vale from depositos where id = dep;
  if n * valor_vale > 0 then
    insert into movimentos(deposito_id, tipo, forma, valor, descricao, categoria)
    values (dep, 'entrada', 'repasse', n * valor_vale, 'Repasse Gás do Povo · ' || n || ' vale(s)', 'Gás do Povo');
  end if;
  return n;
end $$;

create or replace function public.registrar_acerto(dep uuid, entregador uuid, dia date, valor numeric) returns numeric
language plpgsql security definer set search_path = public as $$
declare esperado numeric;
begin
  perform public._exigir(dep, array['dono','atendente']);
  if valor is null or valor < 0 then raise exception 'Informe o dinheiro que o entregador trouxe.'; end if;
  select coalesce(sum(i.qtd * i.preco), 0) into esperado from pedidos p join pedido_itens i on i.pedido_id = p.id
  where p.deposito_id = dep and p.entregador_id = entregador and p.status = 'entregue'
    and p.pagamento = 'dinheiro' and public.dia_local(p.entregue_em) = dia;
  insert into acertos(deposito_id, entregador_id, dia, valor, esperado) values (dep, entregador, dia, valor, esperado)
  on conflict on constraint acertos_pkey do update set valor = excluded.valor, esperado = excluded.esperado, criado_em = now();
  return esperado;
end $$;

-- Permissões das funções -------------------------------------------------
-- No Supabase, toda função nova nasce executável por anon e authenticated. Aqui fechamos uma a uma, só as deste sistema.
revoke execute on function public._exigir(uuid, text[]), public._slug(text), public._codigo(int), public._validar_gp(uuid, jsonb),
  public._criar_pedido(uuid, jsonb, jsonb, text, text, uuid, text, text, boolean)
  from public, anon, authenticated;
revoke execute on function public.papel_em(uuid), public.eh_membro(uuid), public.eh_gestor(uuid), public.dia_local(timestamptz),
  public.criar_deposito(text, text), public.entrar_com_convite(text, text), public.gerar_novo_convite(uuid), public.definir_papel(uuid, text),
  public.definir_expediente(boolean), public.criar_pedido(uuid, jsonb, jsonb, text, text, uuid, text, text), public.pegar_pedido(uuid),
  public.atribuir_pedido(uuid, uuid), public.cancelar_pedido(uuid), public.concluir_entrega(uuid, text, text, boolean),
  public.receber_fiado(uuid, text), public.registrar_carga(uuid, int, numeric, text), public.marcar_vales_repassados(uuid[]),
  public.registrar_acerto(uuid, uuid, date, numeric)
  from public, anon;
grant execute on function public.papel_em(uuid), public.eh_membro(uuid), public.eh_gestor(uuid), public.dia_local(timestamptz),
  public.criar_deposito(text, text), public.entrar_com_convite(text, text), public.gerar_novo_convite(uuid), public.definir_papel(uuid, text),
  public.definir_expediente(boolean), public.criar_pedido(uuid, jsonb, jsonb, text, text, uuid, text, text), public.pegar_pedido(uuid),
  public.atribuir_pedido(uuid, uuid), public.cancelar_pedido(uuid), public.concluir_entrega(uuid, text, text, boolean),
  public.receber_fiado(uuid, text), public.registrar_carga(uuid, int, numeric, text), public.marcar_vales_repassados(uuid[]),
  public.registrar_acerto(uuid, uuid, date, numeric)
  to authenticated;
grant execute on function public.criar_pedido_publico(text, jsonb, jsonb, text, text, text), public.situacao_publica(uuid), public.cardapio_publico(text)
  to anon, authenticated;
