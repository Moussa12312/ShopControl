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

# 4. Arrêt des anciens conteneurs orphelins éventuels
echo "Nettoyage des conteneurs précédents..."
docker stop shopcontrol_app shopcontrol_postgres shopcontrol_redis 2>/dev/null || true
docker rm shopcontrol_app shopcontrol_postgres shopcontrol_redis 2>/dev/null || true

# 5. Lancement des conteneurs avec injection explicite de .env.production
echo "Construction et démarrage des conteneurs..."
COMPOSE_CMD="docker compose --env-file .env.production -f docker-compose.prod.yml"

$COMPOSE_CMD build
$COMPOSE_CMD up -d --remove-orphans

# 6. Attente et migration initiale
echo "Attente de l'initialisation de la base de données..."
sleep 10
# Retrait du || true : toute erreur de migration interrompt immédiatement le script et est visible
$COMPOSE_CMD exec api npm run db:migrate
$COMPOSE_CMD exec api npm run db:migrate:shops

echo "=== Déploiement terminé avec succès ! ==="
$COMPOSE_CMD ps
