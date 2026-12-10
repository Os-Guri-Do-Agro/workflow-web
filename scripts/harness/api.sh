#!/usr/bin/env bash
# Sobe a API (build em dist/ de um diretorio) contra o Postgres local do harness.
# Uso: bash api.sh <dir-da-api> [porta]
# NUNCA carrega o .env de producao: DOTENV_CONFIG_PATH aponta para arquivo inexistente.
set -euo pipefail
DIR="$1"
PORT="${2:-3599}"
export NODE_ENV=development
export DOTENV_CONFIG_PATH="C:/nao-existe/.env"
# HARNESS_DB troca o banco (cada worktree/fase usa o seu no MESMO Postgres embutido).
export DATABASE_URL_IPV6_FAST_CONNECTION="postgresql://postgres:postgres@127.0.0.1:${PGPORT:-55432}/${HARNESS_DB:-wf}?sslmode=disable"
export DATABASE_URL_IPV4_POOL_CONNECTION="$DATABASE_URL_IPV6_FAST_CONNECTION"
export JWT_SECRET="harness-jwt-secret-local-only"
export ENCRYPTION_KEY="harnesskey-32-bytes-local-only!!"
export PORT
export SUPABASE_BUCKET_URL="${HARNESS_STORAGE_URL:-http://127.0.0.1:54329}"
export SUPABASE_SERVICE_ROLE_BUCKET_KEY="harness"
export TIMER_AUTO_STOP_ENABLED="false"
export FRONTEND_URL="${HARNESS_FRONT_URL:-http://localhost:5174}"
export PUBLIC_API_URL="http://127.0.0.1:$PORT"
export QR_PUBLIC_BASE_URL="http://127.0.0.1:$PORT"
# Caminho do harness no formato do Windows (C:/...) para o `--import` abaixo.
HARNESS_DIR="$(cd "$(dirname "$0")" && { pwd -W 2>/dev/null || pwd; })"
cd "$DIR"
# API_DIST: build de outro lugar (ex.: o rascunho de cada agente, feito com
# `npx tsc -p tsconfig.build.json --outDir <pasta>`), rodando com o diretório da
# API como raiz (caminhos por process.cwd()) e os node_modules dela. Assim vários
# builds convivem sem pasta de cópia dentro ou ao lado do repositório.
if [ -n "${API_DIST:-}" ]; then
  export NODE_PATH="$PWD/node_modules"
  # O NODE_PATH vale só para `require`; o gancho resolve os `import()` de pacote ESM.
  exec node --import "file:///${HARNESS_DIR#/}/esm-resolve.mjs" "$API_DIST/src/main.js"
fi
exec node dist/src/main.js
