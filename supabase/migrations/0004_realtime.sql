-- Depósito Fácil · 0004 · tempo real
-- O site escuta mudanças nestas tabelas (cada usuário só recebe o que a RLS deixa ver).
do $$
declare t text;
begin
  foreach t in array array['pedidos','produtos','clientes','movimentos','acertos','membros','localizacoes','depositos'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
