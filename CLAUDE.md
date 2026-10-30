# Depósito Fácil — briefing para o Claude Code

Sistema de gestão para depósitos de gás (GLP) e água mineral. Começou em Itaboraí (RJ). Dono do projeto: Jansen.
Fale em português do Brasil com o usuário. Ele não é programador: explique decisões em linguagem simples.

## Onde está cada coisa
- `docs/superpowers/specs/2026-10-29-deposito-facil.md` — o que o sistema faz (fonte da verdade).
- `docs/superpowers/plans/2026-10-29-deposito-facil-online.md` — plano que gerou esta versão.
- `docs/prototipo.html` — protótipo original (visual e regras de referência).
- `supabase/migrations/` — banco (tabelas, RLS, funções, tempo real). `supabase/instalar.sql` é gerado.
- `src/lib/` — regras puras (`regras.js`), acesso ao Supabase (`dados.js`), rastreio GPS (`rastreio.js`).
- `src/ui/` — telas: `balcao.js` (dono/atendente), `entregador.js`, `cliente.js` (link público), `mapa.js`, `equipe.js`, `login.js`.

## Decisões que não devem ser desfeitas sem conversar
- Multi-depósito: toda tabela tem `deposito_id`; RLS exige ser membro. Papéis: `dono`, `atendente`, `entregador`.
- Qualquer mudança que mexe em mais de uma tabela (entrega, fiado, carga, vales, pedido) é função SQL `security definer` (RPC), nunca várias chamadas do navegador.
- Preço sempre vem da tabela `produtos`, nunca do navegador.
- Gás do Povo: 1 P13 por pedido, código do vale obrigatório.
- Dia do caixa = horário de Brasília (`dia_local()` no banco, `diaLocal()` no JS).
- Localização só com expediente ligado, no máximo a cada 20 s (LGPD).
- Front só usa a publishable key. Nunca colocar service_role/secret no código.

## Comandos
- `npm run dev` — roda local (precisa de `.env`, veja `.env.example`).
- `npm test` — testes das regras e do rastreio (Vitest).
- `scripts/test-sql.sh` — testes do banco num Postgres local temporário (precisa de Postgres 16 instalado).
- `scripts/gerar-instalar.sh` — regenera `supabase/instalar.sql` depois de mudar uma migration.
- Mudou o banco? Crie uma nova migration `000N_*.sql`, com teste em `tests/sql/`, e regenere o instalador.

## Próximos passos combinados
1. App Android/iPhone (Capacitor) para rastrear com a tela bloqueada.
2. Domínio próprio.
3. Possíveis: geocodificar endereços dos clientes e mostrar destino no mapa; relatórios mensais; nota fiscal.
