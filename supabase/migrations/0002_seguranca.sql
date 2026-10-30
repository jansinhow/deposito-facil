-- Depósito Fácil · 0002 · segurança (RLS)
-- Regra geral: só membros do depósito leem; dono/atendente ("gestores") editam cadastro e caixa;
-- tudo que mexe em pedido passa por funções (0003). Visitante sem login não lê nada direto.

create or replace function public.papel_em(dep uuid) returns text
language sql stable security definer set search_path = public as $$
  select papel from public.membros where deposito_id = dep and user_id = auth.uid()
$$;
create or replace function public.eh_membro(dep uuid) returns boolean
language sql stable as $$ select public.papel_em(dep) is not null $$;
create or replace function public.eh_gestor(dep uuid) returns boolean
language sql stable as $$ select coalesce(public.papel_em(dep) in ('dono','atendente'), false) $$;

alter table public.depositos    enable row level security;
alter table public.membros      enable row level security;
alter table public.convites     enable row level security;
alter table public.produtos     enable row level security;
alter table public.clientes     enable row level security;
alter table public.pedidos      enable row level security;
alter table public.pedido_itens enable row level security;
alter table public.movimentos   enable row level security;
alter table public.acertos      enable row level security;
alter table public.localizacoes enable row level security;

drop policy if exists ler on public.depositos;
create policy ler on public.depositos for select to authenticated using (public.eh_membro(id));
drop policy if exists dono_edita on public.depositos;
create policy dono_edita on public.depositos for update to authenticated
  using (public.papel_em(id) = 'dono') with check (public.papel_em(id) = 'dono');

drop policy if exists ler on public.membros;
create policy ler on public.membros for select to authenticated using (public.eh_membro(deposito_id));
-- Papel e expediente só mudam pelas funções definir_papel / definir_expediente
drop policy if exists dono_edita on public.membros;
drop policy if exists dono_remove on public.membros;
create policy dono_remove on public.membros for delete to authenticated
  using (public.papel_em(deposito_id) = 'dono' and user_id <> auth.uid());

drop policy if exists dono_le on public.convites;
create policy dono_le on public.convites for select to authenticated using (public.papel_em(deposito_id) = 'dono');

drop policy if exists ler on public.produtos;
create policy ler on public.produtos for select to authenticated using (public.eh_membro(deposito_id));
drop policy if exists gestor_cria on public.produtos;
create policy gestor_cria on public.produtos for insert to authenticated with check (public.eh_gestor(deposito_id));
drop policy if exists gestor_edita on public.produtos;
create policy gestor_edita on public.produtos for update to authenticated
  using (public.eh_gestor(deposito_id)) with check (public.eh_gestor(deposito_id));

-- Entregador só vê clientes dos pedidos que ele enxerga
drop policy if exists ler on public.clientes;
create policy ler on public.clientes for select to authenticated using (
  public.eh_gestor(deposito_id) or exists (select 1 from public.pedidos p where p.cliente_id = clientes.id));
drop policy if exists gestor_cria on public.clientes;
create policy gestor_cria on public.clientes for insert to authenticated with check (public.eh_gestor(deposito_id));
drop policy if exists gestor_edita on public.clientes;
create policy gestor_edita on public.clientes for update to authenticated
  using (public.eh_gestor(deposito_id)) with check (public.eh_gestor(deposito_id));

-- Entregador vê pedidos livres e os dele; gestor vê todos
drop policy if exists ler on public.pedidos;
create policy ler on public.pedidos for select to authenticated using (
  public.eh_gestor(deposito_id)
  or (public.papel_em(deposito_id) = 'entregador' and (status = 'novo' or entregador_id = auth.uid())));
drop policy if exists ler on public.pedido_itens;
create policy ler on public.pedido_itens for select to authenticated using (
  public.eh_gestor(deposito_id) or exists (select 1 from public.pedidos p where p.id = pedido_itens.pedido_id));
drop policy if exists ler on public.acertos;
create policy ler on public.acertos for select to authenticated using (
  public.eh_gestor(deposito_id) or entregador_id = auth.uid());

drop policy if exists gestor_le on public.movimentos;
create policy gestor_le on public.movimentos for select to authenticated using (public.eh_gestor(deposito_id));
drop policy if exists gestor_lanca on public.movimentos;
create policy gestor_lanca on public.movimentos for insert to authenticated with check (public.eh_gestor(deposito_id));

drop policy if exists ler on public.localizacoes;
create policy ler on public.localizacoes for select to authenticated
  using (public.eh_gestor(deposito_id) or entregador_id = auth.uid());
drop policy if exists entregador_envia on public.localizacoes;
create policy entregador_envia on public.localizacoes for insert to authenticated with check (
  entregador_id = auth.uid() and exists (
    select 1 from public.membros m
    where m.deposito_id = localizacoes.deposito_id and m.user_id = auth.uid() and m.expediente_ativo));

-- Permissões explícitas, só nas tabelas deste sistema (não mexe em outras tabelas do projeto)
grant usage on schema public to anon, authenticated;
revoke all on public.depositos, public.convites, public.membros, public.produtos, public.clientes, public.pedidos,
  public.pedido_itens, public.movimentos, public.acertos, public.localizacoes from anon;
grant select, insert, update, delete on public.depositos, public.convites, public.membros, public.produtos, public.clientes,
  public.pedidos, public.pedido_itens, public.movimentos, public.acertos, public.localizacoes to authenticated;
revoke all on sequence public.pedido_itens_id_seq, public.localizacoes_id_seq from anon;
grant usage, select on sequence public.pedido_itens_id_seq, public.localizacoes_id_seq to authenticated;
