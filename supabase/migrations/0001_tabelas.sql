-- Depósito Fácil · 0001 · tabelas
-- Cada linha pertence a um depósito (deposito_id). A segurança fica em 0002.

create table if not exists public.depositos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) between 2 and 80),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  vale_valor numeric(10,2) not null default 105 check (vale_valor >= 0),
  criado_em timestamptz not null default now()
);

-- Código de convite fica separado: só o dono enxerga (RLS em 0002)
create table if not exists public.convites (
  deposito_id uuid primary key references public.depositos on delete cascade,
  codigo text not null unique,
  criado_em timestamptz not null default now()
);
-- Atualização de instalações antigas: o código ficava em depositos.codigo_convite
do $$ begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'depositos' and column_name = 'codigo_convite') then
    insert into public.convites(deposito_id, codigo) select id, codigo_convite from public.depositos on conflict do nothing;
    alter table public.depositos drop column codigo_convite;
  end if;
end $$;

create table if not exists public.membros (
  deposito_id uuid not null references public.depositos on delete cascade,
  user_id uuid not null unique references auth.users on delete cascade,
  papel text not null check (papel in ('dono','atendente','entregador')),
  nome text not null check (length(trim(nome)) between 1 and 60),
  expediente_ativo boolean not null default false,
  criado_em timestamptz not null default now(),
  primary key (deposito_id, user_id)
);

create table if not exists public.produtos (
  id uuid primary key default gen_random_uuid(),
  deposito_id uuid not null references public.depositos on delete cascade,
  codigo text not null,
  nome text not null,
  preco numeric(10,2) not null check (preco >= 0),
  custo numeric(10,2) not null default 0 check (custo >= 0),
  cheios int not null default 0 check (cheios >= 0),
  vazios int not null default 0 check (vazios >= 0),
  minimo int not null default 0 check (minimo >= 0),
  ciclo_dias int not null default 30 check (ciclo_dias > 0),
  ordem int not null default 0,
  unique (deposito_id, codigo)
);

create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  deposito_id uuid not null references public.depositos on delete cascade,
  nome text not null check (length(trim(nome)) between 1 and 80),
  telefone text not null default '',
  telefone_digitos text generated always as (nullif(regexp_replace(telefone, '\D', '', 'g'), '')) stored,
  endereco text not null default '',
  bairro text not null default '',
  obs text not null default '',
  avisos jsonb not null default '{}'::jsonb,
  criado_em timestamptz not null default now(),
  unique (deposito_id, telefone_digitos)
);

create table if not exists public.pedidos (
  id uuid primary key default gen_random_uuid(),
  deposito_id uuid not null references public.depositos on delete cascade,
  numero int not null,
  cliente_id uuid not null references public.clientes on delete restrict,
  canal text not null check (canal in ('telefone','whatsapp','balcao','link')),
  status text not null default 'novo' check (status in ('novo','rota','entregue','cancelado')),
  entregador_id uuid references auth.users on delete set null,
  pagamento text not null check (pagamento in ('pix','dinheiro','cartao','fiado','gasdopovo')),
  pago boolean not null default false,
  troca boolean not null default true,
  obs text not null default '',
  vale_codigo text,
  vale_status text check (vale_status in ('pendente','repassado')),
  recolheu int not null default 0,
  token_publico uuid not null default gen_random_uuid() unique,
  criado_em timestamptz not null default now(),
  despachado_em timestamptz,
  entregue_em timestamptz,
  pago_em timestamptz,
  unique (deposito_id, numero)
);
create index if not exists pedidos_dep_criado on public.pedidos (deposito_id, criado_em desc);

create table if not exists public.pedido_itens (
  id bigserial primary key,
  pedido_id uuid not null references public.pedidos on delete cascade,
  deposito_id uuid not null references public.depositos on delete cascade,
  produto_id uuid not null references public.produtos on delete restrict,
  qtd int not null check (qtd between 1 and 20),
  preco numeric(10,2) not null check (preco >= 0)
);
create index if not exists itens_pedido on public.pedido_itens (pedido_id);

create table if not exists public.movimentos (
  id uuid primary key default gen_random_uuid(),
  deposito_id uuid not null references public.depositos on delete cascade,
  tipo text not null check (tipo in ('entrada','saida')),
  forma text not null check (forma in ('dinheiro','pix','cartao','repasse')),
  valor numeric(10,2) not null check (valor > 0),
  descricao text not null,
  categoria text not null default 'Outros',
  criado_em timestamptz not null default now(),
  criado_por uuid default auth.uid()
);
create index if not exists movimentos_dep_criado on public.movimentos (deposito_id, criado_em desc);

create table if not exists public.acertos (
  deposito_id uuid not null references public.depositos on delete cascade,
  entregador_id uuid not null references auth.users on delete cascade,
  dia date not null,
  valor numeric(10,2) not null check (valor >= 0),
  esperado numeric(10,2) not null,
  criado_em timestamptz not null default now(),
  primary key (deposito_id, entregador_id, dia)
);

create table if not exists public.localizacoes (
  id bigserial primary key,
  deposito_id uuid not null references public.depositos on delete cascade,
  entregador_id uuid not null references auth.users on delete cascade,
  lat double precision not null check (lat between -90 and 90),
  lng double precision not null check (lng between -180 and 180),
  precisao real,
  criado_em timestamptz not null default now()
);
create index if not exists loc_dep_ent_criado on public.localizacoes (deposito_id, entregador_id, criado_em desc);

-- Dia do caixa sempre no horário de Brasília
create or replace function public.dia_local(ts timestamptz) returns date
language sql immutable as $$ select (ts at time zone 'America/Sao_Paulo')::date $$;
