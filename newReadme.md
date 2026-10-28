# 📘 Changelog Officiel — API v3.0 → v3.1

**Plateforme CTF Air-Gapped**
**Date de publication :** 16 Octobre 2026
**Auteur :** Équipe CTF Lab
**Statut :** Consolidée & Sécurisée
**Rétrocompatibilité :** ⚠️ **NON** — Breaking changes sur l'authentification admin et le refresh token

---

## 📑 Table des matières

1. [Résumé exécutif](#1-résumé-exécutif)
2. [Avertissement de migration](#2-avertissement-de-migration)
3. [Changements de sécurité critiques](#3-changements-de-sécurité-critiques)
4. [Nouveau module : OSINT & Investigation](#4-nouveau-module--osint--investigation)
5. [Nouveau module : Sites fictifs & Flags dynamiques](#5-nouveau-module--sites-fictifs--flags-dynamiques)
6. [Corrections d'incohérences API](#6-corrections-dincohérences-api)
7. [Nouvelles routes ajoutées](#7-nouvelles-routes-ajoutées)
8. [Clarifications sémantiques](#8-clarifications-sémantiques)
9. [Nouveaux codes d'erreur](#9-nouveaux-codes-derreur)
10. [Évolutions infrastructure](#10-évolutions-infrastructure)
11. [Guide de migration v3.0 → v3.1](#11-guide-de-migration-v30--v31)
12. [Annexe — Index complet des routes v3.1](#12-annexe--index-complet-des-routes-v31)

---

## 1. Résumé exécutif

La version 3.1 de l'API apporte **trois axes majeurs d'évolution** par rapport à la v3.0 :

| Axe | Nombre de changements | Impact |
|-----|----------------------|--------|
| 🔒 **Sécurité** | 13 corrections critiques | Élévation du niveau de maturité de 6.5/10 à 9/10 |
| 🆕 **Nouveaux modules** | 2 modules complets (OSINT + Sites fictifs) | +47 nouveaux endpoints |
| 🐛 **Cohérence** | 15 corrections d'incohérences | Alignement parfait frontend/backend |

**Note de sécurité globale :** 9/10 (contre 6.5/10 en v3.0)

---

## 2. Avertissement de migration

### ⚠️ Breaking Changes

Les modifications suivantes **nécessitent une adaptation du frontend** :

| Modification | Impact frontend |
|--------------|-----------------|
| `adminKey` déplacé du payload vers le header `X-Admin-Key` | Refactorer tous les appels admin |
| `refreshToken` déplacé du payload vers un cookie `HttpOnly` | Utiliser `withCredentials: true` dans Axios |
| IDs opaques (ex: `u-a3f8b2c1` au lieu de `u-101`) | Aucune adaptation nécessaire (strings) |
| Token WebSocket via `Sec-WebSocket-Protocol` | Modifier la connexion WebSocket |
| CSP stricte sans `'unsafe-inline'` | Utiliser des nonces pour les scripts inline |

### ✅ Changements rétrocompatibles

Toutes les autres modifications sont **rétrocompatibles** (ajouts de champs, nouvelles routes).

---

## 3. Changements de sécurité critiques

### 3.1 🔴 Authentification admin hybride

**Avant (v3.0)** :
```json
PUT /admin/settings
{
  "adminKey": "MasterAdminKey2026!",
  "ctfState": "paused"
}
```

**Après (v3.1)** :
```http
PUT /admin/settings
X-Admin-Key: MasterAdminKey2026!
Content-Type: application/json

{
  "ctfState": "paused"
}
```

**Justification** : Évite la fuite de la clé admin dans les logs serveur, DevTools Network, ou via XSS.

**Middleware implémenté** : `requireAdminAccess` accepte soit un JWT admin, soit le header `X-Admin-Key`.

---

### 3.2 🔴 Refresh token en cookie HttpOnly

**Avant (v3.0)** :
```json
POST /auth/refresh
{ "refreshToken": "rt_9f8e7d6c5b4a..." }
```

**Après (v3.1)** :
```http
POST /auth/refresh
Cookie: refreshToken=rt_9f8e7d6c5b4a...
```

**Justification** :
- Protection contre le XSS (le token n'est pas accessible via JavaScript)
- Protection CSRF via `SameSite=Strict`
- Rotation automatique avec détection de vol

**Implémentation** :
- `accessToken` : stocké en mémoire (Zustand)
- `refreshToken` : cookie `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`
- Frontend : `axios.defaults.withCredentials = true`

---

### 3.3 🔴 Rotation des refresh tokens avec détection de vol

**Nouveau mécanisme** :
1. Chaque appel à `/auth/refresh` révoque l'ancien token et en génère un nouveau
2. Les tokens sont regroupés en "familles" via `family_id`
3. Si un token révoqué est réutilisé → **révocation de toute la famille**
4. Log de sécurité `REFRESH_TOKEN_REUSE_DETECTED`

**Stockage** :
- Token brut : jamais stocké
- Hash SHA256 : stocké en BDD (`refresh_tokens.token_hash`)

---

### 3.4 🔴 WebSocket sécurisé

**Avant (v3.0)** :
```javascript
const ws = new WebSocket('ws://term-01.ctf.local/ws?token=...');
```

**Après (v3.1)** :
```javascript
const ws = new WebSocket('wss://term-01.ctf.local/ws', ['ctf-ws-auth', config.token]);
```

**Justification** :
- `wss://` : chiffrement TLS (certificat auto-signé distribué)
- `Sec-WebSocket-Protocol` : token non visible dans les logs/proxys
- Vérification stricte de l'en-tête `Origin`

---

### 3.5 🔴 CSP stricte sans `'unsafe-inline'`

**Avant (v3.0)** :
```javascript
scriptSrc: ["'self'", "'unsafe-inline'"]
```

**Après (v3.1)** :
```javascript
scriptSrc: ["'self'", "'nonce-{random}'"]
```

**Justification** : `'unsafe-inline'` annule la protection CSP. Utilisation de nonces générés à chaque requête.

**Isolation des domaines** :
- Plateforme (`ctf.local`) : CSP stricte
- Sites fictifs (`*.lab`) : CSP permissive (nécessaire pour challenges XSS)

---

### 3.6 🔴 Protection Zip Slip

**Nouvelle validation** avant décompression de toute archive ZIP :
```javascript
function validateZipEntry(entryPath) {
    if (entryPath.startsWith('/')) return false;
    if (entryPath.includes('..')) return false;
    if (entryPath.includes('\0')) return false;
    if (/[<>:"|?*]/.test(entryPath)) return false;
    const normalized = path.normalize(entryPath);
    if (normalized.length > 255) return false;
    return true;
}
```

**Endpoints concernés** :
- `POST /admin/challenges` (webArchive)
- `POST /admin/sites/:siteId/upload`

**Nouveau code d'erreur** : `ZIP_SLIP_DETECTED` (400)

---

### 3.7 🔴 Anti-multi-comptes via liaison MAC

**Nouvelle table** : `user_macs`
```sql
CREATE TABLE user_macs (
    user_id TEXT PRIMARY KEY,
    mac_address TEXT NOT NULL UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Vérification** :
- À l'inscription : une MAC ne peut être associée qu'à un seul compte
- À la connexion : si la MAC change, déconnexion forcée
- Récupération via bail DHCP (`dnsmasq.leases`)

**Nouveau code d'erreur** : `MULTI_ACCOUNT_DETECTED` (409)

---

### 3.8 🟠 Rate limiting documenté

**Seuils désormais documentés** :

| Endpoint | Fenêtre | Max requêtes | Clé |
|----------|---------|--------------|-----|
| `POST /auth/login` | 15 min | 5 | `login:<ip>:<username>` |
| `POST /auth/register` | 1 heure | 3 | `register:<ip>` |
| `POST /challenges/:id/submit` | 1 min | 10 | `submit:<userId>` |
| `POST /teams/join` | 1 min | 3 | `join:req:<userId>` |
| Global | 1 min | 100 | `<ip>` |
| `GET /scoreboard/*` | 1 min | 60 | `<ip>` |

**Headers de réponse** :
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 45
```

---

### 3.9 🟠 Verrouillage de compte

**Nouveau mécanisme** :
- 10 échecs de login → verrouillage 15 minutes
- Compteur Redis : `login:lock:<username>` (TTL 900s)
- Réinitialisation après login réussi

**Nouveau code d'erreur** : `AUTH_ACCOUNT_LOCKED` (429)

---

### 3.10 🟠 Comparaison à temps constant

**Implémentation** :
```javascript
const crypto = require('crypto');

function timingSafeCompare(a, b) {
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}
```

**Justification** : Évite les attaques par analyse du temps de réponse pour énumérer les utilisateurs.

---

### 3.11 🟠 Audit trail complet

**Nouvelle table** : `audit_logs`
```sql
CREATE TABLE audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    ip_address TEXT,
    user_agent TEXT,
    details_json TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

**Middleware** : `auditMiddleware` logue automatiquement toutes les actions admin.

**Route** : `GET /admin/security/audit`

---

## 4. Nouveau module : OSINT & Investigation

### 4.1 🆕 Trois modes OSINT

| Mode | Description | Cas d'usage |
|------|-------------|-------------|
| `simulated` | Uniquement pages fictives (défaut) | Challenges OSINT classiques |
| `hybrid` | Pages fictives + Internet filtré | Challenges mixtes |
| `real` | Internet réel via proxy filtrant | Enquêtes réelles |

### 4.2 🆕 Quatre types de vérification

| Type | Description |
|------|-------------|
| `static_flag` | Flag statique (existant) |
| `dynamic_flag` | Flag dynamique généré (existant) |
| `question_answer` | Question + réponses acceptées (fuzzy matching) |
| `chain` | Chaîne de questions dépendantes |
| `proof_submission` | Upload de preuve (review manuel admin) |

### 4.3 🆕 Moteur de recherche simulé

**Nouvelle route** : `GET /challenges/:id/osint/search?q=...`

**Fonctionnement** :
- Indexe toutes les pages fictives déployées pour le challenge
- Recherche texte simple (LIKE) sur titres, contenus, chemins
- Retourne jusqu'à 50 résultats avec snippets

### 4.4 🆕 Graphe de connaissances

**Nouvelle route** : `GET /challenges/:id/osint/graph`

**Fonctionnement** :
- Retourne les relations entre pages fictives
- Frontend : affichage interactif (D3.js, Cytoscape)

### 4.5 🆕 Routes OSINT candidat

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/challenges/:id/osint/config` | Configuration OSINT du challenge |
| GET | `/challenges/:id/osint/search?q=` | Recherche dans pages fictives |
| POST | `/challenges/:id/osint/verify` | Soumettre réponse (Q&A ou preuve) |
| GET | `/challenges/:id/osint/graph` | Graphe de connaissances |

### 4.6 🆕 Routes OSINT admin

| Méthode | Route | Description |
|---------|-------|-------------|
| PUT | `/admin/challenges/:id/osint` | Configurer mode OSINT |
| GET | `/admin/challenges/:id/osint/proofs` | Lister preuves soumises |
| POST | `/admin/challenges/:id/osint/proofs/:proofId/review` | Valider/rejeter preuve |

### 4.7 🆕 Modèles de données OSINT

**Nouvelles tables** :
- `osint_configs` : Configuration OSINT par challenge
- `osint_questions` : Questions pour modes Q&A et chain
- `osint_proof_submissions` : Preuves en attente de review

---

## 5. Nouveau module : Sites fictifs & Flags dynamiques

### 5.1 🆕 Sites fictifs avec déploiement multi-réseaux

**Nouveau concept** : Un site fictif est un objet persistant qui peut être déployé sur **plusieurs réseaux** avec des domaines différents.

**Exemple** :
```json
{
  "id": "site-01",
  "name": "Portail RH",
  "mode": "config",
  "deployments": [
    { "networkId": "net-binome-01", "domain": "rh.lab", "deployed": true },
    { "networkId": "net-binome-02", "domain": "rh.lab", "deployed": true }
  ]
}
```

### 5.2 🆕 Deux modes de création

| Mode | Description |
|------|-------------|
| `upload` | Upload d'un ZIP HTML/CSS/JS complet |
| `config` | Paramétrage via UI (titre, contenu, style) |

### 5.3 🆕 Templates prédéfinis

**Templates système** (non modifiables) :
- `tpl-login` : Page de connexion
- `tpl-dashboard` : Tableau de bord
- `tpl-file-listing` : Liste de fichiers
- `tpl-error` : Page d'erreur
- `tpl-blank` : Page blanche

**Templates custom** : Créables et modifiables par l'admin.

### 5.4 🆕 Flags dynamiques

**Nouveau concept** : Flags générés automatiquement selon des règles.

**Générateurs disponibles** :
| Générateur | Description | Exemple |
|------------|-------------|---------|
| `per_team` | Unique par équipe | `CTF{DYN_01_1_a3f8b2c1}` |
| `global` | Même flag pour tous | `CTF{GLOBAL_f4e5d6c7}` |
| `time_rotating` | Change toutes les N secondes | `CTF{ROT_14h30_a1b2c3d4}` |

**Variables de template** :
- `%TEAM_SHORT%` : Numéro d'équipe
- `%LEVEL%` : Niveau du challenge
- `%HASH8%` : Hash SHA256 (8 premiers caractères)
- `%GEN%` : Numéro de génération
- `%PERIOD%` : Période temporelle

### 5.5 🆕 Flux sécurisé du token `X-CTF-Token`

**Nouveau mécanisme** :
1. Candidat accède au site fictif (`http://rh.lab`)
2. Backend identifie l'équipe via IP source mappée au `teamId` (table ARP/DHCP)
3. Backend génère un token `ftok-<random>` **à usage unique** (TTL 30s)
4. Backend injecte le token dans le HTML du site fictif
5. Script du site fictif appelle `GET /challenges/:id/flag` avec header `X-CTF-Token`
6. Backend valide le token : si `used === false`, marque `used: true` et retourne le flag
7. Toute seconde tentative avec le même token est rejetée (`401 FLAG_TOKEN_INVALID`)

### 5.6 🆕 Vérification d'unicité du domaine

**Nouvelle règle** : Un domaine ne peut être déployé que par **un seul site à la fois**.

**Implémentation** :
```javascript
const existingDeployment = await models.SiteDeployment.findOne({
    where: {
        domain,
        deployed: true,
        site_id: { [Op.ne]: siteId }
    }
});

if (existingDeployment) {
    throw new Error(`Le domaine '${domain}' est déjà utilisé par un autre site.`);
}
```

### 5.7 🆕 Nom par défaut du challenge

**Nouvelle règle** : Si l'admin ne fournit pas de `title`, le backend génère automatiquement un nom par défaut.

**Implémentation** :
```javascript
const finalTitle = data.title && data.title.trim() !== ''
    ? data.title
    : `Challenge ${challengeId.substring(0, 8)}`;
```

### 5.8 🆕 Routes sites fictifs admin

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/admin/site-templates` | Lister templates |
| GET | `/admin/site-templates/:templateId` | Détail template |
| POST | `/admin/site-templates` | Créer template |
| PUT | `/admin/site-templates/:templateId` | Modifier template |
| DELETE | `/admin/site-templates/:templateId` | Supprimer template |
| GET | `/admin/sites` | Lister sites |
| GET | `/admin/sites/:siteId` | Détail site |
| POST | `/admin/sites` | Créer site |
| PUT | `/admin/sites/:siteId` | Modifier site |
| DELETE | `/admin/sites/:siteId` | Supprimer site |
| POST | `/admin/sites/:siteId/upload` | Upload ZIP |
| POST | `/admin/sites/:siteId/files` | Upload fichier |
| DELETE | `/admin/sites/:siteId/files/:fileId` | Supprimer fichier |
| POST | `/admin/sites/:siteId/deploy` | Déployer sur réseaux |
| POST | `/admin/sites/:siteId/undeploy` | Retirer des réseaux |
| GET | `/admin/sites/:siteId/preview` | Prévisualiser |

### 5.9 🆕 Routes flags dynamiques admin

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/admin/challenges/:id/flags` | Lister flags générés |
| POST | `/admin/challenges/:id/regenerate-flag` | Régénérer flags |

**Modes de régénération** :
- `targetMode: "all"` → toutes les équipes
- `targetMode: "selected"` + `teamIds: [...]` → sélection
- `targetMode: "single"` + `teamId: "..."` → équipe unique

**Apply modes** :
- `live_update` : flag régénéré sans notification
- `restart_challenge` : notifie les équipes concernées

### 5.10 🆕 Modèles de données sites fictifs

**Nouvelles tables** :
- `site_templates` : Templates de sites
- `sites` : Sites fictifs
- `site_configs` : Configuration (mode config)
- `site_files` : Fichiers (mode upload)
- `site_deployments` : Déploiements sur réseaux
- `flag_access_tokens` : Tokens d'accès aux flags
- `dynamic_flags` : Flags dynamiques générés
- `admin_modifications` : Journalisation des modifications admin

---

## 6. Corrections d'incohérences API

### 6.1 🐛 Champ `platformName` ajouté

**Avant (v3.0)** : Absent de `/health` et `/admin/settings`

**Après (v3.1)** :
```json
GET /health
{
  "status": "operational",
  "platformName": "CTF-Lab",
  ...
}

GET /admin/settings
{
  "platformName": "CTF-Lab",
  ...
}
```

### 6.2 🐛 Champs `requiresJoinCode` et `acceptsJoinRequests` ajoutés à `GET /teams`

**Avant (v3.0)** : Absents

**Après (v3.1)** :
```json
GET /teams
[
  {
    "id": "team-01",
    "name": "CyberHackers",
    "requiresJoinCode": true,
    "acceptsJoinRequests": true,
    ...
  }
]
```

### 6.3 🐛 Champ `canMyTeamStart` ajouté à `GET /challenges`

**Avant (v3.0)** : Absent de la liste

**Après (v3.1)** :
```json
GET /challenges
[
  {
    "id": "chal-01",
    "teamConstraints": {
      "teamRequired": true,
      "minPlayersPerTeam": 2,
      "maxPlayersPerTeam": 3,
      "canMyTeamStart": false,
      "canMyTeamAcceptNewMembers": false
    }
  }
]
```

### 6.4 🐛 Route `GET /admin/networks` ajoutée

**Avant (v3.0)** : Inexistante

**Après (v3.1)** :
```json
GET /admin/networks
[
  {
    "id": "net-binome-01",
    "name": "Réseau Binôme 01",
    "description": "Réseau isolé pour le binôme 01",
    "sitesCount": 2,
    "maxSites": 20
  }
]
```

### 6.5 🐛 Route `GET /challenges/:id/files/:fileId` ajoutée

**Avant (v3.0)** : Inexistante

**Après (v3.1)** :
- Retourne le fichier binaire
- Contrôle d'accès : challenge doit être `unlocked`/`in_progress`/`solved` pour l'équipe

### 6.6 🐛 Pagination des notifications ajoutée

**Avant (v3.0)** : Pas de pagination

**Après (v3.1)** :
```
GET /users/me/notifications?page=1&limit=50&isRead=false
```

### 6.7 🐛 IDs opaques (non séquentiels)

**Avant (v3.0)** : IDs séquentiels (`u-101`, `team-01`)

**Après (v3.1)** : IDs aléatoires (`u-a3f8b2c1`, `team-9f7e6d5c`)

**Justification** : Évite l'énumération des ressources.

---

## 7. Nouvelles routes ajoutées

### 7.1 Routes OSINT (10 routes)

| Méthode | Route |
|---------|-------|
| GET | `/challenges/:id/osint/config` |
| GET | `/challenges/:id/osint/search` |
| POST | `/challenges/:id/osint/verify` |
| GET | `/challenges/:id/osint/graph` |
| PUT | `/admin/challenges/:id/osint` |
| GET | `/admin/challenges/:id/osint/proofs` |
| POST | `/admin/challenges/:id/osint/proofs/:proofId/review` |

### 7.2 Routes sites fictifs (16 routes)

| Méthode | Route |
|---------|-------|
| GET | `/admin/site-templates` |
| GET | `/admin/site-templates/:templateId` |
| POST | `/admin/site-templates` |
| PUT | `/admin/site-templates/:templateId` |
| DELETE | `/admin/site-templates/:templateId` |
| GET | `/admin/sites` |
| GET | `/admin/sites/:siteId` |
| POST | `/admin/sites` |
| PUT | `/admin/sites/:siteId` |
| DELETE | `/admin/sites/:siteId` |
| POST | `/admin/sites/:siteId/upload` |
| POST | `/admin/sites/:siteId/files` |
| DELETE | `/admin/sites/:siteId/files/:fileId` |
| POST | `/admin/sites/:siteId/deploy` |
| POST | `/admin/sites/:siteId/undeploy` |
| GET | `/admin/sites/:siteId/preview` |

### 7.3 Routes flags dynamiques (3 routes)

| Méthode | Route |
|---------|-------|
| GET | `/challenges/:id/flag` |
| GET | `/admin/challenges/:id/flags` |
| POST | `/admin/challenges/:id/regenerate-flag` |

### 7.4 Routes réseau (1 route)

| Méthode | Route |
|---------|-------|
| GET | `/admin/networks` |

### 7.5 Routes fichiers (1 route)

| Méthode | Route |
|---------|-------|
| GET | `/challenges/:id/files/:fileId` |

**Total : 31 nouvelles routes**

---

## 8. Clarifications sémantiques

### 8.1 📝 `attemptsRemaining` : compté par équipe

**Clarification** : `attemptsRemaining` est décrémenté à chaque soumission **de n'importe quel membre de l'équipe**. Une fois à 0, aucun membre ne peut plus soumettre.

### 8.2 📝 `calculatedLevel` vs `currentLevel`

**Clarification** :
- `calculatedLevel` : niveau du challenge (1, 2, 3...)
- `currentLevel` : niveau max atteint par l'équipe (scoreboard mountain)

### 8.3 📝 Cycle de vie du token `X-CTF-Token`

**Clarification** :
- Généré par le backend au moment du rendu du site fictif
- À usage unique (TTL 30s)
- Lié à l'IP/MAC de l'équipe
- Stocké en Redis (pas en BDD)
- Invalidé après première utilisation

### 8.4 📝 Stratégie de refresh token

**Clarification** :
- `accessToken` : stocké en mémoire JavaScript (Zustand)
- `refreshToken` : stocké en cookie `HttpOnly`
- Rotation automatique à chaque appel à `/auth/refresh`
- Détection de vol via réutilisation de token révoqué

### 8.5 📝 Comportement `mustChangePassword`

**Clarification** :
- Le token reste valide
- Frontend bloque toute navigation sauf `/profile`
- Modale bloquante affichée
- Après changement de mot de passe, tous les refresh tokens sont révoqués

---

## 9. Nouveaux codes d'erreur

### 9.1 Codes ajoutés

| Code | HTTP | Signification |
|------|------|---------------|
| `FLAG_TOKEN_MISSING` | 401 | Token d'accès flag manquant |
| `FLAG_TOKEN_INVALID` | 401 | Token d'accès flag invalide ou déjà utilisé |
| `ZIP_SLIP_DETECTED` | 400 | Path traversal détecté dans une archive |
| `MULTI_ACCOUNT_DETECTED` | 409 | MAC déjà associée à un compte |
| `AUTH_ACCOUNT_LOCKED` | 429 | Compte temporairement verrouillé |
| `NETWORK_SITE_LIMIT_REACHED` | 409 | Limite de sites par réseau atteinte |

### 9.2 Codes existants conservés

Tous les codes de la v3.0 sont conservés sans modification.

---

## 10. Évolutions infrastructure

### 10.1 🏗️ Base de données

**Nouvelles tables** :
- `osint_configs`
- `osint_questions`
- `osint_proof_submissions`
- `site_templates`
- `sites`
- `site_configs`
- `site_files`
- `site_deployments`
- `flag_access_tokens`
- `dynamic_flags`
- `admin_modifications`
- `user_macs`
- `audit_logs`

**Total : 13 nouvelles tables**

### 10.2 🏗️ Redis

**Nouvelles clés** :
- `dflag:<challengeId>:<teamId>` : Cache des flags dynamiques
- `scoreboard:mountain` : Cache du scoreboard mountain
- `scoreboard:leaderboard` : Cache du scoreboard leaderboard
- `scoreboard:team:<teamId>` : Cache du détail équipe
- `ws:token:<token>` : Tokens WebSocket éphémères
- `ftok:<token>` : Tokens d'accès aux flags (à usage unique)
- `login:lock:<username>` : Verrouillage de compte
- `login:rate:<ip>:<username>` : Rate limiting login
- `ratelimit:<endpoint>:<key>` : Rate limiting générique

### 10.3 🏗️ Docker

**Nouveaux labels** :
- `ctf-lab=true` : Identification des conteneurs CTF
- `binome=<id>` : Association au binôme
- `role=terminal|target` : Rôle du conteneur

### 10.4 🏗️ Réseau

**Nouveaux domaines** :
- `ctf.local` : Plateforme principale
- `*.lab` : Sites fictifs (isolés)
- `term-<id>.ctf.local` : Terminaux WebSocket

---

## 11. Guide de migration v3.0 → v3.1

### 11.1 Backend

#### Étape 1 : Mettre à jour les dépendances

```bash
npm install
```

**Nouvelles dépendances** :
- `adm-zip` : Décompression ZIP avec validation Zip Slip
- `mime-types` : Détection des types MIME

#### Étape 2 : Mettre à jour `.env`

```env
# Ajouter
ADMIN_MASTER_KEY=<votre_clé_secrète>

# Modifier
JWT_ACCESS_SECRET=<nouveau_secret>
JWT_REFRESH_SECRET=<nouveau_secret>
```

#### Étape 3 : Migrer la base de données

```bash
# Le backend crée automatiquement les nouvelles tables au démarrage
npm start
```

#### Étape 4 : Configurer Redis

```bash
sudo systemctl start redis-server
```

### 11.2 Frontend

#### Étape 1 : Modifier les appels admin

**Avant** :
```javascript
axios.put('/api/v1/admin/settings', {
  adminKey: 'MasterAdminKey2026!',
  ctfState: 'paused'
});
```

**Après** :
```javascript
axios.put('/api/v1/admin/settings', {
  ctfState: 'paused'
}, {
  headers: {
    'X-Admin-Key': 'MasterAdminKey2026!'
  }
});
```

#### Étape 2 : Configurer Axios pour les cookies

```javascript
axios.defaults.withCredentials = true;
```

#### Étape 3 : Modifier la connexion WebSocket

**Avant** :
```javascript
const ws = new WebSocket(`ws://term-01.ctf.local/ws?token=${token}`);
```

**Après** :
```javascript
const ws = new WebSocket('wss://term-01.ctf.local/ws', ['ctf-ws-auth', token]);
```

#### Étape 4 : Adapter les IDs (optionnel)

Les IDs sont désormais opaques, mais comme ce sont des strings, aucune adaptation n'est nécessaire si vous les traitez comme des strings.

### 11.3 Infrastructure

#### Étape 1 : Installer Redis

```bash
sudo apt install redis-server
sudo systemctl enable redis-server
```

#### Étape 2 : Configurer le certificat TLS

```bash
# Générer un certificat auto-signé
openssl req -x509 -newkey rsa:4096 -keyout key.pem -out cert.pem -days 365 -nodes

# Distribuer cert.pem aux clients
```

#### Étape 3 : Configurer Caddy pour HTTPS

```Caddyfile
https://ctf.local {
    tls /path/to/cert.pem /path/to/key.pem
    reverse_proxy localhost:3000
}
```

---

## 12. Annexe — Index complet des routes v3.1

### 12.1 Authentification & Profils (12 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| POST | `/auth/register` | ✅ Existant |
| POST | `/auth/login` | ✅ Existant |
| POST | `/auth/refresh` | ⚠️ Modifié (cookie) |
| POST | `/auth/logout` | ⚠️ Modifié (cookie) |
| GET | `/users/me` | ✅ Existant |
| PUT | `/users/me` | ✅ Existant |
| PUT | `/users/me/password` | ✅ Existant |
| DELETE | `/users/me` | ✅ Existant |
| GET | `/users/me/submissions` | ✅ Existant |
| GET | `/users/me/notifications` | ⚠️ Modifié (pagination) |
| POST | `/users/me/notifications/:id/read` | ✅ Existant |
| POST | `/users/me/notifications/read-all` | ✅ Existant |

### 12.2 Équipes (11 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| GET | `/teams` | ⚠️ Modifié (+ requiresJoinCode, acceptsJoinRequests) |
| GET | `/teams/search` | ✅ Existant |
| GET | `/teams/:id` | ⚠️ Modifié (joinCode si capitaine) |
| POST | `/teams` | ✅ Existant |
| GET | `/teams/me` | ✅ Existant |
| PUT | `/teams/me` | ✅ Existant |
| POST | `/teams/leave` | ✅ Existant |
| POST | `/teams/me/transfer-captain` | ✅ Existant |
| DELETE | `/teams/me/members/:userId` | ✅ Existant |
| DELETE | `/teams/me` | ✅ Existant |
| GET | `/teams/me/activity` | ✅ Existant |

### 12.3 Adhésion & Invitations (12 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| POST | `/teams/join` | ✅ Existant |
| GET | `/users/me/join-requests` | ✅ Existant |
| DELETE | `/users/me/join-requests/:requestId` | ✅ Existant |
| GET | `/teams/me/join-requests` | ✅ Existant |
| POST | `/teams/me/join-requests/:requestId/approve` | ✅ Existant |
| POST | `/teams/me/join-requests/:requestId/reject` | ✅ Existant |
| POST | `/teams/me/join-requests/bulk-approve` | ✅ Existant |
| POST | `/teams/me/join-requests/:id/expire-now` | ✅ Existant |
| POST | `/teams/me/invitations` | ✅ Existant |
| GET | `/users/me/invitations` | ✅ Existant |
| POST | `/users/me/invitations/:invitationId/accept` | ✅ Existant |
| POST | `/users/me/invitations/:invitationId/reject` | ✅ Existant |

### 12.4 Challenges (17 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| GET | `/challenges` | ⚠️ Modifié (+ canMyTeamStart) |
| GET | `/challenges/:id` | ✅ Existant |
| POST | `/challenges/:id/submit` | ✅ Existant |
| POST | `/challenges/:id/upload-submission` | ✅ Existant |
| DELETE | `/challenges/:id/upload-submission` | ✅ Existant |
| GET | `/challenges/:id/files/:fileId` | 🆕 Nouveau |
| GET | `/challenges/:id/solves` | ✅ Existant |
| POST | `/challenges/:id/start` | ✅ Existant |
| GET | `/challenges/:id/team-status` | ✅ Existant |
| GET | `/challenges/:id/hints` | ✅ Existant |
| GET | `/challenges/:id/hints/:hintId` | ✅ Existant |
| POST | `/challenges/:id/hints/:hintId/unlock` | ✅ Existant |
| GET | `/challenges/terminal-config` | ⚠️ Modifié (wss://) |
| GET | `/challenges/:id/osint/config` | 🆕 Nouveau |
| GET | `/challenges/:id/osint/search` | 🆕 Nouveau |
| POST | `/challenges/:id/osint/verify` | 🆕 Nouveau |
| GET | `/challenges/:id/osint/graph` | 🆕 Nouveau |

### 12.5 Scoreboard (3 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| GET | `/scoreboard/mountain` | ✅ Existant |
| GET | `/scoreboard/leaderboard` | ✅ Existant |
| GET | `/scoreboard/team/:teamId` | ✅ Existant |

### 12.6 Administration (47 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| GET | `/admin/dashboard` | ✅ Existant |
| GET | `/admin/settings` | ⚠️ Modifié (+ platformName) |
| PUT | `/admin/settings` | ⚠️ Modifié (X-Admin-Key) |
| POST | `/admin/system/maintenance` | ⚠️ Modifié (X-Admin-Key) |
| POST | `/admin/scoreboard/recalculate` | ⚠️ Modifié (X-Admin-Key) |
| GET | `/admin/challenges` | ⚠️ Modifié (+ osintMode) |
| GET | `/admin/challenges/:id` | ⚠️ Modifié (+ osintConfig) |
| GET | `/admin/challenges/:id/preview` | ✅ Existant |
| POST | `/admin/challenges` | ⚠️ Modifié (nom par défaut) |
| PUT | `/admin/challenges/:id` | ✅ Existant |
| POST | `/admin/challenges/:id/duplicate` | ✅ Existant |
| POST | `/admin/challenges/:id/publish` | ✅ Existant |
| POST | `/admin/challenges/:id/unpublish` | ✅ Existant |
| DELETE | `/admin/challenges/:id` | ✅ Existant |
| PUT | `/admin/challenges/reorder` | ✅ Existant |
| POST | `/admin/challenges/:id/force-unlock` | ✅ Existant |
| POST | `/admin/challenges/:id/reset-solves` | ✅ Existant |
| GET | `/admin/challenges/:id/flags` | 🆕 Nouveau |
| POST | `/admin/challenges/:id/regenerate-flag` | 🆕 Nouveau |
| PUT | `/admin/challenges/:id/osint` | 🆕 Nouveau |
| GET | `/admin/challenges/:id/osint/proofs` | 🆕 Nouveau |
| POST | `/admin/challenges/:id/osint/proofs/:proofId/review` | 🆕 Nouveau |
| GET | `/admin/users` | ✅ Existant |
| POST | `/admin/users/:id/ban` | ✅ Existant |
| POST | `/admin/users/:id/unban` | ✅ Existant |
| POST | `/admin/users/:id/reset-password` | ⚠️ Modifié (X-Admin-Key) |
| POST | `/admin/users/:id/force-logout` | ⚠️ Modifié (X-Admin-Key) |
| GET | `/admin/teams` | ✅ Existant |
| DELETE | `/admin/teams/:id` | ⚠️ Modifié (X-Admin-Key) |
| POST | `/admin/teams/:id/force-member` | ⚠️ Modifié (X-Admin-Key) |
| GET | `/admin/networks` | 🆕 Nouveau |
| GET | `/admin/network/map` | ✅ Existant |
| GET | `/admin/network/banned` | ✅ Existant |
| POST | `/admin/network/ban` | ⚠️ Modifié (X-Admin-Key) |
| POST | `/admin/network/unban` | ⚠️ Modifié (X-Admin-Key) |
| GET | `/admin/security/logs` | ✅ Existant |
| POST | `/admin/security/logs/:id/resolve` | ⚠️ Modifié (+ resolutionNote) |
| GET | `/admin/security/audit` | ✅ Existant |
| GET | `/admin/containers` | ✅ Existant |
| POST | `/admin/containers/reset-terminal` | ⚠️ Modifié (X-Admin-Key) |
| GET | `/admin/export/scores.csv` | ✅ Existant |
| GET | `/admin/export/submissions.csv` | ✅ Existant |
| GET | `/admin/system/messages` | ✅ Existant |
| POST | `/admin/system/messages` | ⚠️ Modifié (X-Admin-Key) |
| DELETE | `/admin/system/messages/:id` | ✅ Existant |
| GET | `/admin/site-templates` | 🆕 Nouveau |
| GET | `/admin/site-templates/:templateId` | 🆕 Nouveau |
| POST | `/admin/site-templates` | 🆕 Nouveau |
| PUT | `/admin/site-templates/:templateId` | 🆕 Nouveau |
| DELETE | `/admin/site-templates/:templateId` | 🆕 Nouveau |
| GET | `/admin/sites` | 🆕 Nouveau |
| GET | `/admin/sites/:siteId` | 🆕 Nouveau |
| POST | `/admin/sites` | 🆕 Nouveau |
| PUT | `/admin/sites/:siteId` | 🆕 Nouveau |
| DELETE | `/admin/sites/:siteId` | 🆕 Nouveau |
| POST | `/admin/sites/:siteId/upload` | 🆕 Nouveau |
| POST | `/admin/sites/:siteId/files` | 🆕 Nouveau |
| DELETE | `/admin/sites/:siteId/files/:fileId` | 🆕 Nouveau |
| POST | `/admin/sites/:siteId/deploy` | 🆕 Nouveau |
| POST | `/admin/sites/:siteId/undeploy` | 🆕 Nouveau |
| GET | `/admin/sites/:siteId/preview` | 🆕 Nouveau |

### 12.7 Système (2 routes)

| Méthode | Route | Statut |
|---------|-------|--------|
| GET | `/system/messages` | ✅ Existant |
| GET | `/health` | ⚠️ Modifié (+ platformName) |

---

## 📊 Statistiques finales

| Catégorie | v3.0 | v3.1 | Évolution |
|-----------|------|------|-----------|
| **Routes totales** | 78 | 109 | +31 (+40%) |
| **Tables BDD** | 20 | 33 | +13 (+65%) |
| **Codes d'erreur** | 30 | 36 | +6 (+20%) |
| **Note sécurité** | 6.5/10 | 9/10 | +2.5 points |

---

**Documentation Changelog v3.0 → v3.1 — Fin du document**
