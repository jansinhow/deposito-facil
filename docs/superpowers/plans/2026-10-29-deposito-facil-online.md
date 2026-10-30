# Depósito Fácil Online — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar o protótipo em sistema real multi-depósito com login, dados no Supabase, tempo real e mapa dos entregadores, publicado na Vercel.

**Architecture:** Site estático (Vite, JavaScript puro em módulos) que fala direto com o Supabase. Toda regra que mexe em mais de uma tabela (concluir entrega, receber fiado, carga do fornecedor, pedido público) é uma função SQL `security definer` chamada por RPC, para ser atômica e não depender do navegador. Segurança por RLS: toda tabela tem `deposito_id` e a política exige que o usuário seja membro daquele depósito.

**Tech Stack:** Vite 5, @supabase/supabase-js 2, Leaflet 1.9 + tiles OpenStreetMap, Vitest (regras puras), Postgres 16 local + stub de `auth` (testes SQL), Vercel.

**Spec:** `docs/superpowers/specs/2026-10-29-deposito-facil.md`

## Global Constraints

- Nenhuma chave secreta no front: só `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` (arquivo `.env`, fora do git; `.env.example` no git).
- Todo texto da interface em português do Brasil; dinheiro com `toLocaleString('pt-BR', {style:'currency', currency:'BRL'})`; fuso `America/Sao_Paulo` para "dia" de caixa.
- Papéis exatos: `dono`, `atendente`, `entregador`. Situações exatas: `novo`, `rota`, `entregue`, `cancelado`. Formas exatas: `pix`, `dinheiro`, `cartao`, `fiado`, `gasdopovo`. Canais: `telefone`, `whatsapp`, `balcao`, `link`.
- Gás do Povo: só 1 unidade do produto de código `P13` por pedido; código do vale obrigatório para concluir.
- Localização: envio no máximo a cada 20 s, só com expediente ligado; armazenar lat, lng, precisão (m) e horário.
- Visual: reaproveitar tokens, fontes (Barlow / Barlow Condensed) e componentes de `docs/prototipo.html`; tema claro e escuro; funcionar em 390 px sem rolagem lateral. Usar a skill `impeccable` na revisão visual.
- Migrations SQL idempotentes o bastante para colar uma vez no SQL Editor: um único arquivo gerado `supabase/instalar.sql` concatena as migrations.

## Review Focus

1. **Pedido público com dados maliciosos ou em massa** — preço vem sempre da tabela `produtos` (nunca do navegador), quantidade 1..20 por item, máx. 5 pedidos abertos por telefone; senão erro claro.
2. **Dois entregadores pegando o mesmo pedido ao mesmo tempo** — só o primeiro consegue; o segundo recebe "Esse pedido já saiu com outro entregador".
3. **Entregador tentando ver/alterar dado de outro depósito ou ações de dono** (lançar saída, mudar preço) — RLS bloqueia.
4. **Caixa perto da meia-noite** — entrega às 23:30 de Brasília conta no dia certo, não no dia UTC.
5. **GPS negado ou sem sinal** — app do entregador continua funcionando para entregas; mostra "Localização desligada" e o mapa do dono mostra "sem sinal há X min".

---

## Estrutura de arquivos

```
supabase/migrations/0001_tabelas.sql    tabelas, índices, auth stub-friendly
supabase/migrations/0002_seguranca.sql  RLS + helpers (eh_membro, papel_em)
supabase/migrations/0003_funcoes.sql    RPCs de negócio
supabase/migrations/0004_realtime.sql   publicação realtime
supabase/instalar.sql                   gerado (concatena 0001..0004)
supabase/seed_exemplo.sql               dados de exemplo opcionais
tests/sql/stub_auth.sql                 schema auth + roles anon/authenticated para Postgres local
tests/sql/*.test.sql                    testes SQL (falham com RAISE)
scripts/test-sql.sh                     sobe Postgres temporário e roda os testes
src/lib/regras.js                       regras puras (portadas do protótipo)
src/lib/regras.test.js
src/lib/supabase.js                     cliente
src/lib/dados.js                        leitura/escrita e assinaturas realtime
src/lib/rastreio.js                     expediente + watchPosition com throttle
src/lib/rastreio.test.js
src/ui/*.js                             telas (balcao, entregador, cliente, mapa, login, equipe)
src/estilo.css                          tokens/componentes vindos do protótipo
index.html, vite.config.js, vercel.json, package.json, .env.example
CLAUDE.md                               briefing para continuar no Claude Code
```

---

### Task 1: Esquema, segurança e testes SQL

**Files:** Create `supabase/migrations/0001_tabelas.sql`, `0002_seguranca.sql`, `tests/sql/stub_auth.sql`, `tests/sql/seguranca.test.sql`, `scripts/test-sql.sh`

**Interfaces — Produces:**
- Tabelas: `depositos(id uuid, nome, slug unique, vale_valor numeric default 105, codigo_convite text unique)`, `membros(deposito_id, user_id, papel, nome, expediente_ativo bool default false)`, `produtos(id, deposito_id, codigo, nome, preco, custo, cheios int, vazios int, minimo int, ciclo_dias int)`, `clientes(id, deposito_id, nome, telefone, endereco, bairro, obs, avisos jsonb default '{}')` unique `(deposito_id, telefone_digitos)`, `pedidos(id, deposito_id, numero int, cliente_id, canal, status, entregador_id uuid null, pagamento, pago bool, troca bool, obs, vale_codigo, vale_status text null ('pendente'|'repassado'), recolheu int, token_publico uuid, criado_em, despachado_em, entregue_em, pago_em)` unique `(deposito_id, numero)`, `pedido_itens(pedido_id, produto_id, qtd int check 1..20, preco)`, `movimentos(id, deposito_id, tipo ('entrada'|'saida'), forma, valor >0, descricao, categoria, criado_em, criado_por)`, `acertos(deposito_id, entregador_id, dia date, valor, esperado, criado_em)` unique `(deposito_id, entregador_id, dia)`, `localizacoes(id bigserial, deposito_id, entregador_id, lat, lng, precisao, criado_em)`.
- `eh_membro(dep uuid) returns bool`, `papel_em(dep uuid) returns text` (stable, security definer).
- `dia_local(ts timestamptz) returns date` = `(ts at time zone 'America/Sao_Paulo')::date`.

- [ ] **Step 1:** Escrever `stub_auth.sql` (schema `auth` com `users(id)`, `auth.uid()` lendo `current_setting('request.jwt.claim.sub', true)::uuid`, roles `anon` e `authenticated`) e `seguranca.test.sql` com asserts: membro do depósito A não lê pedidos do B; entregador não insere em `movimentos` nem faz `update produtos set preco`; `anon` não lê nenhuma tabela; `dia_local('2026-10-30 02:30+00')` = `2026-10-29`.
- [ ] **Step 2:** `scripts/test-sql.sh` → initdb em pasta temporária, carrega stub, migrations, roda cada `*.test.sql` com `ON_ERROR_STOP`. Rodar: falha (tabelas não existem).
- [ ] **Step 3:** Escrever 0001 e 0002. Políticas: SELECT para qualquer membro; INSERT/UPDATE em `produtos`, `movimentos`, `clientes` (cadastro e marca de aviso de recompra) só `dono`/`atendente`; UPDATE em `depositos` só `dono` (configuração de depósito só `dono`); entregador faz UPDATE em pedido só via RPC (sem política de update direta); `localizacoes` INSERT só do próprio `entregador_id = auth.uid()` com expediente ativo.
- [ ] **Step 4:** `scripts/test-sql.sh` → todos PASS.
- [ ] **Step 5:** Commit `feat(db): tabelas e RLS multi-depósito`.

### Task 2: Funções de negócio (RPC)

**Files:** Create `supabase/migrations/0003_funcoes.sql`, `0004_realtime.sql`, `tests/sql/funcoes.test.sql`; script gera `supabase/instalar.sql`

**Interfaces — Produces (todas `security definer`, conferem `papel_em`):**
- `criar_deposito(nome text) returns uuid` — cria depósito, membro `dono`, 3 produtos padrão (P13 110/84 min 15 ciclo 35; P45 430/345 min 4 ciclo 20; 20 L 14/7 min 20 ciclo 8), `codigo_convite` de 6 caracteres.
- `entrar_com_convite(codigo text, nome text) returns uuid` — vira `entregador`.
- `criar_pedido(dep uuid, cliente jsonb, itens jsonb, canal text, pagamento text, entregador uuid, obs text, vale text) returns pedidos` — upsert cliente por telefone, preços da tabela, numero = max+1 com lock.
- `criar_pedido_publico(slug text, cliente jsonb, itens jsonb, pagamento text, obs text, vale text) returns table(numero int, token uuid)` — `grant execute to anon`; aplica limites da Review Focus 1.
- `situacao_publica(token uuid) returns table(numero, status, entregador_nome, total)` — anon.
- `pegar_pedido(pedido uuid)` — `update ... where status='novo'`; se 0 linhas, erro `Esse pedido já saiu com outro entregador`.
- `atribuir_pedido(pedido uuid, entregador uuid)`, `cancelar_pedido(pedido uuid)`.
- `concluir_entrega(pedido uuid, forma text, vale text, recolheu bool)` — valida GP, baixa cheios, soma vazios, marca pago (exceto fiado).
- `receber_fiado(cliente uuid, forma text)`, `registrar_carga(produto uuid, qtd int, custo numeric, forma text)`, `marcar_vales_repassados(pedidos uuid[])`, `registrar_acerto(entregador uuid, dia date, valor numeric)`, `definir_expediente(ativo bool)`.

- [ ] **Step 1:** Testes em `funcoes.test.sql`: `concluir_entrega` com P13 cheios=10 → 9 e vazios+1; GP com 2 itens → erro contendo `1 botijão P13`; GP sem vale → erro; dois `pegar_pedido` seguidos → segundo erra com a mensagem exata; `criar_pedido_publico` ignora preço enviado e usa o da tabela; 6º pedido aberto do mesmo telefone → erro; `receber_fiado` zera aberto e cria movimento de entrada com o total.
- [ ] **Step 2:** Rodar → FAIL. **Step 3:** Implementar 0003/0004 (realtime em `pedidos`, `localizacoes`, `membros`). **Step 4:** Rodar → PASS. **Step 5:** Commit `feat(db): funções de negócio`.

### Task 3: Projeto Vite e regras puras

**Files:** Create `package.json`, `vite.config.js`, `vercel.json` (SPA rewrite para `/index.html`), `.env.example`, `.gitignore`, `src/lib/regras.js`, `src/lib/regras.test.js`

**Interfaces — Produces (`regras.js`):** `totalPedido(p)`, `caixaDoDia(pedidos, movimentos, dia)` → `{f:{dinheiro,pix,cartao,repasse}, fiado, nVales, entradas, saidas, saldo, gaveta}`, `acertoDe(pedidos, acertos, entregadorId, dia)`, `previsoesRecompra(clientes, pedidos, produtos, agora)` → `[{cliente, produto, ultima, ciclo, prevista, faltam}]`, `validaGasDoPovo(itens, produtos)` → `''|mensagem`, `mensagemRecompra(nomeDeposito, cliente, produto)`, `linkWhatsApp(tel, texto)`, `diaLocal(date)` (America/Sao_Paulo).

- [ ] **Step 1:** Testes portando os casos do protótipo: ciclo médio de compras em 1/1, 31/1, 2/3 = 30 dias; cliente com 1 compra usa `ciclo_dias` do produto; `diaLocal(new Date('2026-10-30T02:30:00Z'))` = `'2026-10-29'`; `linkWhatsApp('(21) 98811-2040','oi')` = `https://wa.me/5521988112040?text=oi`.
- [ ] **Step 2-4:** FAIL → implementar portando do protótipo → `npx vitest run` PASS. **Step 5:** Commit.

### Task 4: Login, criar depósito, equipe

**Files:** Create `src/lib/supabase.js`, `src/lib/dados.js`, `src/ui/login.js`, `src/ui/equipe.js`, `src/main.js`, `index.html`, `src/estilo.css`

**Interfaces — Produces:** `dados.js`: `sessao()`, `meuVinculo()` → `{deposito, papel}|null`, `carregarDeposito(depId)` → `{deposito, produtos, clientes, pedidos(últimos 60 dias com itens), movimentos(60 dias), acertos, membros}`, `assinar(depId, onMudanca)` → função de cancelar; `rpc(nome, args)` lança `Error` com a mensagem do banco.

- [ ] **Step 1:** Fluxo: sem sessão → tela entrar/criar conta (e-mail + senha). Logado sem vínculo → "Criar meu depósito" ou "Tenho um código de convite". Dono vê em Equipe o código e o link `/#/pedir/<slug>`.
- [ ] **Step 2:** Verificação: `npm run build` sem erro; teste manual descrito na Task 7.
- [ ] **Step 3:** Commit.

### Task 5: Telas do balcão, entregador e cliente sobre o Supabase

**Files:** Create `src/ui/balcao.js`, `src/ui/entregador.js`, `src/ui/cliente.js`, `src/ui/componentes.js`

**Interfaces — Consumes:** `regras.js` (Task 3), `dados.js` (Task 4), RPCs (Task 2).

- [ ] **Step 1:** Portar as telas do protótipo trocando cada mutação local pela RPC correspondente; após cada RPC e a cada evento realtime, recarregar e redesenhar a tela atual. Entregador só vê balcão se papel ≠ `entregador`. Rota pública `/#/pedir/<slug>` e `/#/acompanhar/<token>` sem login.
- [ ] **Step 2:** `npm run build` OK; verificação de interface na Task 7. **Step 3:** Commit.

### Task 6: Rastreio e mapa

**Files:** Create `src/lib/rastreio.js`, `src/lib/rastreio.test.js`, `src/ui/mapa.js`

**Interfaces — Produces:** `criarRastreador({enviar, agora, intervaloMs=20000})` → `{iniciar(), parar(), aoPosicao(pos)}`; `aoPosicao` chama `enviar` só se passou ≥ `intervaloMs` desde o último envio. Leaflet via npm.

- [ ] **Step 1:** Testes: 3 posições em 0 s, 5 s, 21 s → `enviar` chamado 2 vezes; após `parar()`, nenhuma chamada; erro de permissão chama `onErro('Localização desligada')`.
- [ ] **Step 2-4:** FAIL → implementar (`navigator.geolocation.watchPosition` com `enableHighAccuracy`, Wake Lock quando disponível) → PASS.
- [ ] **Step 5:** `mapa.js`: aba "Mapa" no balcão; marcador por entregador com nome e "há X min"; linha do trajeto do dia; centraliza em Itaboraí (-22.744, -42.859) sem posições; atualiza por realtime em `localizacoes`.
- [ ] **Step 6:** Commit.

### Task 7: Verificação ponta a ponta, briefing e entrega

**Files:** Create `CLAUDE.md`, `README.md` (passo a passo Supabase + Vercel em português)

- [ ] **Step 1:** Com o Supabase do usuário: aplicar `instalar.sql`; rodar o site local com Playwright: criar conta dono → criar depósito → pedido pelo link público → entregador entra com convite, liga expediente (geolocalização simulada), pega e conclui → balcão vê caixa, estoque, acerto e o ponto no mapa atualizando sem recarregar.
- [ ] **Step 2:** Revisão visual com a skill `impeccable` em 390 px e 1280 px, claro e escuro.
- [ ] **Step 3:** `CLAUDE.md` com decisões, comandos (`npm run dev`, `npm test`, `scripts/test-sql.sh`) e próximos passos (app Android/iPhone com Capacitor para rastreio em segundo plano).
- [ ] **Step 4:** Push para o repositório do usuário; instruções de Import na Vercel com as duas variáveis de ambiente.
