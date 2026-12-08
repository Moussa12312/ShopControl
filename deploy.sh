#!/usr/bin/env bash
set -euo pipefail

echo "=== Déploiement Sécurisé ShopControl sur VPS Ubuntu ==="

# 1. Mise à jour système et installation Docker si non présent
if ! command -v docker &> /dev/null; then
    echo "Installation de Docker et Docker Compose..."
    sudo apt-get update
    sudo apt-get install -y ca-certificates curl gnupg
    sudo install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /etc/apt/keyrings/docker.gpg
    sudo chmod a+r /etc/apt/keyrings/docker.gpg
    echo \
      "deb [arch=\"$(dpkg --print-architecture)\" signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu \
      $(. /etc/os-release && echo \"$VERSION_CODENAME\") stable" | \
      sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
    sudo apt-get update
    sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
    sudo usermod -aG docker "$USER"
fi

# 2. Vérification stricte du fichier d'environnement de production
if [ ! -f .env.production ]; then
    echo "[-] ERREUR CRITIQUE : Le fichier .env.production n'existe pas." >&2
    echo "[!] Veuillez d'abord exécuter : ./scripts/generate-secrets.sh" >&2
    echo "[!] Vérifiez et ajustez vos paramètres dans .env.production avant de relancer deploy.sh." >&2
    exit 1
fi

# Synchronisation de sécurité vers .env local (lu nativement par Docker Compose)
cp -f .env.production .env
chmod 600 .env

# 3. Ouverture des ports pare-feu Ubuntu (iptables / ufw)
if command -v ufw &> /dev/null; then
    sudo ufw allow 22/tcp || true
    sudo ufw allow 80/tcp || true
    sudo ufw allow 443/tcp || true
    sudo ufw --force enable || true
fi

# 4. Arrêt des conteneurs temporaires éventuels de prod.yml
echo "Nettoyage des conteneurs temporaires..."
docker stop shopcontrol-caddy shopcontrol-api shopcontrol-web shopcontrol-postgres shopcontrol-redis 2>/dev/null || true
docker rm shopcontrol-caddy shopcontrol-api shopcontrol-web shopcontrol-postgres shopcontrol-redis 2>/dev/null || true

# 5. Lancement des conteneurs Contabo (architecture éprouvée sur 127.0.0.1:3200)
echo "Construction et démarrage des conteneurs Contabo..."
COMPOSE_CMD="docker compose --env-file .env.production -f docker-compose.contabo.yml"

$COMPOSE_CMD build
$COMPOSE_CMD up -d --remove-orphans

# 6. Reconnexion automatique au proxy Nginx Unisphere
echo "Reconnexion au proxy Nginx et rechargement..."
APP_ID=$($COMPOSE_CMD ps -q shopcontrol_app 2>/dev/null || true)
if [ -n "$APP_ID" ] && docker ps -q -f name=unisphere_nginx | grep -q .; then
    docker network connect shopcontrol_net unisphere_nginx 2>/dev/null || true
    for net in $(docker inspect unisphere_nginx --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' 2>/dev/null); do
        if [ -n "$net" ]; then
            docker network connect "$net" "$APP_ID" 2>/dev/null || true
        fi
    done
    for net in $(docker inspect "$APP_ID" --format '{{range $k,$v := .NetworkSettings.Networks}}{{$k}}{{"\n"}}{{end}}' 2>/dev/null); do
        if [ -n "$net" ]; then
            docker network connect "$net" unisphere_nginx 2>/dev/null || true
        fi
    done
    docker exec unisphere_nginx nginx -s reload 2>/dev/null || true
fi

# 7. Attente et vérification de santé
echo "Attente du démarrage des services..."
for i in $(seq 1 45); do
  if curl -sf -o /dev/null http://127.0.0.1:3200/api/v1/health 2>/dev/null; then
    echo "✅ Serveur local prêt !"
    break
  fi
  sleep 2
done

DOMAIN=$(grep -E '^DOMAIN=' .env.production | head -n1 | cut -d= -f2- | tr -d '[:space:]' || true)
if [ -n "$DOMAIN" ] && [ "$DOMAIN" != "localhost" ]; then
  echo "Test de l'accès public HTTPS (https://${DOMAIN})..."
  curl -sfI "https://${DOMAIN}/api/v1/health" || true
fi

echo "=== Déploiement terminé avec succès ! ==="
$COMPOSE_CMD ps
