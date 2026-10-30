-- Imita o mínimo do Supabase para testar localmente: schema auth, auth.uid() e os papéis anon/authenticated.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(coalesce(current_setting('request.jwt.claim.sub', true),
                         (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')), '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create publication supabase_realtime;
-- Padrão do Supabase: tudo que é criado em public já nasce liberado para anon/authenticated (a RLS é que protege)
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;
alter default privileges in schema public grant all on sequences to anon, authenticated;
-- Objetos de "outro sistema" que já existiam no projeto: o instalador não pode mexer neles
create table public.tabela_de_outro_sistema (id int);
create function public.funcao_de_outro_sistema() returns int language sql as $$ select 1 $$;

-- Ajudantes de teste
create schema tst;
grant usage on schema tst to anon, authenticated;
create function tst.como(u uuid, r text default 'authenticated') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(u::text, ''), false);
  execute format('set role %I', r);
end $$;
create function tst.igual(obtido anyelement, esperado anyelement, msg text) returns void language plpgsql as $$
begin
  if obtido is distinct from esperado then
    raise exception 'FALHOU: % (obtido %, esperado %)', msg, obtido, esperado;
  end if;
  raise notice 'ok: %', msg;
end $$;
create function tst.falha(comando text, trecho text, msg text) returns void language plpgsql as $$
begin
  begin
    execute comando;
  exception when others then
    if position(lower(trecho) in lower(sqlerrm)) > 0 then
      raise notice 'ok: %', msg; return;
    end if;
    raise exception 'FALHOU: % (erro inesperado: %)', msg, sqlerrm;
  end;
  raise exception 'FALHOU: % (deveria dar erro)', msg;
end $$;
grant execute on all functions in schema tst to anon, authenticated;
