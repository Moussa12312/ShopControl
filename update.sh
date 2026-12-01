#!/usr/bin/env bash
set -e

cd /opt/shopcontrol

echo "=========================================="
echo "  Mise à jour ShopControl (Serveur HP)"
echo "=========================================="

echo "[1/4] Récupération de la dernière version Git..."
git pull origin main

echo "[2/4] Compilation de l'image shopcontrol-shopcontrol_app..."
docker build --network=host -t shopcontrol-shopcontrol_app /opt/shopcontrol

echo "[3/4] Redémarrage à chaud de shopcontrol_app (Postgres & Redis restent actifs)..."
docker compose -f docker-compose.contabo.yml up -d --no-build --force-recreate --no-deps shopcontrol_app

echo "[4/4] Vérification du démarrage local (port 3200)..."
for i in $(seq 1 30); do
  if curl -sf -o /dev/null http://127.0.0.1:3200 2>/dev/null; then
    echo "✅ ShopControl prêt sur http://127.0.0.1:3200 !"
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
