#!/usr/bin/env bash
# Sobe um Postgres temporário, aplica o stub do Supabase + migrations e roda cada tests/sql/*.test.sql num banco limpo.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
BIN="${PG_BIN:-/usr/lib/postgresql/16/bin}"
TMP="$(mktemp -d)"; chmod 777 "$TMP"
PORTA="${PG_PORT:-55432}"
como_pg() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
como_pg "$BIN/initdb" -D "$TMP/data" -A trust -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null
como_pg "$BIN/pg_ctl" -D "$TMP/data" -o "-p $PORTA -k $TMP -c timezone=UTC" -l "$TMP/log" -w start >/dev/null
trap 'como_pg "$BIN/pg_ctl" -D "$TMP/data" -m immediate stop >/dev/null 2>&1; rm -rf "$TMP"' EXIT
PSQL=(psql -h "$TMP" -p "$PORTA" -U postgres -v ON_ERROR_STOP=1 -q -X)
falhas=0
for t in "$RAIZ"/tests/sql/*.test.sql; do
  nome="$(basename "$t")"
  "${PSQL[@]}" -d postgres -q -c "set client_min_messages=warning" -c "drop database if exists t" -c "create database t" >/dev/null
  if out=$("${PSQL[@]}" -d t -f "$RAIZ/tests/sql/stub_auth.sql" $(for m in "$RAIZ"/supabase/migrations/*.sql; do echo "-f $m"; done) -f "$t" 2>&1); then
    echo "PASS $nome ($(grep -c 'ok:' <<<"$out") verificações)"
  else
    echo "FAIL $nome"; grep -E "ERROR|FALHOU|No such" <<<"$out" | head -5; falhas=$((falhas+1))
  fi
done
[ "$falhas" = 0 ] && echo "SQL: tudo passou" || { echo "SQL: $falhas arquivo(s) falharam"; exit 1; }
