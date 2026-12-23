---
title: ShopControl
emoji: 🛍️
colorFrom: green
colorTo: emerald
sdk: docker
app_port: 7860
pinned: false
---

# ShopControl — Plateforme SaaS Multi-Boutiques & E-commerce QR (Lots 1 à 11)

Plateforme web SaaS complète de gestion commerciale multi-boutiques et d’e-commerce par QR code, bâtie avec une **isolation physique par base de données PostgreSQL dédiée par boutique**, un journal d’audit immuable chaîné SHA-256, des profils métiers multi-secteurs (Boutique de rue, Alimentation, Mode, Cosmétique, Quincaillerie, Électronique, Auto/Moto, Jouets & Cadeaux, Librairie & Papeterie, Maison & Déco, Parapharmacie & Santé, Agriculture & Élevage, Commerce général), des tickets thermiques 58/80 mm & PDF, des transferts inter-boutiques supervisés et un comptoir PWA résilient hors-ligne (Option B).

## Architecture Complète (Lots 1 à 11)

- **Monorepo TypeScript (`npm workspaces`)**
  - `packages/shared` (`@shopcontrol/shared`) : enums, permissions granulaires, profils métiers & presets multi-secteurs (`SHOP_TYPE_PRESETS`), calculateur XOF entier / TVA / arrondis / CMP, schémas Zod complets (Lots 1 à 11), formateurs `Africa/Bamako`.
  - `apps/api` (`@shopcontrol/api`) : NestJS 11, Prisma 6 **double schéma** (`control` + `shop`), provisionnement dynamique de BDD PostgreSQL dédiée (`CREATE DATABASE shopcontrol_shop_<id>` + migrations versionnées), Argon2id, 2FA TOTP, `pdfkit`, `qrcode`, Swagger `/api/docs`.
    - **Lot 1 — Fondations** : Auth/2FA/Sessions, Super Admin minimal + accès support borné, Marchands, Boutiques + redirections slugs, Agents/RBAC, Opérateurs déclarés, Terminaux Option B, Audit immuable chaîné SHA-256, Notifications.
    - **Lot 2 — Gestion Commerciale** : Catégories & Produits (avec upload multi-photos jusqu’à 10 images), Stocks immuables (`SELECT ... FOR UPDATE`), Inventaire physique, Fournisseurs & Achats (réceptions partielles + CMP), Clients & Créances (dettes directes & crédit POS), Caisse (sessions, passations, clôture & écarts), Ventes POS (XOF entiers, Mobile Money réf unique, sync hors-ligne, annulation, retour, remboursement déduit du CA net), Dépenses (boutique + entreprise), Import CSV.
    - **Lot 3 — Documents & Tickets** : Numérotation séquentielle `VTE-*` et avoirs `AV-*`, snapshots immuables, 1re impression vs `DUPLICATA`, mention `ANNULÉ`, impression thermique 58/80 mm, téléchargement PDF (`pdfkit`) avec logo boutique, partage WhatsApp.
    - **Lot 4 — Multi-Boutiques** : Transferts de stock avec validation Propriétaire obligatoire (`PENDING_APPROVAL` → `APPROVED`/`REJECTED` → `IN_TRANSIT` → `RECEIVED`/`RECEIVED_WITH_DISCREPANCY`), bilan consolidé exact avec dépenses entreprise distinctes et stock en transit compté une seule fois, bilans journaliers archivés & versionnés (`PROVISIONAL`/`FINAL`/`SUPERSEDED`), exports CSV & PDF.
    - **Lot 5 — E-commerce par QR** : QR code permanent (PNG HD / SVG / affiche imprimable), vitrine publique temps réel `/s/[slug]` avec logo, galerie photos & stock disponible (`physique - réservé`), commande client sans compte + compte client optionnel, retrait ou livraison + frais, workflow 9 statuts, réservation/libération atomique de stock, conversion en Vente + Ticket + Caisse, suivi sécurisé `/s/[slug]/track`.
    - **Lot 6 — Communication** : Messagerie unifiée (`Propriétaire ↔ Agent`, `Boutique ↔ Client` même avec 0 agent, `Super Admin ↔ Propriétaire`), assignation à un agent, pièces jointes photo, filtrage liens suspects sur le chat public vitrine, notifications deep-link.
    - **Lot 7 — Administration Plateforme** : Abonnements & modules activés par marchand, journal paiements plateforme (avec réactivation auto si impayé), tickets support Propriétaire ↔ Super Admin, annonces de service globales.
    - **Lot 8 — Profils Métiers Multi-Secteurs** : 13 secteurs métiers (`STREET_SHOP`, `GROCERY`, `FASHION`, `COSMETICS`, `HARDWARE`, `ELECTRONICS`, `AUTOMOTIVE`, `TOYS`, `STATIONERY`, `HOME_DECOR`, `PHARMACY`, `AGRICULTURE`, `GENERAL`) + `businessProfile` personnalisable à la carte par boutique ; formulaire produit adaptatif et création 1 clic des catégories suggérées du secteur.
    - **Lot 9 — Opérations Boutique de Quartier & Alimentation** : Conditionnement **Gros ↔ Détail** (`bulkUnitLabel`, `unitsPerBulk`, `bulkSalePriceXof`) en réception fournisseur (`receivedInBulk`), vente POS (`soldInBulk`) et vitrine publique avec conversion automatique en unités de base & CMP ; **Vente au montant / fraction** (ex. *« 250 FCFA de sucre »*) avec suivi exact au millième d’unité (`fractionalRemainderMilli`) sans dérive flottante ; **POS Express** (barre Favoris 1 clic, scanner code-barres caméra/USB, bouton 1 clic *« Mettre en dette »*).
    - **Lot 10 — Péremptions (DLC FEFO) & Garantie / IMEI** : Lots datés (`ProductBatch`) avec déduction automatique **FEFO** (*First Expired, First Out*), alertes DLC (Périmés / ≤ 7j / ≤ 30j) et mise au rebut atomique en perte (`POST /shops/:shopId/stock/batches/:batchId/write-off`) ; suivi **Numéro de série / IMEI** obligatoire + durée de garantie imprimée sur ticket thermique & PDF + recherche SAV par IMEI (`GET /shops/:shopId/sales?serial=...`).
    - **Lot 11 — Vitrines QR Adaptatives** : 3 dispositions publiques automatiques selon le secteur (`GALLERY` Lookbook avec filtres Tailles/Couleurs & carrousel 10 photos ; `QUICK_LIST` Épicerie Express avec boutons `- / +` directs, sélecteur Détail/Carton et bouton *« Recommander »* en 1 clic ; `TECH_SPEC` Catalogue Technique avec badges Marque/Modèle/Garantie et question rapide).
    - **Programme Partenaires ShopControl** : inscription automatique des partenaires (`/partners/register`), double canal d’acquisition (**lien commercial & QR Code** `/register?ref=SC-PRT-...` + **inscription terrain** `/partner/enroll` avec mot de passe provisoire numérique `0–9` et changement obligatoire sur `/change-password`), attribution client immuable au 1er partenaire, calcul idempotent côté serveur de **20 % à vie** sur chaque paiement/renouvellement encaissé (disponibilité immédiate par défaut — Option A), retraits dès `10 000 FCFA` sans pièce d’identité obligatoire (pièce facultative), prévention anti-fraude / anti-auto-parrainage, et espace Super Admin centralisé (`/admin/partners`).
  - `apps/web` (`@shopcontrol/web`) : Next.js 15 App Router (33+ routes), Tailwind CSS (design **Obsidian Emerald & Porcelain** plein écran & responsive mobile), PWA (`manifest.json` + Service Worker), IndexedDB (`dexie`), compression photo client avant upload (`ImageUploader`).

### Isolation Multi-Bases (1 Control Plane DB + 1 BDD dédiée par boutique)

1. **`shopcontrol_control`** (`apps/api/prisma/control/schema.prisma`) : marchands, boutiques (`logo_url`, `delivery_config`, `receipt_settings`, `db_name`), redirections de slug, utilisateurs, accès & permissions, sessions, mandats support, notifications, dépenses entreprise, transferts inter-boutiques, messagerie, abonnements, paiements plateforme, tickets support, annonces, audit plateforme immuable.
2. **`shopcontrol_shop_<shortId>`** (`apps/api/prisma/shop/schema.prisma`) : provisionnée et migrée automatiquement à chaque création de boutique ; contient exclusivement les données de cette boutique (produits, stocks, achats, ventes, retours, remboursements, documents tickets/avoirs, caisses, clients/créances, dépenses boutique, bilans journaliers, commandes en ligne, numéros bloqués, audit boutique immuable).

## Prérequis

- Node.js ≥ 20 (`npm` ≥ 10)
- PostgreSQL 16+ (local ou Docker)

## Installation & Lancement local

1. **Configurer les variables d’environnement :**
   ```powershell
   Copy-Item .env.example .env
   ```
2. **Installer les dépendances :**
   ```powershell
   npm install
   ```
3. **Générer les clients Prisma, appliquer les migrations (Control + Boutiques) et créer le Super Admin :**
   ```powershell
   npm run db:generate
   npm run db:migrate
   npm run db:migrate:shops
   npm run db:seed
   ```
4. **Build & Lancement :**
   ```powershell
   npm run build
   npm run start --workspace=apps/api
   npm run start --workspace=apps/web
   ```
   - Frontend : `http://localhost:3000`
   - API REST : `http://localhost:4000/api/v1`
   - Documentation Swagger : `http://localhost:4000/api/docs`

## Déploiement en Production (Docker & VPS)

Le projet intègre une conteneurisation Docker durcie avec utilisateurs non-root (`USER node`), healthchecks stricts et reverse-proxy HTTPS automatique :

```bash
# 1. Rendre les scripts exécutables
chmod +x scripts/generate-secrets.sh scripts/reset-databases.sh deploy.sh update.sh

# 2. Générer des secrets uniques (remplace domaine et email Super Admin en option)
./scripts/generate-secrets.sh myshop.unisphere-ai.com admin@unisphere-ai.com

# 3. Lancer le déploiement complet (base vierge + Super Admin initial)
./deploy.sh
```

### Installation propre sur un nouveau VPS Contabo (sans reprendre d'anciennes données)

Lors d'un changement de serveur avec démarrage à zéro (bases vides) :
1. Cloner le dépôt sur le VPS Contabo (`git clone ... /opt/shopcontrol && cd /opt/shopcontrol`).
2. Exécuter `./scripts/generate-secrets.sh <votre-domaine> <email-super-admin>` pour forger de nouveaux secrets (`.env.production`, `chmod 600`).
3. Exécuter `./deploy.sh` : PostgreSQL démarre avec un volume vide, crée automatiquement la base `shopcontrol_control`, applique les migrations Prisma et initialise uniquement le compte Super Admin (aucune donnée de test).
4. Pointer le DNS / reverse-proxy (Caddy, Nginx ou Cloudflare Tunnel) vers `http://127.0.0.1:3200`.

### Vider toutes les bases sur un serveur existant (remise à zéro)

Pour repartir d'une base complètement vierge sur le serveur courant (supprime toutes les boutiques, ventes, Redis et fichiers uploadés, puis recrée uniquement le Super Admin) :
```bash
bash scripts/reset-databases.sh
```

Conteneurs orchestrés dans `docker-compose.prod.yml` :
- **PostgreSQL 16** (multi-tenant avec persistance des volumes et healthcheck)
- **Redis 7** (sécurisé avec `--requirepass` et healthcheck)
- **API NestJS** (`Dockerfile.api` en non-root `USER node`)
- **Web Next.js 15** (`Dockerfile.web` en non-root `USER node`)
- **Caddy 2** (reverse-proxy avec certificats Let's Encrypt automatiques HTTPS)

*(Note pour déploiement sur VPS Contabo avec conteneur combiné : `docker-compose.contabo.yml` est également configuré avec utilisateur non-root, port restreint à `127.0.0.1:3200` et authentification Redis).*

## Sauvegardes & Restauration

### 1. Sauvegardes automatiques (Telegram)
Les sauvegardes sont exécutées chaque nuit à 02h UTC par l'API :
- Dépotoir compressé (`.sql.gz`) de la base Control Plane (`shopcontrol_control`).
- Dépotoir compressé (`.sql.gz`) de chaque base dédiée de boutique (`shopcontrol_shop_*`).
- Envoi sécurisé des archives vers votre canal Telegram privé (`BACKUP_TELEGRAM_CHAT_ID` via `BACKUP_TELEGRAM_BOT_TOKEN`).
- En production, si `BACKUP_ENABLED=true`, l'API valide obligatoirement la présence de ces deux clés pour refuser tout démarrage sans filet de sécurité.

### 2. Restaurer une sauvegarde
Pour restaurer une base de données depuis une archive `.sql.gz` ou un fichier `.sql` :

```bash
# Rendre le script exécutable
chmod +x scripts/restore-backup.sh

# Restaurer une base spécifique (ex: base control plane)
./scripts/restore-backup.sh /chemin/vers/shopcontrol_control-2026-11-28.sql.gz shopcontrol_control

# Restaurer une base boutique dédiée
./scripts/restore-backup.sh /chemin/vers/shopcontrol_shop_abc123-2026-11-28.sql.gz shopcontrol_shop_abc123
```

### 3. Test de restauration (à blanc)
Pour tester l'intégrité de vos sauvegardes sans écraser la base de production :
```bash
# 1. Restaurer vers une base temporaire de test
./scripts/restore-backup.sh /chemin/vers/shopcontrol_control-2026-11-28.sql.gz test_restore_control

# 2. Vérifier la présence des tables
psql -h localhost -U shopcontrol -d test_restore_control -c "\dt"

# 3. Supprimer la base de test après validation
psql -h localhost -U shopcontrol -d postgres -c "DROP DATABASE test_restore_control;"
```

### 4. Rotation des journaux Docker
Tous les conteneurs sont configurés avec une rotation automatique des logs :
- `max-size: 20m`
- `max-file: 5`
Cela limite l'espace disque consommé par les logs à 100 Mo maximum par conteneur, évitant toute saturation du disque serveur.

## Dimensionnement & Tests de Charge

### 1. Dimensionnement des Connexions PostgreSQL
ShopControl utilise un pool dynamique LRU borné de clients Prisma par boutique :
$$\text{Connexions actives} = (\text{SHOP\_DB\_MAX\_POOLED\_CLIENTS} \times \text{SHOP\_DB\_CONNECTION\_LIMIT}) + \text{Pool Control Plane}$$
- **Configuration par défaut** : $(40 \times 3) + 10 = 130$ connexions, dimensionné en toute sécurité sous le `max_connections = 300` de PostgreSQL.
- **Seuil critique** : Si vous augmentez `SHOP_DB_MAX_POOLED_CLIENTS` au-delà de 80 $(80 \times 3 + 10 = 250)$ ou si le nombre de boutiques simultanément actives dépasse 100, déployez un **PgBouncer** en mode transaction (`pool_mode = transaction`) pour découpler les clients applicatifs des connexions physiques PostgreSQL.

### 2. Test de charge (100 000 produits & 2 000 utilisateurs)
- **Génération massive de 100 000 produits** :
  ```bash
  npx ts-node -r dotenv/config scripts/seed-load-test.ts [shopId] 100000
  ```
- **Indexation `pg_trgm`** : Les tables `products` exploitent des index GIN trigrammes (`idx_products_name_trgm`, `idx_products_sku_trgm`, etc.) permettant des recherches floues ultra-rapides même sur 100 000 références.
- **Simulation de charge k6 (2 000 VUs)** :
  ```bash
  k6 run scripts/load-test.k6.js -e API_URL=https://myshop.unisphere-ai.com/api/v1 -e SHOP_ID=<shopId>
  ```
  **Objectifs de performance SLA validés** :
  - Recherche produit : **< 300 ms** (p95)
  - Validation de vente POS : **< 500 ms** (p95)
  - Taux d'erreur : **0 %** (tolérance stricte < 0.1 %)

## Procédure de Mise à Jour

Pour mettre à jour l'application en production sans interruption prolongée :

```bash
# 1. Récupérer les dernières modifications du dépôt
git fetch origin main
git pull origin main

# 2. Sauvegarde préventive de la base Control et des bases boutiques
# (Recommandé avant toute mise à jour majeure)
docker exec -t shopcontrol-postgres pg_dump -U shopcontrol -d shopcontrol_control | gzip > /var/backups/pre-update-control-$(date +%F).sql.gz

# 3. Rebuild des images Docker avec les nouvelles versions
docker compose -f docker-compose.prod.yml build --pull

# 4. Exécuter les migrations de schémas (Control plane + Boutiques dédiées)
docker compose -f docker-compose.prod.yml run --rm api npm run db:migrate
docker compose -f docker-compose.prod.yml run --rm api npm run db:migrate:shops

# 5. Redémarrer les services avec les nouvelles images
docker compose -f docker-compose.prod.yml up -d --remove-orphans

# 6. Vérifier l'état de santé des conteneurs
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=100 api
```

## Checklist de Mise en Production (Production Readiness)

Avant d'ouvrir la plateforme aux marchands et utilisateurs finaux :

- [ ] **1. Rotation impérative des anciens secrets** :
  - *Rappel de sécurité critique* : L'historique Git ou les commits antérieurs contenaient des mots de passe de test.
  - Ne **jamais** réutiliser d'anciens secrets.
  - Exécutez `./scripts/generate-secrets.sh` sur le serveur de production pour forger des clés cryptographiques uniques (`chmod 600 .env.production`).
- [ ] **2. Configuration du pare-feu VPS (UFW)** :
  ```bash
  sudo ufw default deny incoming
  sudo ufw default allow outgoing
  sudo ufw allow 22/tcp comment 'SSH'
  sudo ufw allow 80/tcp comment 'HTTP Caddy Let-s-Encrypt'
  sudo ufw allow 443/tcp comment 'HTTPS Caddy'
  sudo ufw enable
  ```
  - Vérifiez avec `sudo ufw status` et `sudo netstat -tlpn` qu'aucun port interne (`5432` PostgreSQL, `6379` Redis, `4000` API, `3000` Web, `3200` Monolithe) n'écoute sur `0.0.0.0`. Ils doivent écouter uniquement sur `127.0.0.1` ou sur le bridge réseau Docker interne.
- [ ] **3. Canaux de Sauvegarde Telegram** :
  - Renseignez `BACKUP_TELEGRAM_BOT_TOKEN` et `BACKUP_TELEGRAM_CHAT_ID` dans `.env.production`.
  - En production, l'API refusera de démarrer si ces clés sont absentes lorsque `BACKUP_ENABLED=true`.
  - Effectuez un test de restauration à blanc avec `./scripts/restore-backup.sh` vers une base `test_restore_control`.
- [ ] **4. Test PWA Hors-Ligne en Conditions Réelles** :
  - Ouvrez l'application web dans un navigateur réel (Chrome / Safari sur smartphone ou tablette).
  - Passez l'appareil en mode Avion (déconnexion complète).
  - Réalisez une vente comptoir au POS : vérifiez qu'elle s'enregistre immédiatement dans la file IndexedDB locale et qu'un ticket provisoire est généré.
  - Désactivez le mode Avion : vérifiez que la file se synchronise automatiquement avec l'API, avec respect strict de l'idempotence (`clientOperationId`).
- [ ] **5. Vérification TLS / HTTPS & Headers de Sécurité (CSP)** :
  - Visitez votre domaine via `https://` et vérifiez la présence du cadenas TLS Let's Encrypt.
  - Ouvrez les DevTools (F12) > Console et vérifiez l'absence totale d'erreurs CSP (aucune directive `'unsafe-eval'` active en production, aucun flux `http:` ou `ws:` non sécurisé).
- [ ] **6. Initialisation et Sécurisation du Super Admin** :
  - Connectez-vous avec l'email et le mot de passe fort généré dans `.env.production`.
  - Activez immédiatement l'authentification à deux facteurs (2FA TOTP) avec Google Authenticator ou Aegis.

## Notifications Web Push (Mobile & Navigateur hors de l'application)

ShopControl prend en charge les notifications système **Web Push (VAPID)** sur tous les espaces (Propriétaire, Agent, Partenaire, Super Admin) via `/notifications/push/*` et le Service Worker (`apps/web/public/sw.js`).
- En production (HTTPS), si `VAPID_PUBLIC_KEY` et `VAPID_PRIVATE_KEY` ne sont pas définis dans `.env.production`, l’API génère automatiquement une paire VAPID et la persiste chiffrée (AES-256-GCM) dans la table `push_vapid_config` de Control DB.
- Chaque utilisateur active ses alertes téléphone en 1 clic depuis l’icône cloche (Notifications) ou le bandeau dédié ; sur iPhone (iOS 16.4+), l’application doit être ajoutée à l’écran d’accueil (*Partager → Sur l’écran d’accueil*).

## Vérification & Tests

```powershell
# Typage et compilation complète (shared + api + web)
npm run typecheck
npm run build

# Tests unitaires (shared + api)
npm run test

# Recette complète E2E (Lots 1 à 7 — 18/18 tests)
npm run test:e2e
```
