#!/usr/bin/env sh
set -eu

echo "Aplicando migrações Prisma no PostgreSQL..."
prisma migrate deploy --schema=./prisma/schema.prisma

if [ "${RUN_SEED:-true}" = "true" ]; then
  echo "Executando seed idempotente..."
  python -m app.seed
fi

echo "Iniciando servidor FastAPI (Uvicorn)..."
exec uvicorn app.main:app --host 0.0.0.0 --port 8000
