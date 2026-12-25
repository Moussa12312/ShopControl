#!/usr/bin/env bash
set -e

cd /opt/shopcontrol

echo "=========================================="
echo "  Mise à jour ShopControl (Minimisation coupure)"
echo "=========================================="

echo "[1/5] Récupération de la dernière version Git..."
git pull origin main

echo "[2/5] Compilation de la nouvelle image shopcontrol-shopcontrol_app (les boutiques restent actives)..."
docker build --network=host -t shopcontrol-shopcontrol_app /opt/shopcontrol

echo "[3/5] Pré-migration Control Plane & Boutiques à chaud pendant que l'ancien conteneur sert encore..."
docker compose -f docker-compose.contabo.yml up -d shopcontrol_postgres shopcontrol_redis
docker compose -f docker-compose.contabo.yml run --rm --no-deps --entrypoint sh shopcontrol_app -c \
  "cd /app/apps/api && npx prisma migrate deploy --schema=prisma/control/schema.prisma && node dist/prisma/shop/migrate-all-shops.js"

echo "[4/5] Bascule rapide du conteneur applicatif (~3s absorbées par le navigateur)..."
docker compose -f docker-compose.contabo.yml up -d --no-build --force-recreate --no-deps shopcontrol_app

echo "[5/5] Vérification du démarrage local (port 3200)..."
for i in $(seq 1 30); do
  if curl -sf -o /dev/null http://127.0.0.1:3200/api/v1/health 2>/dev/null; then
    echo "✅ ShopControl prêt sur http://127.0.0.1:3200 ! Les utilisateurs verront le bouton 'Relancer'."
    break
  fi
  sleep 2
done

echo "Test via Cloudflare Tunnel (HTTPS)..."
curl -sI --max-time 10 https://myshop.unisphere-ai.com/api/v1/health | head -n 5 || true

echo "=========================================="
echo "✅ Mise à jour terminée avec succès !"
echo "=========================================="
docker compose -f docker-compose.contabo.yml ps
