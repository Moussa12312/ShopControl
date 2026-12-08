#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShopControl — Export complet serveur (HP -> Contabo) en une archive unique
# Contient : pg_dumpall (Control + toutes bases boutiques), volume uploads & .env.production
# Usage : sudo bash scripts/export-server-bundle.sh [chemin_archive.tar.gz]
# ==============================================================================

cd /opt/shopcontrol

STAMP=$(date +"%Y%m%d-%H%M%S")
OUT_ARCHIVE="${1:-/opt/shopcontrol-migration-${STAMP}.tar.gz}"
STAGE_DIR=$(mktemp -d "/tmp/shopcontrol-export-${STAMP}-XXXXXX")
trap 'rm -rf "$STAGE_DIR"' EXIT

if [ ! -f ".env.production" ]; then
  echo "[-] Erreur : .env.production introuvable dans /opt/shopcontrol." >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env.production
set +a

PG_USER="${POSTGRES_USER:-shopcontrol}"

echo "[1/4] Export complet PostgreSQL (shopcontrol_control + toutes les bases boutiques)..."
docker exec shopcontrol_postgres pg_dumpall -U "$PG_USER" --clean --if-exists > "$STAGE_DIR/all-databases.sql"

echo "[2/4] Export du volume médias (shopcontrol_uploads)..."
docker run --rm -v shopcontrol_uploads:/data:ro -v "$STAGE_DIR":/out alpine \
  tar -czf /out/uploads.tar.gz -C /data .

echo "[3/4] Copie sécurisée de la configuration (.env.production)..."
cp .env.production "$STAGE_DIR/.env.production"
chmod 600 "$STAGE_DIR/.env.production"

echo "[4/4] Création de l'archive finale chiffrable + checksum SHA-256..."
tar -czf "$OUT_ARCHIVE" -C "$STAGE_DIR" all-databases.sql uploads.tar.gz .env.production
chmod 600 "$OUT_ARCHIVE"
sha256sum "$OUT_ARCHIVE" > "${OUT_ARCHIVE}.sha256"

echo "===================================================================="
echo "✅ Export terminé !"
echo "   Archive  : $OUT_ARCHIVE"
echo "   Checksum : ${OUT_ARCHIVE}.sha256"
echo ""
echo "Prochaine étape sur HP Server :"
echo "  scp $OUT_ARCHIVE ${OUT_ARCHIVE}.sha256 root@IP_CONTABO:/opt/"
echo "Puis sur le nouveau VPS Contabo :"
echo "  cd /opt/shopcontrol && sudo bash scripts/import-server-bundle.sh /opt/$(basename "$OUT_ARCHIVE")"
echo "===================================================================="
