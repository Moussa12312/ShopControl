#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShopControl — Import complet serveur sur nouveau VPS Contabo
# Restaure : .env.production, PostgreSQL (toutes bases), volume uploads, et démarre l'app
# Usage : cd /opt/shopcontrol && sudo bash scripts/import-server-bundle.sh /opt/shopcontrol-migration-XXX.tar.gz
# ==============================================================================

if [ "$#" -lt 1 ]; then
  echo "Usage : $0 <chemin/vers/shopcontrol-migration-XXX.tar.gz>" >&2
  exit 1
fi

ARCHIVE_PATH="$(realpath "$1")"
if [ ! -f "$ARCHIVE_PATH" ]; then
  echo "[-] Archive introuvable : $ARCHIVE_PATH" >&2
  exit 1
fi

if [ -f "${ARCHIVE_PATH}.sha256" ]; then
  echo "[0/5] Vérification de l'intégrité SHA-256..."
  (cd "$(dirname "$ARCHIVE_PATH")" && sha256sum -c "$(basename "${ARCHIVE_PATH}.sha256")")
fi

cd /opt/shopcontrol
STAGE_DIR=$(mktemp -d "/tmp/shopcontrol-import-XXXXXX")
trap 'rm -rf "$STAGE_DIR"' EXIT

echo "[1/5] Extraction de l'archive..."
tar -xzf "$ARCHIVE_PATH" -C "$STAGE_DIR"

if [ ! -f "$STAGE_DIR/.env.production" ] || [ ! -f "$STAGE_DIR/all-databases.sql" ]; then
  echo "[-] Archive invalide : fichiers requis manquants." >&2
  exit 1
fi

cp "$STAGE_DIR/.env.production" /opt/shopcontrol/.env.production
chmod 600 /opt/shopcontrol/.env.production

set -a
# shellcheck disable=SC1091
source /opt/shopcontrol/.env.production
set +a
PG_USER="${POSTGRES_USER:-shopcontrol}"

echo "[2/5] Démarrage de PostgreSQL et Redis..."
docker compose -f docker-compose.contabo.yml up -d shopcontrol_postgres shopcontrol_redis

echo "Attente de PostgreSQL..."
for i in $(seq 1 30); do
  if docker exec shopcontrol_postgres pg_isready -U "$PG_USER" >/dev/null 2>&1; then
    break
  fi
  sleep 2
done

echo "[3/5] Restauration de toutes les bases PostgreSQL (control + boutiques)..."
docker exec -i shopcontrol_postgres psql -U "$PG_USER" -d postgres < "$STAGE_DIR/all-databases.sql"

echo "[4/5] Restauration du volume médias (logos & photos produits)..."
docker volume create shopcontrol_uploads >/dev/null 2>&1 || true
docker run --rm -v shopcontrol_uploads:/data -v "$STAGE_DIR":/in alpine \
  sh -c "rm -rf /data/* && tar -xzf /in/uploads.tar.gz -C /data"

echo "[5/5] Build et lancement de ShopControl sur Contabo..."
docker compose -f docker-compose.contabo.yml up -d --build shopcontrol_app

for i in $(seq 1 30); do
  if curl -sf -o /dev/null http://127.0.0.1:3200/api/v1/health 2>/dev/null; then
    echo "✅ Migration et démarrage réussis sur Contabo (port 127.0.0.1:3200) !"
    break
  fi
  sleep 2
done

docker compose -f docker-compose.contabo.yml ps
