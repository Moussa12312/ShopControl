#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# ShopControl — Génération sécurisée des secrets de production
# Usage : ./scripts/generate-secrets.sh [domaine] [email_super_admin]
# ==============================================================================

ENV_FILE=".env.production"
ENV_EXAMPLE=".env.production.example"
DOMAIN_ARG="${1:-}"
ADMIN_EMAIL_ARG="${2:-}"
DOMAIN_ARG="${DOMAIN_ARG#https://}"
DOMAIN_ARG="${DOMAIN_ARG#http://}"
DOMAIN_ARG="${DOMAIN_ARG%/}"

if ! command -v openssl >/dev/null 2>&1; then
  echo "[-] Erreur : openssl est requis mais n'est pas installé." >&2
  exit 1
fi

echo "[+] Génération des secrets cryptographiques..."

# Deux secrets JWT d'au moins 64 caractères (96 caractères hexadécimaux)
JWT_ACCESS=$(openssl rand -hex 48)
JWT_REFRESH=$(openssl rand -hex 48)

# Clé TOTP de 64 caractères hexadécimaux (32 octets AES-256)
TOTP_KEY=$(openssl rand -hex 32)

# Mot de passe fort PostgreSQL (24 caractères alphanumériques sécurisés)
PG_PASS=$(openssl rand -base64 32 | tr -dc 'a-zA-Z0-9' | head -c 24)

# Mot de passe fort Redis (24 caractères hexadécimaux)
REDIS_PASS=$(openssl rand -hex 24)

# Mot de passe fort Super Admin initial (20 caractères alphanumériques + symboles sûrs pour sed/shell)
ADMIN_PASS=$(openssl rand -base64 32 | tr -dc 'a-zA-Z0-9!@#%^*_-' | head -c 20)

if [ -f "$ENV_FILE" ]; then
  BACKUP_FILE="${ENV_FILE}.backup.$(date +%Y%m%d%H%M%S)"
  echo "[!] Un fichier $ENV_FILE existe déjà. Sauvegarde vers $BACKUP_FILE..."
  cp "$ENV_FILE" "$BACKUP_FILE"
fi

# Préparer le fichier de production
if [ -f "$ENV_EXAMPLE" ]; then
  cp "$ENV_EXAMPLE" "$ENV_FILE"
else
  cat <<'EOF' > "$ENV_FILE"
NODE_ENV=production
DOMAIN=myshop.unisphere-ai.com

POSTGRES_HOST=shopcontrol_postgres
POSTGRES_PORT=5432
POSTGRES_USER=shopcontrol
POSTGRES_PASSWORD=CHANGE_ME_STRONG_POSTGRES_PASSWORD
POSTGRES_CONTROL_DB=shopcontrol_control

DATABASE_URL=postgresql://shopcontrol:CHANGE_ME_STRONG_POSTGRES_PASSWORD@shopcontrol_postgres:5432/shopcontrol_control?schema=public
POSTGRES_ADMIN_URL=postgresql://shopcontrol:CHANGE_ME_STRONG_POSTGRES_PASSWORD@shopcontrol_postgres:5432/postgres

SHOP_DB_PREFIX=shopcontrol_shop_
SHOP_DB_MAX_POOLED_CLIENTS=40
SHOP_DB_CONNECTION_LIMIT=3

REDIS_PASSWORD=CHANGE_ME_REDIS_PASSWORD
REDIS_URL=redis://:CHANGE_ME_REDIS_PASSWORD@shopcontrol_redis:6379

API_PORT=4000
API_URL=https://myshop.unisphere-ai.com
APP_URL=https://myshop.unisphere-ai.com
CORS_ORIGINS=https://myshop.unisphere-ai.com
NEXT_PUBLIC_API_URL=/api/v1

JWT_ACCESS_SECRET=CHANGE_ME_JWT_ACCESS_SECRET_MIN_64_CHARS
JWT_REFRESH_SECRET=CHANGE_ME_JWT_REFRESH_SECRET_MIN_64_CHARS
JWT_ACCESS_TTL_SECONDS=1800
SESSION_TTL_OWNER_HOURS=720
SESSION_TTL_AGENT_HOURS=720
SESSION_TTL_SUPER_ADMIN_HOURS=720
COOKIE_SECURE=true

TOTP_ENCRYPTION_KEY=CHANGE_ME_TOTP_KEY_64_HEX_CHARS

BOOTSTRAP_SUPER_ADMIN_EMAIL=admin@myshop.unisphere-ai.com
BOOTSTRAP_SUPER_ADMIN_PASSWORD=CHANGE_ME_SUPER_ADMIN_PASSWORD
BOOTSTRAP_SUPER_ADMIN_NAME=Super Admin ShopControl

SMTP_HOST=localhost
SMTP_PORT=1025
SMTP_FROM=no-reply@myshop.unisphere-ai.com

BACKUP_ENABLED=false
BACKUP_TELEGRAM_BOT_TOKEN=
BACKUP_TELEGRAM_CHAT_ID=
PG_DUMP_PATH=pg_dump
EOF
fi

# Personnalisation optionnelle du domaine et de l'email Super Admin
if [ -n "$DOMAIN_ARG" ]; then
  sed -i "s|^DOMAIN=.*|DOMAIN=${DOMAIN_ARG}|" "$ENV_FILE"
  sed -i "s|^API_URL=.*|API_URL=https://${DOMAIN_ARG}|" "$ENV_FILE"
  sed -i "s|^APP_URL=.*|APP_URL=https://${DOMAIN_ARG}|" "$ENV_FILE"
  sed -i "s|^CORS_ORIGINS=.*|CORS_ORIGINS=https://${DOMAIN_ARG}|" "$ENV_FILE"
  sed -i "s|^SMTP_FROM=.*|SMTP_FROM=no-reply@${DOMAIN_ARG}|" "$ENV_FILE"
fi

if [ -n "$ADMIN_EMAIL_ARG" ]; then
  sed -i "s|^BOOTSTRAP_SUPER_ADMIN_EMAIL=.*|BOOTSTRAP_SUPER_ADMIN_EMAIL=${ADMIN_EMAIL_ARG}|" "$ENV_FILE"
fi

# Remplacement des variables dans .env.production
sed -i "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=${PG_PASS}|" "$ENV_FILE"
sed -i "s|^REDIS_PASSWORD=.*|REDIS_PASSWORD=${REDIS_PASS}|" "$ENV_FILE"
sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=${JWT_ACCESS}|" "$ENV_FILE"
sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=${JWT_REFRESH}|" "$ENV_FILE"
sed -i "s|^TOTP_ENCRYPTION_KEY=.*|TOTP_ENCRYPTION_KEY=${TOTP_KEY}|" "$ENV_FILE"
sed -i "s|^BOOTSTRAP_SUPER_ADMIN_PASSWORD=.*|BOOTSTRAP_SUPER_ADMIN_PASSWORD=${ADMIN_PASS}|" "$ENV_FILE"

# Reconstruire les URLs PostgreSQL et Redis avec les noms de service Docker Contabo
sed -i "s|^DATABASE_URL=.*|DATABASE_URL=postgresql://shopcontrol:${PG_PASS}@shopcontrol_postgres:5432/shopcontrol_control?schema=public|" "$ENV_FILE"
sed -i "s|^POSTGRES_ADMIN_URL=.*|POSTGRES_ADMIN_URL=postgresql://shopcontrol:${PG_PASS}@shopcontrol_postgres:5432/postgres|" "$ENV_FILE"
sed -i "s|^REDIS_URL=.*|REDIS_URL=redis://:${REDIS_PASS}@shopcontrol_redis:6379|" "$ENV_FILE"

# Restriction stricte des permissions
chmod 600 "$ENV_FILE" 2>/dev/null || true

CONFIGURED_DOMAIN=$(grep -E '^DOMAIN=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)
CONFIGURED_ADMIN=$(grep -E '^BOOTSTRAP_SUPER_ADMIN_EMAIL=' "$ENV_FILE" | head -n1 | cut -d= -f2- || true)

echo "[+] $ENV_FILE généré avec succès avec des secrets aléatoires robustes !"
echo "[+] Domaine configuré : ${CONFIGURED_DOMAIN:-non défini}"
echo "[+] Super Admin       : ${CONFIGURED_ADMIN:-non défini}"
echo "[+] Permissions définies en chmod 600. Vérifiez votre mot de passe initial via : grep BOOTSTRAP_SUPER_ADMIN_PASSWORD $ENV_FILE"
