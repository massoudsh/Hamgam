#!/usr/bin/env bash
# Run docker compose from the repository root regardless of the caller's cwd.
# Usage: scripts/docker-stack.sh up -d --build
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/docker-compose.yml"

if [[ ! -f "$COMPOSE_FILE" ]]; then
  echo "docker-compose.yml not found at $COMPOSE_FILE" >&2
  exit 1
fi

# Older Docker SDKs only ship the hyphenated binary.
if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "Docker Compose is not installed or not on PATH." >&2
  exit 1
fi

cd "$ROOT"

# Make the first start work even if .env was never created.
if [[ ! -f "$ROOT/.env" && -f "$ROOT/.env.docker.example" ]]; then
  cp "$ROOT/.env.docker.example" "$ROOT/.env"
  echo "Created .env from .env.docker.example (set POSTGRES_PASSWORD before production use)." >&2
fi

exec "${COMPOSE[@]}" -f "$COMPOSE_FILE" --project-directory "$ROOT" "$@"
