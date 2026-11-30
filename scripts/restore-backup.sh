#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShopControl — Restauration d'une sauvegarde PostgreSQL
# Usage: ./scripts/restore-backup.sh <sauvegarde.sql.gz|sauvegarde.sql> [nom_base_cible]
# ==============================================================================

if [ "$#" -lt 1 ]; then
  echo "Usage : $0 <fichier_sauvegarde.sql.gz|sql> [nom_de_base_cible]"
  echo "Exemple : $0 backups/shopcontrol_control-2026-11-28.sql.gz shopcontrol_control"
  exit 1
fi

BACKUP_FILE="$1"
TARGET_DB="${2:-}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "[-] Erreur : le fichier de sauvegarde '$BACKUP_FILE' n'existe pas." >&2
  exit 1
fi

# Charger les variables depuis .env.production ou .env
ENV_FILE=".env.production"
if [ ! -f "$ENV_FILE" ]; then
  ENV_FILE=".env"
fi

if [ -f "$ENV_FILE" ]; then
  echo "[+] Chargement de la configuration depuis $ENV_FILE..."
  # Exporte les variables utiles en ignorant les commentaires
  set -a
  # shellcheck disable=SC1090
  source <(grep -E '^(POSTGRES_|DATABASE_)' "$ENV_FILE" | grep -v '^#')
  set +a
fi

PG_HOST="${POSTGRES_HOST:-localhost}"
PG_PORT="${POSTGRES_PORT:-5432}"
PG_USER="${POSTGRES_USER:-shopcontrol}"
PG_PASS="${POSTGRES_PASSWORD:-}"

# Si la base cible n'est pas précisée, tenter de la deviner depuis le nom de fichier
if [ -z "$TARGET_DB" ]; then
  BASENAME=$(basename "$BACKUP_FILE")
  TARGET_DB=$(echo "$BASENAME" | sed -E 's/-[0-9]{4}-[0-9]{2}-[0-9]{2}.*//')
  echo "[i] Base cible déduite du nom de fichier : '$TARGET_DB'"
fi

if [ -z "$TARGET_DB" ]; then
  echo "[-] Impossible de déterminer la base cible. Veuillez la spécifier en 2ème argument." >&2
  exit 1
fi

if ! command -v psql >/dev/null 2>&1; then
  echo "[-] Commande 'psql' introuvable. Installez postgresql-client." >&2
  exit 1
fi

echo "===================================================================="
echo "  AVERTISSEMENT RESTAURATION SHOPCONTROL"
echo "  Fichier : $BACKUP_FILE"
echo "  Base cible : $TARGET_DB sur $PG_HOST:$PG_PORT"
echo "  Utilisateur : $PG_USER"
echo "===================================================================="

# Demander confirmation si interactif
if [ -t 0 ]; then
  read -r -p "Confirmez-vous l'écrasement/restauration de la base '$TARGET_DB' ? (oui/non) : " CONFIRM
  if [ "$CONFIRM" != "oui" ]; then
    echo "Restauration annulée."
    exit 0
  fi
fi

echo "[+] Démarrage de la restauration..."
START_TIME=$(date +%s)

export PGPASSWORD="$PG_PASS"

# Créer la base de données si elle n'existe pas encore
psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -tc "SELECT 1 FROM pg_database WHERE datname = '$TARGET_DB'" | grep -q 1 || \
psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$TARGET_DB\";"

# Restauration avec décompression automatique si fichier .gz
if [[ "$BACKUP_FILE" =~ \.gz$ ]]; then
  if ! command -v gzip >/dev/null 2>&1; then
    echo "[-] Commande 'gzip' introuvable pour décompresser l'archive." >&2
    exit 1
  fi
  gzip -dc "$BACKUP_FILE" | psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d "$TARGET_DB" --single-transaction --set ON_ERROR_STOP=on
else
  psql -h "$PG_HOST" -p "$PG_PORT" -U "$PG_USER" -d "$TARGET_DB" --single-transaction --set ON_ERROR_STOP=on -f "$BACKUP_FILE"
fi

END_TIME=$(date +%s)
DURATION=$((END_TIME - START_TIME))

echo "[+] Restauration de '$TARGET_DB' terminée avec succès en ${DURATION}s !"
