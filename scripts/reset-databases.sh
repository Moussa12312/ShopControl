#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShopControl — Réinitialisation complète à blanc (bases vides + Super Admin)
# Usage : bash scripts/reset-databases.sh [--yes]
# ATTENTION : Supprime TOUTES les boutiques, ventes, produits, utilisateurs
#             (sauf le Super Admin initial recréé au redémarrage), Redis et uploads.
# ==============================================================================

FORCE="${1:-}"
COMPOSE_FILE="docker-compose.contabo.yml"
ENV_FILE=".env.production"

if [ ! -f "$ENV_FILE" ]; then
  echo "[-] Erreur : $ENV_FILE introuvable dans $(pwd)." >&2
  exit 1
fi

if [ ! -f "$COMPOSE_FILE" ]; then
  echo "[-] Erreur : $COMPOSE_FILE introuvable dans $(pwd)." >&2
  exit 1
fi

read_env_var() {
  local key="$1"
  local fallback="${2:-}"
  local val
  val=$(grep -E "^${key}=" "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '\r' || true)
  if [ -n "$val" ]; then
    printf '%s' "$val"
  else
    printf '%s' "$fallback"
  fi
}

PG_USER="$(read_env_var POSTGRES_USER shopcontrol)"
PG_CONTROL_DB="$(read_env_var POSTGRES_CONTROL_DB shopcontrol_control)"
SHOP_DB_PREFIX="$(read_env_var SHOP_DB_PREFIX shopcontrol_shop_)"
REDIS_PASSWORD="$(read_env_var REDIS_PASSWORD)"

if [ "$FORCE" != "--yes" ] && [ "$FORCE" != "-y" ]; then
  echo "========================================================================"
  echo "  ATTENTION : RÉINITIALISATION TOTALE DES BASES DE DONNÉES SHOPCONTROL"
  echo "========================================================================"
  echo "Cette opération va SUPPRIMER DÉFINITIVEMENT :"
  echo "  - Toutes les bases boutiques (${SHOP_DB_PREFIX}*)"
  echo "  - La base Control Plane (${PG_CONTROL_DB})"
  echo "  - Le cache Redis et les fichiers téléversés (/app/apps/api/uploads)"
  echo ""
  echo "Au redémarrage, seul le Super Admin (.env.production) sera recréé."
  printf "Tapez EXACTEMENT 'VIDER' pour confirmer : "
  read -r CONFIRM
  if [ "$CONFIRM" != "VIDER" ]; then
    echo "[!] Annulé. Aucune donnée modifiée."
    exit 0
  fi
fi

COMPOSE_CMD="docker compose --env-file ${ENV_FILE} -f ${COMPOSE_FILE}"

echo "[1/5] Arrêt du conteneur applicatif (shopcontrol_app)..."
$COMPOSE_CMD stop shopcontrol_app || true

echo "[2/5] Vérification de PostgreSQL et Redis..."
$COMPOSE_CMD up -d shopcontrol_postgres shopcontrol_redis

for i in $(seq 1 30); do
  if docker exec shopcontrol_postgres pg_isready -U "$PG_USER" -d postgres >/dev/null 2>&1; then
    break
  fi
  sleep 1
done

echo "[3/5] Suppression des bases boutiques (${SHOP_DB_PREFIX}*) et recréation de ${PG_CONTROL_DB}..."
SHOP_DBS=$(docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -tAc \
  "SELECT datname FROM pg_database WHERE datname LIKE '${SHOP_DB_PREFIX}%';" | tr -d '\r')

for db in $SHOP_DBS; do
  if [ -n "$db" ]; then
    echo "  - Suppression de la base boutique : $db"
    docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 -c \
      "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid();" >/dev/null
    docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 -c \
      "DROP DATABASE IF EXISTS \"${db}\";"
  fi
done

echo "  - Recréation de la base Control Plane : ${PG_CONTROL_DB}"
docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${PG_CONTROL_DB}' AND pid <> pg_backend_pid();" >/dev/null
docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "DROP DATABASE IF EXISTS \"${PG_CONTROL_DB}\";"
docker exec shopcontrol_postgres psql -U "$PG_USER" -d postgres -v ON_ERROR_STOP=1 -c \
  "CREATE DATABASE \"${PG_CONTROL_DB}\" OWNER \"${PG_USER}\";"

echo "[4/5] Vidage du cache Redis et du dossier uploads..."
if [ -n "$REDIS_PASSWORD" ]; then
  docker exec -e REDISCLI_AUTH="$REDIS_PASSWORD" shopcontrol_redis redis-cli FLUSHALL >/dev/null || true
else
  docker exec shopcontrol_redis redis-cli FLUSHALL >/dev/null || true
fi

$COMPOSE_CMD run --rm --no-deps --entrypoint sh shopcontrol_app \
  -c "rm -rf /app/apps/api/uploads/* /app/apps/api/uploads/.[!.]* 2>/dev/null || true"

echo "[5/5] Redémarrage de shopcontrol_app (migration automatique + Super Admin vierge)..."
$COMPOSE_CMD up -d shopcontrol_app

for i in $(seq 1 45); do
  if curl -sf -o /dev/null http://127.0.0.1:3200/api/v1/health 2>/dev/null; then
    echo "✅ Bases réinitialisées à blanc et application prête (Super Admin uniquement)."
    exit 0
  fi
  sleep 2
done

echo "[!] L'application démarre encore. Vérifiez : $COMPOSE_CMD logs --tail=80 shopcontrol_app"
