#!/usr/bin/env bash
# Junta as migrations num arquivo só, para colar no SQL Editor do Supabase.
set -euo pipefail
cd "$(dirname "$0")/.."
{ echo "-- Depósito Fácil · instalação completa (gerado por scripts/gerar-instalar.sh — não edite à mão)"; echo "begin;"
  for m in supabase/migrations/*.sql; do echo; echo "-- ===== $m ====="; cat "$m"; done
  echo; echo "commit;"; } > supabase/instalar.sql
echo "supabase/instalar.sql gerado ($(wc -l < supabase/instalar.sql) linhas)"
