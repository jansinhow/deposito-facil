# Depósito Fácil

Pedidos, entregas, caixa, estoque, fiado, Gás do Povo, recompra e mapa dos entregadores para depósitos de gás e água.

## Colocar no ar (uma vez)

### 1. Banco de dados (Supabase)
1. No painel do Supabase, abra **SQL Editor → New query**.
2. Cole todo o conteúdo de `supabase/instalar.sql` e clique em **Run**. Deve aparecer *Success*. (Pode rodar de novo sem problema quando houver versão nova.)
3. Em **Authentication → URL Configuration**, coloque em **Site URL** o endereço do site na Vercel (ex.: `https://deposito-facil.vercel.app`).
4. Opcional, para testar mais rápido: em **Authentication → Sign In / Providers → Email**, desligue **Confirm email**. Com ele ligado, cada pessoa precisa clicar no link do e-mail antes de entrar.

### 2. Site (Vercel)
1. Na Vercel: **Add New → Project → Import** este repositório do GitHub.
2. Framework: **Vite** (detecta sozinho). Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = `https://SEU-PROJETO.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = a publishable key (`sb_publishable_...`) ou a anon key
3. **Deploy**.

### 3. Primeiro uso
1. Abra o site, **Criar conta**, depois **Criar meu depósito**.
2. Na aba **Equipe** estão o código de convite (para entregadores) e o link de pedidos para clientes.

## Para quem programa
```
npm install
cp .env.example .env   # preencha
npm run dev
npm test               # regras e rastreio
scripts/test-sql.sh    # banco (Postgres 16 local)
```
