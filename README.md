# 📘 Documentation API — Plateforme CTF Air-Gapped

**Version : 3.1 — Consolidée & Sécurisée**
**Date : 16 Octobre 2026**
**Base URL :** `/api/v1`
**Format d'erreur :** Universel structuré
**Préfixe d'authentification :** `Authorization: Bearer <token>`

---

## 📑 Table des matières

1. [Métadonnées & Changelog](#1-métadonnées--changelog)
2. [Principes généraux & sécurité](#2-principes-généraux--sécurité)
3. [Modèle de menace CTF](#3-modèle-de-menace-ctf)
4. [Conventions & codes HTTP](#4-conventions--codes-http)
5. [Format d'erreur universel](#5-format-derreur-universel)
6. [Catalogue des codes d'erreur](#6-catalogue-des-codes-derreur)
7. [Authentification & profils](#7-authentification--profils)
8. [Notifications personnelles](#8-notifications-personnelles)
9. [Équipes — Cycle de vie complet](#9-équipes--cycle-de-vie-complet)
10. [Demandes d'adhésion & invitations](#10-demandes-dadhésion--invitations)
11. [Challenges — Workspace candidat](#11-challenges--workspace-candidat)
12. [Contraintes d'équipe par challenge](#12-contraintes-déquipe-par-challenge)
13. [Indices (Hints)](#13-indices-hints)
14. [Terminal WebSocket](#14-terminal-websocket)
15. [Sites fictifs & Flags dynamiques](#15-sites-fictifs--flags-dynamiques)
16. [Scoreboard](#16-scoreboard)
17. [Administration — Paramètres globaux](#17-administration--paramètres-globaux)
18. [Administration — Challenges](#18-administration--challenges)
19. [Administration — Sites fictifs & templates](#19-administration--sites-fictifs--templates)
20. [Administration — Utilisateurs & Équipes](#20-administration--utilisateurs--équipes)
21. [Administration — Réseau](#21-administration--réseau)
22. [Administration — Sécurité & Audit](#22-administration--sécurité--audit)
23. [Administration — Conteneurs](#23-administration--conteneurs)
24. [Administration — Dashboard & Exports](#24-administration--dashboard--exports)
25. [Messages système](#25-messages-système)
26. [Santé & statut](#26-santé--statut)
27. [Annexe — Index complet des routes](#27-annexe--index-complet-des-routes)

---

## 1. Métadonnées & Changelog

### 1.1 Informations produit

| Champ | Valeur |
|-------|--------|
| Nom | CTF-AirGapped |
| Version API | 3.1 |
| Date publication | 16 Octobre 2026 |
| Auteur | Équipe CTF Lab |
| Licence | Propriétaire — Usage éducatif interne |
| Contact | admin@ctf.local |

### 1.2 Changelog v3.0 → v3.1

#### 🔒 Ajouts de sécurité majeurs

| # | Modification | Justification |
|---|--------------|---------------|
| 1 | **Auth admin hybride** : JWT admin OU `X-Admin-Key` (header) | Évite la fuite de clé dans les logs/DevTools |
| 2 | **Refresh tokens rotatifs** avec détection de réutilisation | Détection de vol de session |
| 3 | **Rate limiting Redis distribué** avec seuils documentés | Anti-brute force |
| 4 | **Verrouillage de compte** après 10 échecs login | Anti-brute force |
| 5 | **Politique mot de passe stricte** (8+ chars, complexité) | Anti-mots de passe faibles |
| 6 | **Audit trail complet** des actions admin | Traçabilité |
| 7 | **WebSocket en `wss://`** obligatoire | Confidentialité du terminal |
| 8 | **Token WS via `Sec-WebSocket-Protocol`** | Anti-fuite via logs |
| 9 | **Token `X-CTF-Token`** avec cycle de vie documenté | Anti-vol de flag |
| 10 | **Protection Zip Slip** sur tous les uploads | Anti-RCE |
| 11 | **CSP stricte** + domaines séparés pour sites fictifs | Anti-XSS |
| 12 | **Anti-multi-comptes** via liaison MAC | Anti-triche |
| 13 | **Comparaison à temps constant** pour les mots de passe | Anti-timing attack |

#### 🎯 Ajouts fonctionnels

| # | Modification | Justification |
|---|--------------|---------------|
| 14 | **Section 15** : Sites fictifs & Flags dynamiques | Nouvelles fonctionnalités |
| 15 | **Section 19** : Administration des sites fictifs | Gestion admin |
| 16 | **Route `GET /challenges/:id/flag`** | Accès flag dynamique |
| 17 | **Routes admin flags** : `GET /admin/challenges/:id/flags`, `POST /admin/challenges/:id/regenerate-flag` | Régénération ciblée |
| 18 | **Routes admin sites** : 13 nouveaux endpoints | CRUD sites |
| 19 | **Routes admin templates** : 5 nouveaux endpoints | CRUD templates |
| 20 | **Route `GET /admin/networks`** | Liste des réseaux |
| 21 | **Route `GET /challenges/:id/files/:fileId`** | Téléchargement attachments |
| 22 | **Champ `platformName`** dans `/health` et `/admin/settings` | Cohérence frontend |
| 23 | **Champs `requiresJoinCode`, `acceptsJoinRequests`** dans `GET /teams` | Cohérence frontend |

#### 🐛 Corrections d'incohérences

| # | Correction |
|---|------------|
| 24 | `attemptsRemaining` clarifié : compté **par équipe**, pas par utilisateur |
| 25 | `calculatedLevel` clarifié : niveau du challenge (pas de l'équipe) |
| 26 | `currentLevel` clarifié : niveau max atteint par l'équipe |
| 27 | Documentation explicite du cycle de vie du token `X-CTF-Token` |
| 28 | Stratégie de refresh token documentée (intercepteur Axios) |
| 29 | Comportement `mustChangePassword` explicité |
| 30 | Pagination des notifications ajoutée |

---

## 2. Principes généraux & sécurité

### 2.1 Règles fondamentales

| Règle | Description | Implémentation |
|-------|-------------|----------------|
| **Air-gap strict** | Aucun appel externe. Toutes les ressources sont locales. | Pas de CDN, pas d'API externe, DNS local uniquement |
| **JWT double token** | `accessToken` (15 min) + `refreshToken` (7 jours, rotatif, révocable) | JWT signé HS256, refresh stocké hashé en BDD |
| **RBAC** | Rôles : `user`, `captain` (implicite via team), `admin` | Middleware `requireRole`, `requireTeamCaptain`, `requireAdmin` |
| **Auth admin hybride** | JWT admin OU `X-Admin-Key` (header) | Middleware `requireAdminAccess` |
| **Masquage conditionnel** | Contenus sensibles renvoyés uniquement si accès légitime | `context`, `instructions`, `hints`, `flagConfig` masqués si `locked` |
| **Double confirmation** | Actions sensibles exigent `captainConfirmPassword` ou `X-Admin-Key` | Vérification bcrypt côté serveur |
| **WebSocket sécurisé** | `wss://` obligatoire, token via `Sec-WebSocket-Protocol` | Certificat auto-signé distribué |
| **Rate limiting** | Redis distribué, seuils documentés par endpoint | Middleware `createLimiter` |
| **Politique mot de passe** | Min 8 caractères, majuscule, minuscule, chiffre, spécial | Validation côté serveur + frontend |
| **Verrouillage compte** | 10 échecs login → verrouillage 15 min | Compteur Redis + flag BDD |
| **Audit trail** | Toutes les actions admin tracées | Table `audit_logs` + middleware `auditMiddleware` |
| **Anti-multi-comptes** | Liaison compte ↔ MAC address unique | Table `user_macs` + vérification DHCP |
| **Protection Zip Slip** | Validation stricte des chemins dans les archives | Rejet de `..`, `/` initial, caractères nuls |
| **CSP stricte** | Content-Security-Policy sur toutes les réponses | Helmet avec directives strictes |
| **Domaines séparés** | Plateforme : `ctf.local`, Sites fictifs : `*.lab` | Isolation XSS |

### 2.2 Politiques de sécurité détaillées

#### 2.2.1 Politique de mot de passe

```javascript
const PASSWORD_POLICY = {
    minLength: 8,
    requireUppercase: true,    // Au moins une majuscule (A-Z)
    requireLowercase: true,    // Au moins une minuscule (a-z)
    requireDigit: true,        // Au moins un chiffre (0-9)
    requireSpecial: true,      // Au moins un caractère spécial (!@#$%^&*(),.?":{}|<>)
};
```

**Validation côté serveur** : `services/authService.js` → `validatePasswordStrength(password)`

**Validation côté frontend** : Schéma Yup dans chaque formulaire de création/modification de mot de passe.

#### 2.2.2 Verrouillage de compte

| Paramètre | Valeur | Justification |
|-----------|--------|---------------|
| Tentatives max avant verrouillage | 10 | Équilibre sécurité/UX |
| Durée de verrouillage | 15 minutes | Dissuade le brute force |
| Clé Redis | `login:lock:<username>` | Par username (pas IP) |
| TTL | 900 secondes | Auto-expiration |
| Réinitialisation | Après login réussi | Compteur remis à zéro |

#### 2.2.3 Rate limiting par endpoint

| Endpoint | Fenêtre | Max requêtes | Clé | Justification |
|----------|---------|--------------|-----|---------------|
| `POST /auth/login` | 15 min | 5 | `login:<ip>:<username>` | Anti-brute force |
| `POST /auth/register` | 1 heure | 3 | `register:<ip>` | Anti-spam |
| `POST /challenges/:id/submit` | 1 min | 10 | `submit:<userId>` | Anti-brute force flag |
| `POST /teams/join` | 1 min | 3 | `join:req:<userId>` | Anti-spam demandes |
| Global (toutes routes) | 1 min | 100 | `<ip>` | Anti-scraping |
| `GET /scoreboard/*` | 1 min | 60 | `<ip>` | Anti-polling excessif |

**Headers de réponse** :
```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 45
```

#### 2.2.4 Rotation des refresh tokens

**Cycle de vie** :
1. Login → génération d'un refresh token (7 jours)
2. Chaque appel à `/auth/refresh` :
   - Vérifie le token reçu
   - Le marque comme `revoked` + `replaced_by: <newTokenId>`
   - Génère un nouveau refresh token (7 jours)
   - Retourne le nouveau token
3. Si un token révoqué est réutilisé :
   - Détection de vol potentiel
   - Révocation de **toute la famille** de tokens
   - Déconnexion forcée de l'utilisateur
   - Log de sécurité `REFRESH_TOKEN_REUSE_DETECTED`

**Stockage** :
- Token brut : jamais stocké
- Hash SHA256 du token : stocké en BDD (`refresh_tokens.token_hash`)
- Famille : `family_id` (UUID) pour grouper les tokens d'une même session

#### 2.2.5 Protection CSRF

**Stratégie** :
- `accessToken` stocké en **mémoire JavaScript** (variable Zustand)
- `refreshToken` stocké en **cookie HttpOnly** + `SameSite=Strict` + `Secure`
- Toutes les routes mutatives vérifient l'en-tête `Origin`
- Pas de CSRF token explicite (JWT dans header suffit)

**Implémentation frontend** :
```javascript
// Intercepteur Axios
axios.interceptors.response.use(
    response => response,
    async error => {
        if (error.response?.status === 401) {
            // Tentative de refresh
            const refreshed = await authService.refreshToken();
            if (refreshed) {
                // Retry la requête initiale
                return axios(error.config);
            } else {
                // Déconnexion
                authService.logout();
                window.location.href = '/login';
            }
        }
        return Promise.reject(error);
    }
);
```

#### 2.2.6 Protection Zip Slip

**Validation avant décompression** :
```javascript
function validateZipEntry(entryPath) {
    // Rejeter les chemins absolus
    if (entryPath.startsWith('/')) return false;
    
    // Rejeter les path traversal
    if (entryPath.includes('..')) return false;
    
    // Rejeter les caractères nuls
    if (entryPath.includes('\0')) return false;
    
    // Rejeter les caractères interdits (Windows)
    if (/[<>:"|?*]/.test(entryPath)) return false;
    
    // Normaliser et vérifier la longueur
    const normalized = path.normalize(entryPath);
    if (normalized.length > 255) return false;
    
    return true;
}
```

**Application** :
- `POST /admin/challenges` (webArchive)
- `POST /admin/sites/:siteId/upload`
- Tous les endpoints acceptant des ZIP

#### 2.2.7 Content Security Policy

**En-têtes Helmet** :
```javascript
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"], // Nécessaire pour React
            styleSrc: ["'self'", "'unsafe-inline'"],
            imgSrc: ["'self'", 'data:', 'blob:'],
            connectSrc: ["'self'", 'wss:', 'https:'],
            fontSrc: ["'self'"],
            objectSrc: ["'none'"],
            mediaSrc: ["'self'"],
            frameSrc: ["'self'"],
            frameAncestors: ["'none'"], // Anti-clickjacking
        },
    },
    crossOriginEmbedderPolicy: false, // Nécessaire pour iframes ttyd
    crossOriginOpenerPolicy: { policy: 'same-origin' },
    crossOriginResourcePolicy: { policy: 'same-origin' },
}));
```

**Autres en-têtes de sécurité** :
```
X-Frame-Options: DENY
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

#### 2.2.8 Anti-multi-comptes

**Stratégie** :
1. Chaque compte utilisateur est lié à une **adresse MAC unique**
2. La MAC est récupérée via le bail DHCP (`dnsmasq.leases`)
3. Vérification à l'inscription : une MAC ne peut être associée qu'à un seul compte
4. Vérification à la connexion : si la MAC change, déconnexion forcée

**Implémentation** :
```javascript
// Table user_macs
CREATE TABLE user_macs (
    user_id TEXT PRIMARY KEY,
    mac_address TEXT NOT NULL UNIQUE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
);

// Vérification à l'inscription
async function register(username, password, macAddress) {
    const existingMac = await UserMac.findOne({ where: { mac_address: macAddress } });
    if (existingMac) {
        throw new AppError('MULTI_ACCOUNT_DETECTED', 409);
    }
    // ... création utilisateur
    await UserMac.create({ user_id: newUser.id, mac_address: macAddress });
}
```

---

## 3. Modèle de menace CTF

### 3.1 Contexte spécifique

Un CTF air-gapped n'est **pas** une application web classique. Les utilisateurs sont des **attaquants compétents** avec un **accès réseau direct** à la plateforme.

| Contrainte | Application classique | CTF air-gapped |
|-----------|----------------------|----------------|
| Utilisateurs | Clients de confiance | **Attaquants compétents** |
| Réseau | Internet filtré | **LAN partagé, accès direct aux services** |
| Objectif | Fournir un service | **Être attaqué, mais rester équitable** |
| Tolérance aux abus | Moyenne | **Zéro** (triche = invalidation) |
| Surface d'attaque | Frontend + API | **Frontend + API + conteneurs + sites fictifs + réseau** |
| Compromission | Perte de données | **Manipulation du scoreboard, vol de flags** |

### 3.2 Acteurs et capacités

| Acteur | Capacités | Objectifs |
|--------|-----------|-----------|
| **Candidat** | Accès réseau LAN, navigateur web, terminal dans conteneur Docker | Résoudre les challenges, gagner des points |
| **Candidat malveillant** | Idem + compétences en exploitation web, réseau, reverse | Tricher, voler des flags, manipuler le scoreboard |
| **Administrateur** | Accès complet à la plateforme, Docker, réseau | Gérer le CTF, détecter les triches, maintenir l'équité |

### 3.3 Vecteurs d'attaque mitigés

| Vecteur | Risque | Mitigation |
|---------|--------|------------|
| **Sniffing WebSocket** | Élevé | `wss://` obligatoire, certificat auto-signé |
| **Vol de flag via XSS** | Élevé | Token `X-CTF-Token` à usage unique, lié à IP/MAC |
| **Brute force flags** | Moyen | Rate limiting par équipe, `attemptsAllowed` limité |
| **Multi-comptes** | Élevé | Liaison MAC unique |
| **Manipulation scoreboard** | Critique | Freeze côté backend, audit trail |
| **Fuite adminKey** | Critique | Header `X-Admin-Key`, jamais dans payload |
| **XSS via site fictif** | Élevé | Domaine séparé `*.lab`, CSP stricte |
| **Zip Slip** | Moyen | Validation stricte des chemins |
| **Timing attack login** | Faible | Comparaison à temps constant |
| **CSRF** | Moyen | JWT dans header, SameSite=Strict |

### 3.4 Modèle de menace des sites fictifs

**Contradiction fondamentale** : Les sites fictifs sont **volontairement vulnérables** (XSS, SQLi, etc.) pour servir de challenges, mais le token d'accès au flag (`X-CTF-Token`) ne doit **pas** être exploitable par une autre équipe.

**Solution** :
1. Le token est **à usage unique** (TTL 30 secondes)
2. Le token est **lié à l'IP/MAC** de l'équipe
3. Le token n'est **jamais dans le DOM** : il est obtenu via un endpoint `/api/v1/challenges/:id/flag/token` qui vérifie l'IP source
4. Le site fictif est servi sur un **domaine séparé** (`*.lab`) pour isoler les cookies

**Flux sécurisé** :
```
1. Candidat accède à http://challenge1.lab
2. Le site fictif appelle GET /api/v1/challenges/:id/flag/token
3. Le backend vérifie l'IP source → identifie l'équipe
4. Le backend génère un token à usage unique (TTL 30s)
5. Le site fictif appelle GET /api/v1/challenges/:id/flag avec le token
6. Le backend valide le token → retourne le flag
7. Le candidat inspecte le réseau (DevTools) → voit le flag
```

**Alternative** : Si l'IP n'est pas fiable (NAT, proxy), le backend peut utiliser un cookie `HttpOnly` spécifique au domaine `*.lab` contenant le token.

---

## 4. Conventions & codes HTTP

### 4.1 Conventions générales

| Convention | Description | Exemple |
|------------|-------------|---------|
| **Timestamps** | ISO 8601 UTC | `2026-10-16T18:00:00.000Z` |
| **IDs** | Strings opaques avec préfixe | `u-101`, `team-01`, `chal-abc123` |
| **Uploads** | `multipart/form-data` | Avatars, logos, archives ZIP |
| **Autres routes** | `application/json` | Tous les autres payloads |
| **Pagination** | Query params `?page=1&limit=50` | Défaut : page 1, limit 50, max 100 |
| **Tri** | Query param `?sort=created_at&order=desc` | Défaut : created_at DESC |
| **Filtres** | Query params | `?status=published&category=web` |

### 4.2 Préfixes d'IDs

| Préfixe | Entité | Exemple |
|---------|--------|---------|
| `u-` | User | `u-101` |
| `team-` | Team | `team-01` |
| `chal-` | Challenge | `chal-abc123` |
| `h-` | Hint | `h-1` |
| `sub-` | Submission | `sub-9001` |
| `notif-` | Notification | `notif-3001` |
| `msg-` | SystemMessage | `msg-001` |
| `req-` | JoinRequest | `req-7001` |
| `inv-` | Invitation | `inv-3001` |
| `act-` | TeamActivity | `act-001` |
| `slog-` | SecurityLog | `slog-501` |
| `aud-` | AuditLog | `aud-9001` |
| `ban-` | BannedMac | `ban-001` |
| `rt-` | RefreshToken | `rt-9f8e7d6c5b4a` |
| `site-` | Site | `site-01` |
| `deploy-` | SiteDeployment | `deploy-001` |
| `file-` | SiteFile | `file-01` |
| `tpl-` | SiteTemplate | `tpl-login` |
| `ftok-` | FlagAccessToken | `ftok-abc123` |
| `dflag-` | DynamicFlag | `dflag-001` |
| `att-` | ChallengeAttachment | `att-001` |
| `cstart-` | ChallengeStart | `cstart-001` |

### 4.3 Codes HTTP utilisés

| Code | Signification | Usage |
|------|---------------|-------|
| **200** | Succès | GET, PUT, DELETE réussis |
| **201** | Ressource créée | POST créant une ressource |
| **202** | Accepté (workflow asynchrone) | POST créant une demande pending |
| **400** | Payload invalide | Validation échouée |
| **401** | Non authentifié | Token manquant/expiré/invalid |
| **403** | Interdit | Rôle insuffisant, ressource verrouillée |
| **404** | Ressource introuvable | ID inexistant |
| **409** | Conflit logique | Doublon, état incompatible |
| **410** | Ressource expirée | Demande/invitation expirée |
| **413** | Fichier trop volumineux | Upload dépassant la limite |
| **422** | Validation sémantique échouée | Données invalides (ex: mot de passe faible) |
| **429** | Rate-limit atteint | Trop de requêtes |
| **500** | Erreur interne | Bug serveur, BDD indisponible |
| **503** | Service indisponible | CTF en pause/terminé, maintenance |

### 4.4 Headers standards

| Header | Direction | Description |
|--------|-----------|-------------|
| `Authorization` | Request | `Bearer <accessToken>` |
| `X-Admin-Key` | Request | Clé admin (alternative au JWT) |
| `X-CTF-Token` | Request | Token d'accès au flag dynamique |
| `X-Team-ID` | Request | ID de l'équipe (optionnel) |
| `X-RateLimit-Limit` | Response | Limite de requêtes |
| `X-RateLimit-Remaining` | Response | Requêtes restantes |
| `X-RateLimit-Reset` | Response | Secondes avant reset |
| `Content-Type` | Request/Response | `application/json` ou `multipart/form-data` |
| `Sec-WebSocket-Protocol` | WebSocket | Token WS (pas en query string) |

---

## 5. Format d'erreur universel

### 5.1 Structure

Toutes les erreurs retournent le format suivant :

```json
{
    "success": false,
    "error": {
        "code": "SYSTEM_DATABASE_ERROR",
        "title": "Erreur Système Critique",
        "message": "Base de données indisponible. Patientez.",
        "severity": "critical",
        "displayType": "modal",
        "timestamp": "2026-10-16T19:00:00.000Z",
        "details": {
            "additionalInfo": "WAL journal locked."
        }
    }
}
```

### 5.2 Champs

| Champ | Type | Description |
|-------|------|-------------|
| `success` | boolean | Toujours `false` pour une erreur |
| `error.code` | string | Code d'erreur standardisé (voir section 6) |
| `error.title` | string | Titre court et lisible |
| `error.message` | string | Message détaillé |
| `error.severity` | string | `info` \| `warning` \| `error` \| `critical` |
| `error.displayType` | string | `toast` \| `modal` \| `banner` |
| `error.timestamp` | string | ISO 8601 UTC |
| `error.details` | object | Informations supplémentaires (optionnel) |

### 5.3 Sévérités

| Sévérité | Signification | Affichage recommandé |
|----------|---------------|---------------------|
| `info` | Information neutre | Toast bleu, auto-dismiss |
| `warning` | Avertissement | Toast orange, auto-dismiss |
| `error` | Erreur bloquante | Modal rouge, dismissal manuel |
| `critical` | Erreur critique | Modal rouge, dismissal manuel + log admin |

### 5.4 Types d'affichage

| Type | Description | Usage |
|------|-------------|-------|
| `toast` | Notification éphémère (3-5s) | Erreurs de validation, succès |
| `modal` | Boîte de dialogue bloquante | Erreurs critiques, confirmations |
| `banner` | Bannière persistente en haut de page | État CTF (pause, maintenance) |

---

## 6. Catalogue des codes d'erreur

### 6.1 Authentification

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `AUTH_TOKEN_EXPIRED` | 401 | info | toast | Token JWT expiré |
| `AUTH_INVALID_CREDENTIALS` | 401 | warning | toast | Identifiants incorrects |
| `AUTH_REFRESH_INVALID` | 401 | warning | modal | Refresh token révoqué |
| `AUTH_ACCOUNT_LOCKED` | 429 | warning | modal | Compte temporairement verrouillé |
| `AUTH_WEAK_PASSWORD` | 422 | warning | modal | Mot de passe trop faible |
| `MULTI_ACCOUNT_DETECTED` | 409 | error | modal | MAC déjà associée à un compte |

### 6.2 Autorisation

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `FORBIDDEN_ADMIN_ONLY` | 403 | error | modal | Route réservée admin |
| `NOT_TEAM_CAPTAIN` | 403 | warning | modal | Action Capitaine uniquement |
| `NOT_TEAM_MEMBER` | 403 | warning | modal | Utilisateur hors équipe |

### 6.3 Conflits

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `ALREADY_IN_TEAM` | 409 | warning | modal | Déjà membre d'une équipe |
| `CAPTAIN_CANNOT_LEAVE` | 409 | warning | modal | Transfert requis avant départ |
| `TEAM_FULL` | 409 | warning | toast | Max membres atteint |
| `TEAM_NAME_TAKEN` | 409 | warning | toast | Nom d'équipe indisponible |
| `USERNAME_TAKEN` | 409 | warning | toast | Pseudo indisponible |
| `EMAIL_TAKEN` | 409 | warning | toast | Email déjà utilisé |

### 6.4 Demandes d'adhésion & invitations

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `JOIN_REQUEST_RATE_LIMITED` | 429 | warning | toast | Trop de demandes |
| `JOIN_REQUEST_EXPIRED` | 410 | info | toast | Demande expirée |
| `JOIN_REQUEST_ALREADY_DECIDED` | 409 | warning | toast | Demande déjà traitée |
| `INVITATION_EXPIRED` | 410 | info | toast | Invitation expirée |

### 6.5 Challenges

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `CHALLENGE_LOCKED` | 403 | info | toast | Challenge verrouillé |
| `CHALLENGE_COMPOSITION_LOCKED` | 409 | warning | modal | Composition figée |
| `CHALLENGE_NOT_STARTED` | 400 | info | toast | Challenge pas encore lancé |
| `HINT_LOCKED` | 403 | info | toast | Indice verrouillé |
| `HINT_ALREADY_UNLOCKED` | 409 | info | toast | Indice déjà déverrouillé |
| `FLAG_INCORRECT` | 400 | info | toast | Flag erroné |
| `FLAG_TOKEN_MISSING` | 401 | warning | toast | Token d'accès flag manquant |
| `FLAG_TOKEN_INVALID` | 401 | warning | toast | Token d'accès flag invalide |
| `ATTEMPTS_EXHAUSTED` | 429 | error | modal | Plus de tentatives |

### 6.6 Rate limiting

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `RATE_LIMITED` | 429 | warning | toast | Rate-limit global |

### 6.7 État CTF

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `CTF_PAUSED` | 503 | warning | banner | CTF en pause |
| `CTF_FINISHED` | 503 | info | banner | CTF terminé |
| `MAINTENANCE_MODE` | 503 | warning | banner | Mode maintenance |
| `REGISTRATION_CLOSED` | 403 | warning | modal | Inscriptions fermées |

### 6.8 Système

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `SYSTEM_DATABASE_ERROR` | 500 | critical | modal | Erreur BDD |
| `DOCKER_CONTAINER_FAILURE` | 500 | error | modal | Erreur Docker |
| `FILE_TOO_LARGE` | 413 | warning | toast | Fichier trop volumineux |
| `INVALID_JSON` | 400 | warning | toast | JSON malformé |
| `ROUTE_NOT_FOUND` | 404 | info | toast | Route inexistante |
| `VALIDATION_ERROR` | 400 | warning | toast | Données invalides |
| `INTERNAL_ERROR` | 500 | critical | modal | Erreur interne générique |
| `ZIP_SLIP_DETECTED` | 400 | error | modal | Path traversal dans archive |

---

## 7. Authentification & profils

### 7.1 `POST /auth/register`

**Description** : Crée un nouveau compte utilisateur.

**Authentification** : Aucune (route publique).

**Rate limiting** : 3 inscriptions par heure par IP.

**Headers** :
```
Content-Type: application/json
```

**Payload** :
```json
{
    "username": "elysee_jjc",
    "fullName": "Jean Jacques Codo",
    "email": "jjc@insti.binome.bj",
    "password": "Password123!"
}
```

**Validation** :
- `username` : 3-30 caractères, alphanumérique + `._-`
- `fullName` : 2-100 caractères
- `email` : format email valide
- `password` : politique de mot de passe (voir section 2.2.1)

**Réponse 201** :
```json
{
    "success": true,
    "message": "Compte créé avec succès.",
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "rt_9f8e7d6c5b4a...",
    "expiresIn": 900,
    "user": {
        "id": "u-101",
        "username": "elysee_jjc",
        "fullName": "Jean Jacques Codo",
        "email": "jjc@insti.binome.bj",
        "avatarUrl": null,
        "role": "user",
        "mustChangePassword": false,
        "team": null,
        "createdAt": "2026-10-16T18:00:00.000Z"
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `409 USERNAME_TAKEN` : pseudo déjà pris
- `409 EMAIL_TAKEN` : email déjà utilisé
- `422 AUTH_WEAK_PASSWORD` : mot de passe trop faible
- `403 REGISTRATION_CLOSED` : inscriptions fermées
- `409 MULTI_ACCOUNT_DETECTED` : MAC déjà associée

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "username": "elysee_jjc",
    "fullName": "Jean Jacques Codo",
    "email": "jjc@insti.binome.bj",
    "password": "Password123!"
  }'
```

---

### 7.2 `POST /auth/login`

**Description** : Authentifie un utilisateur et retourne les tokens.

**Authentification** : Aucune (route publique).

**Rate limiting** : 5 tentatives par 15 minutes par (IP + username).

**Headers** :
```
Content-Type: application/json
```

**Payload** :
```json
{
    "username": "elysee_jjc",
    "password": "Password123!"
}
```

**Validation** :
- `username` : non vide
- `password` : non vide

**Réponse 200** :
```json
{
    "success": true,
    "token": "eyJhbGciOi...",
    "refreshToken": "rt_9f8e7d6c5b4a...",
    "expiresIn": 900,
    "user": {
        "id": "u-101",
        "username": "elysee_jjc",
        "fullName": "Jean Jacques Codo",
        "email": "jjc@insti.binome.bj",
        "avatarUrl": "/uploads/avatars/u-101.png",
        "role": "user",
        "mustChangePassword": false,
        "team": {
            "id": "team-01",
            "name": "CyberHackers",
            "logoUrl": "/uploads/logos/team-01.png",
            "isCaptain": true
        },
        "stats": {
            "totalPoints": 350,
            "solvedCount": 3,
            "rank": 1
        }
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : identifiants incorrects
- `429 AUTH_ACCOUNT_LOCKED` : compte verrouillé (10 échecs)
- `403 REGISTRATION_CLOSED` : inscriptions fermées

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "elysee_jjc",
    "password": "Password123!"
  }'
```

---

### 7.3 `POST /auth/refresh`

**Description** : Rafraîchit le token d'accès en utilisant le refresh token.

**Authentification** : Aucune (le refresh token est dans le payload).

**Headers** :
```
Content-Type: application/json
```

**Payload** :
```json
{
    "refreshToken": "rt_9f8e7d6c5b4a..."
}
```

**Validation** :
- `refreshToken` : non vide

**Réponse 200** :
```json
{
    "success": true,
    "token": "eyJhbGciOi...",
    "refreshToken": "rt_newtoken...",
    "expiresIn": 900
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_REFRESH_INVALID` : refresh token invalide/révoqué/expiré

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "rt_9f8e7d6c5b4a..."
  }'
```

---

### 7.4 `POST /auth/logout`

**Description** : Révoque le refresh token et termine la session.

**Authentification** : Aucune (le refresh token est dans le payload).

**Headers** :
```
Content-Type: application/json
```

**Payload** :
```json
{
    "refreshToken": "rt_9f8e7d6c5b4a..."
}
```

**Validation** :
- `refreshToken` : non vide

**Réponse 200** :
```json
{
    "success": true,
    "message": "Session terminée."
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/auth/logout \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "rt_9f8e7d6c5b4a..."
  }'
```

---

### 7.5 `GET /users/me`

**Description** : Récupère le profil de l'utilisateur connecté.

**Authentification** : Requise (JWT dans `Authorization: Bearer <token>`).

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "id": "u-101",
    "username": "elysee_jjc",
    "fullName": "Jean Jacques Codo",
    "email": "jjc@insti.binome.bj",
    "avatarUrl": "/uploads/avatars/u-101.png",
    "role": "user",
    "mustChangePassword": false,
    "team": {
        "id": "team-01",
        "name": "CyberHackers",
        "logoUrl": "/uploads/logos/team-01.png",
        "isCaptain": true
    },
    "stats": {
        "totalPoints": 350,
        "solvedCount": 3,
        "rank": 1
    }
}
```

**Erreurs possibles** :
- `401 AUTH_TOKEN_EXPIRED` : token expiré
- `401 AUTH_INVALID_CREDENTIALS` : token invalide

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 7.6 `PUT /users/me`

**Description** : Met à jour le profil de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
```

**Payload (multipart)** :
- `fullName` (optionnel) : string, 2-100 caractères
- `email` (optionnel) : string, format email valide
- `avatar` (optionnel) : fichier image (PNG, JPEG, WebP), max 2 MB

**Réponse 200** :
```json
{
    "success": true,
    "message": "Profil mis à jour.",
    "user": {
        "id": "u-101",
        "fullName": "Jean Jacques Codo (JJC)",
        "email": "jjc.updated@insti.binome.bj",
        "avatarUrl": "/uploads/avatars/u-101_v2.png"
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `409 EMAIL_TAKEN` : email déjà utilisé
- `413 FILE_TOO_LARGE` : avatar trop volumineux

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "fullName=Jean Jacques Codo (JJC)" \
  -F "email=jjc.updated@insti.binome.bj" \
  -F "avatar=@avatar.png"
```

---

### 7.7 `PUT /users/me/password`

**Description** : Change le mot de passe de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "oldPassword": "Password123!",
    "newPassword": "NewSecurePassword2026!"
}
```

**Validation** :
- `oldPassword` : non vide
- `newPassword` : politique de mot de passe (voir section 2.2.1)

**Réponse 200** :
```json
{
    "success": true,
    "message": "Mot de passe modifié. Reconnectez-vous."
}
```

**Effets de bord** :
- Tous les refresh tokens sont révoqués
- L'utilisateur doit se reconnecter

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : ancien mot de passe incorrect
- `422 AUTH_WEAK_PASSWORD` : nouveau mot de passe trop faible

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/users/me/password \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "oldPassword": "Password123!",
    "newPassword": "NewSecurePassword2026!"
  }'
```

---

### 7.8 `DELETE /users/me`

**Description** : Supprime définitivement le compte de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "password": "NewSecurePassword2026!",
    "confirmUsername": "elysee_jjc"
}
```

**Validation** :
- `password` : non vide, doit correspondre au mot de passe actuel
- `confirmUsername` : non vide, doit correspondre au username actuel

**Réponse 200** :
```json
{
    "success": true,
    "message": "Compte supprimé définitivement."
}
```

**Effets de bord** :
- Tous les refresh tokens sont révoqués
- L'utilisateur est retiré de son équipe (si membre)
- Toutes les données associées sont supprimées (cascade)

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe ou username incorrect
- `409 CAPTAIN_CANNOT_LEAVE` : l'utilisateur est capitaine d'une équipe

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "password": "NewSecurePassword2026!",
    "confirmUsername": "elysee_jjc"
  }'
```

---

### 7.9 `GET /users/me/submissions`

**Description** : Récupère l'historique des soumissions de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "sub-9001",
        "challengeId": "chal-01",
        "challengeTitle": "Infiltration du Portail RH",
        "submittedAt": "2026-10-16T18:35:00.000Z",
        "isCorrect": true,
        "pointsEarned": 100,
        "isFirstBlood": true
    },
    {
        "id": "sub-9002",
        "challengeId": "chal-02",
        "challengeTitle": "Analyse de Capture PCAP",
        "submittedAt": "2026-10-16T18:40:00.000Z",
        "isCorrect": false,
        "pointsEarned": 0,
        "isFirstBlood": false
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/users/me/submissions \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 8. Notifications personnelles

### 8.1 `GET /users/me/notifications`

**Description** : Récupère les notifications de l'utilisateur connecté.

**Authentification** : Requise.

**Query params** :
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)
- `isRead` (optionnel) : filtre par état de lecture (`true` ou `false`)

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "total": 15,
    "page": 1,
    "limit": 50,
    "notifications": [
        {
            "id": "notif-3001",
            "type": "JOIN_REQUEST_RECEIVED",
            "title": "Nouvelle demande d'adhésion",
            "message": "alice souhaite rejoindre CyberHackers.",
            "payload": {
                "requestId": "req-7001",
                "teamId": "team-01"
            },
            "severity": "info",
            "isRead": false,
            "createdAt": "2026-10-16T18:55:00.000Z"
        }
    ]
}
```

**Types de notifications** :
- `JOIN_REQUEST_RECEIVED` : nouvelle demande d'adhésion reçue (capitaine)
- `JOIN_REQUEST_APPROVED` : demande approuvée (demandeur)
- `JOIN_REQUEST_REJECTED` : demande rejetée (demandeur)
- `INVITATION_RECEIVED` : invitation reçue (cible)
- `INVITATION_ACCEPTED` : invitation acceptée (capitaine)
- `INVITATION_REJECTED` : invitation refusée (capitaine)
- `CHALLENGE_UNLOCKED` : challenge débloqué (équipe)
- `HINT_UNLOCKED` : indice débloqué (équipe)
- `SYSTEM_MESSAGE` : message système (utilisateur)
- `TEAM_DISSOLVED` : équipe dissoute (membres)
- `MEMBER_KICKED` : membre exclu (exclu)
- `CAPTAIN_TRANSFERRED` : capitaine transféré (nouveau capitaine)
- `TEAM_JOINED_ADMIN` : ajout forcé par admin (utilisateur)
- `CHALLENGE_RESET` : challenge réinitialisé (équipe)

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/users/me/notifications?page=1&limit=50&isRead=false" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 8.2 `POST /users/me/notifications/:id/read`

**Description** : Marque une notification comme lue.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true
}
```

**Erreurs possibles** :
- `404 NOT_FOUND` : notification introuvable

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/users/me/notifications/notif-3001/read \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 8.3 `POST /users/me/notifications/read-all`

**Description** : Marque toutes les notifications comme lues.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "markedCount": 5
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/users/me/notifications/read-all \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 9. Équipes — Cycle de vie complet

### 9.1 `GET /teams`

**Description** : Récupère la liste de toutes les équipes actives.

**Authentification** : Requise.

**Query params** :
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "total": 12,
    "page": 1,
    "limit": 50,
    "teams": [
        {
            "id": "team-01",
            "name": "CyberHackers",
            "logoUrl": "/uploads/logos/team-01.png",
            "captainName": "elysee_jjc",
            "membersCount": 2,
            "maxMembers": 4,
            "requiresJoinCode": true,
            "acceptsJoinRequests": true,
            "createdAt": "2026-10-16T18:10:00.000Z"
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/teams?page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 9.2 `GET /teams/search`

**Description** : Recherche des équipes par nom.

**Authentification** : Requise.

**Query params** :
- `q` (requis) : terme de recherche (min 2 caractères)
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 20, max : 50)

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "query": "cyber",
    "total": 1,
    "page": 1,
    "limit": 20,
    "results": [
        {
            "id": "team-01",
            "name": "CyberHackers",
            "logoUrl": "/uploads/logos/team-01.png",
            "captainName": "elysee_jjc",
            "membersCount": 2,
            "maxMembers": 4,
            "requiresJoinCode": true,
            "acceptsJoinRequests": true
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/teams/search?q=cyber" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 9.3 `GET /teams/:id`

**Description** : Récupère les détails publics d'une équipe.

**Authentification** : Requise.

**Sécurité** : Jamais de `joinCode` ni d'`email` exposés publiquement.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "id": "team-01",
    "name": "CyberHackers",
    "logoUrl": "/uploads/logos/team-01.png",
    "captainId": "u-101",
    "captainName": "elysee_jjc",
    "members": [
        {
            "id": "u-101",
            "username": "elysee_jjc",
            "avatarUrl": "/uploads/avatars/u-101.png",
            "role": "captain"
        },
        {
            "id": "u-102",
            "username": "alice",
            "avatarUrl": "/uploads/avatars/u-102.png",
            "role": "member"
        }
    ],
    "stats": {
        "points": 350,
        "solvedCount": 3,
        "rank": 1
    }
}
```

**Erreurs possibles** :
- `404 NOT_FOUND` : équipe introuvable ou dissoute

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/teams/team-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 9.4 `POST /teams`

**Description** : Crée une nouvelle équipe. L'utilisateur devient capitaine.

**Authentification** : Requise.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
```

**Payload (multipart)** :
- `name` (requis) : string, 3-50 caractères
- `joinCode` (optionnel) : string, code de ralliement
- `logo` (optionnel) : fichier image (PNG, JPEG, WebP, SVG), max 5 MB

**Réponse 201** :
```json
{
    "success": true,
    "message": "Équipe créée. Vous êtes Capitaine.",
    "team": {
        "id": "team-01",
        "name": "CyberHackers",
        "logoUrl": "/uploads/logos/team-01.png",
        "captainId": "u-101",
        "members": [
            {
                "id": "u-101",
                "username": "elysee_jjc",
                "role": "captain"
            }
        ]
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `409 ALREADY_IN_TEAM` : déjà dans une équipe
- `409 TEAM_NAME_TAKEN` : nom déjà pris
- `413 FILE_TOO_LARGE` : logo trop volumineux

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "name=CyberHackers" \
  -F "joinCode=SecretCode2026" \
  -F "logo=@logo.png"
```

---

### 9.5 `GET /teams/me`

**Description** : Récupère l'équipe de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200 (Membre)** :
```json
{
    "id": "team-01",
    "name": "CyberHackers",
    "logoUrl": "/uploads/logos/team-01.png",
    "captainId": "u-101",
    "maxMembers": 4,
    "color": "#3B82F6",
    "createdAt": "2026-10-16T18:10:00.000Z",
    "members": [
        {
            "id": "u-101",
            "username": "elysee_jjc",
            "avatarUrl": "/uploads/avatars/u-101.png",
            "role": "captain"
        },
        {
            "id": "u-102",
            "username": "alice",
            "avatarUrl": "/uploads/avatars/u-102.png",
            "role": "member"
        }
    ]
}
```

**Réponse 200 (Capitaine)** — champ `joinCode` ajouté :
```json
{
    "id": "team-01",
    "name": "CyberHackers",
    "joinCode": "SecretCode2026",
    "logoUrl": "/uploads/logos/team-01.png",
    "captainId": "u-101",
    "maxMembers": 4,
    "color": "#3B82F6",
    "createdAt": "2026-10-16T18:10:00.000Z",
    "members": ["..."]
}
```

**Erreurs possibles** :
- `404 NOT_TEAM_MEMBER` : utilisateur hors équipe

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 9.6 `PUT /teams/me`

**Description** : Met à jour les informations de l'équipe (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
```

**Payload (multipart)** :
- `name` (optionnel) : string, 3-50 caractères
- `joinCode` (optionnel) : string (vide = supprimer le code)
- `logo` (optionnel) : fichier image (PNG, JPEG, WebP, SVG), max 5 MB

**Réponse 200** :
```json
{
    "success": true,
    "message": "Informations mises à jour.",
    "team": {
        "id": "team-01",
        "name": "CyberHackers Elite",
        "logoUrl": "/uploads/logos/team-01_v2.png"
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `409 TEAM_NAME_TAKEN` : nom déjà pris
- `413 FILE_TOO_LARGE` : logo trop volumineux

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "name=CyberHackers Elite" \
  -F "joinCode=NewSecretCode" \
  -F "logo=@new-logo.png"
```

---

### 9.7 `POST /teams/leave`

**Description** : Quitte l'équipe.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Vous avez quitté l'équipe."
}
```

**Erreurs possibles** :
- `403 NOT_TEAM_MEMBER` : utilisateur hors équipe
- `409 CAPTAIN_CANNOT_LEAVE` : capitaine avec d'autres membres (doit transférer d'abord)

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/leave \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 9.8 `POST /teams/me/transfer-captain`

**Description** : Transfère le rôle de capitaine à un autre membre.

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "newCaptainUserId": "u-102",
    "captainConfirmPassword": "Password123!"
}
```

**Validation** :
- `newCaptainUserId` : doit être un membre de l'équipe
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine actuel

**Réponse 200** :
```json
{
    "success": true,
    "message": "Rôle transféré à u-102."
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `404 NOT_FOUND` : utilisateur cible non trouvé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/transfer-captain \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "newCaptainUserId": "u-102",
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 9.9 `DELETE /teams/me/members/:userId`

**Description** : Exclut un membre de l'équipe (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "captainConfirmPassword": "Password123!"
}
```

**Validation** :
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine

**Réponse 200** :
```json
{
    "success": true,
    "message": "Membre exclu de l'équipe."
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `404 NOT_FOUND` : utilisateur cible non trouvé
- `409 CAPTAIN_CANNOT_LEAVE` : tentative d'exclure le capitaine lui-même

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/teams/me/members/u-102 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 9.10 `DELETE /teams/me`

**Description** : Dissout l'équipe (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "captainConfirmPassword": "Password123!",
    "confirmTeamName": "CyberHackers"
}
```

**Validation** :
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine
- `confirmTeamName` : doit correspondre au nom exact de l'équipe

**Réponse 200** :
```json
{
    "success": true,
    "message": "Équipe dissoute définitivement."
}
```

**Effets de bord** :
- Tous les membres sont libérés
- Toutes les demandes d'adhésion pending → `expired`
- Toutes les invitations pending → `expired`
- Notifications envoyées à tous les membres

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe ou nom incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!",
    "confirmTeamName": "CyberHackers"
  }'
```

---

### 9.11 `GET /teams/me/activity`

**Description** : Récupère l'historique des activités de l'équipe.

**Authentification** : Requise + membre d'équipe.

**Query params** :
- `limit` (optionnel) : nombre d'éléments (défaut : 50, max : 100)

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "act-001",
        "type": "MEMBER_JOINED",
        "actorUsername": "alice",
        "message": "alice a rejoint l'équipe.",
        "metadata": null,
        "timestamp": "2026-10-16T18:57:00.000Z"
    },
    {
        "id": "act-002",
        "type": "TEAM_CREATED",
        "actorUsername": "elysee_jjc",
        "message": "L'équipe CyberHackers a été créée.",
        "metadata": null,
        "timestamp": "2026-10-16T18:10:00.000Z"
    }
]
```

**Types d'activité** :
- `TEAM_CREATED` : équipe créée
- `TEAM_UPDATED` : informations mises à jour
- `TEAM_DISSOLVED` : équipe dissoute
- `MEMBER_JOINED` : membre a rejoint
- `MEMBER_LEFT` : membre a quitté
- `MEMBER_KICKED` : membre a été exclu
- `CAPTAIN_TRANSFERRED` : capitaine transféré

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/teams/me/activity?limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 10. Demandes d'adhésion & invitations

### 10.1 Règle fondamentale

🎯 **Le code de ralliement valide ne fait que créer une demande `pending`. Le Capitaine doit explicitement approuver avant rattachement.** Inversement, le Capitaine peut inviter un utilisateur qui doit explicitement accepter.

### 10.2 `POST /teams/join`

**Description** : Crée une demande d'adhésion à une équipe (ne rejoint pas directement).

**Authentification** : Requise.

**Rate limiting** : 3 demandes par minute par utilisateur.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "teamId": "team-01",
    "joinCode": "SecretCode2026",
    "message": "Salut, je suis dispo pour la partie!"
}
```

**Validation** :
- `teamId` : non vide
- `joinCode` : requis si l'équipe a un code de ralliement
- `message` : optionnel, max 500 caractères

**Réponse 202 Accepted** :
```json
{
    "success": true,
    "message": "Demande d'adhésion envoyée. En attente de validation du Capitaine.",
    "joinRequest": {
        "id": "req-7001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "requesterId": "u-102",
        "requesterUsername": "alice",
        "status": "pending",
        "message": "Salut, je suis dispo!",
        "createdAt": "2026-10-16T18:55:00.000Z",
        "expiresAt": "2026-10-16T19:25:00.000Z"
    },
    "checks": {
        "globalMaxMembersReached": false,
        "activeChallengeConstraints": [
            {
                "challengeId": "chal-01",
                "allowLateJoin": false,
                "compositionLocked": true
            }
        ]
    },
    "warnings": [
        "Le challenge 'Infiltration du Portail RH' a une composition figée."
    ]
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : code de ralliement incorrect
- `404 NOT_FOUND` : équipe introuvable
- `409 ALREADY_IN_TEAM` : déjà dans une équipe
- `409 TEAM_FULL` : équipe complète
- `409 JOIN_REQUEST_ALREADY_DECIDED` : demande pending existante
- `429 JOIN_REQUEST_RATE_LIMITED` : trop de demandes

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/join \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "teamId": "team-01",
    "joinCode": "SecretCode2026",
    "message": "Salut, je suis dispo pour la partie!"
  }'
```

---

### 10.3 `GET /users/me/join-requests`

**Description** : Récupère les demandes d'adhésion de l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "req-7001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "teamLogoUrl": "/uploads/logos/team-01.png",
        "status": "pending",
        "createdAt": "2026-10-16T18:55:00.000Z",
        "expiresAt": "2026-10-16T19:25:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/users/me/join-requests \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 10.4 `DELETE /users/me/join-requests/:requestId`

**Description** : Annule une demande d'adhésion.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Demande annulée.",
    "joinRequest": {
        "id": "req-7001",
        "status": "cancelled"
    }
}
```

**Erreurs possibles** :
- `404 NOT_FOUND` : demande introuvable
- `409 JOIN_REQUEST_ALREADY_DECIDED` : demande déjà traitée

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/users/me/join-requests/req-7001 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 10.5 `GET /teams/me/join-requests`

**Description** : Récupère les demandes d'adhésion reçues par l'équipe (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "teamId": "team-01",
    "pendingCount": 1,
    "requests": [
        {
            "id": "req-7001",
            "requester": {
                "id": "u-102",
                "username": "alice",
                "fullName": "Alice Dupont",
                "avatarUrl": "/uploads/avatars/u-102.png",
                "totalPoints": 0,
                "solvedCount": 0
            },
            "message": "Salut, je suis dispo!",
            "status": "pending",
            "createdAt": "2026-10-16T18:55:00.000Z"
        }
    ]
}
```

**Erreurs possibles** :
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/teams/me/join-requests \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 10.6 `POST /teams/me/join-requests/:requestId/approve`

**Description** : Approuve une demande d'adhésion (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "captainConfirmPassword": "Password123!"
}
```

**Validation** :
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine

**Réponse 200** :
```json
{
    "success": true,
    "message": "alice a rejoint l'équipe CyberHackers.",
    "joinRequest": {
        "id": "req-7001",
        "status": "approved",
        "decidedAt": "2026-10-16T18:57:00.000Z"
    },
    "team": {
        "id": "team-01",
        "membersCount": 3,
        "maxMembers": 4
    }
}
```

**Effets de bord** :
- Le demandeur est ajouté à l'équipe
- Toutes les autres demandes pending du demandeur → `cancelled`
- Toutes les invitations reçues par le demandeur → `cancelled`
- Notification envoyée au demandeur

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `404 NOT_FOUND` : demande introuvable
- `409 JOIN_REQUEST_ALREADY_DECIDED` : demande déjà traitée
- `409 TEAM_FULL` : équipe complète
- `410 JOIN_REQUEST_EXPIRED` : demande expirée

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/approve \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 10.7 `POST /teams/me/join-requests/:requestId/reject`

**Description** : Rejette une demande d'adhésion (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "captainConfirmPassword": "Password123!",
    "reason": "Équipe complète"
}
```

**Validation** :
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine
- `reason` : optionnel, max 500 caractères

**Réponse 200** :
```json
{
    "success": true
}
```

**Effets de bord** :
- Notification envoyée au demandeur avec la raison

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `404 NOT_FOUND` : demande introuvable
- `409 JOIN_REQUEST_ALREADY_DECIDED` : demande déjà traitée

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/reject \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!",
    "reason": "Équipe complète"
  }'
```

---

### 10.8 `POST /teams/me/join-requests/bulk-approve`

**Description** : Approuve plusieurs demandes d'adhésion en une seule opération (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "requestIds": ["req-7001", "req-7003"],
    "captainConfirmPassword": "Password123!"
}
```

**Validation** :
- `requestIds` : tableau non vide
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine

**Réponse 200** :
```json
{
    "success": true,
    "approved": ["req-7001"],
    "failed": [
        {
            "requestId": "req-7003",
            "reason": "TEAM_FULL"
        }
    ]
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/bulk-approve \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "requestIds": ["req-7001", "req-7003"],
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 10.9 `POST /teams/me/join-requests/:id/expire-now`

**Description** : Expire manuellement une demande d'adhésion (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "captainConfirmPassword": "Password123!"
}
```

**Réponse 200** :
```json
{
    "success": true
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/expire-now \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 10.10 `POST /teams/me/invitations`

**Description** : Envoie une invitation à un utilisateur (capitaine uniquement).

**Authentification** : Requise + rôle capitaine.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "targetUserId": "u-105",
    "message": "On te veut dans l'équipe!",
    "captainConfirmPassword": "Password123!"
}
```

**Validation** :
- `targetUserId` : non vide
- `message` : optionnel, max 500 caractères
- `captainConfirmPassword` : doit correspondre au mot de passe du capitaine

**Réponse 201** :
```json
{
    "success": true,
    "message": "Invitation envoyée à bob_master.",
    "invitation": {
        "id": "inv-3001",
        "targetUserId": "u-105",
        "status": "pending",
        "createdAt": "2026-10-16T19:00:00.000Z",
        "expiresAt": "2026-10-16T19:30:00.000Z"
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `401 AUTH_INVALID_CREDENTIALS` : mot de passe incorrect
- `403 NOT_TEAM_CAPTAIN` : action réservée au capitaine
- `404 NOT_FOUND` : utilisateur cible introuvable
- `409 ALREADY_IN_TEAM` : cible déjà dans une équipe
- `409 JOIN_REQUEST_ALREADY_DECIDED` : invitation pending existante

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/teams/me/invitations \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "targetUserId": "u-105",
    "message": "On te veut dans l'équipe!",
    "captainConfirmPassword": "Password123!"
  }'
```

---

### 10.11 `GET /users/me/invitations`

**Description** : Récupère les invitations reçues par l'utilisateur connecté.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "inv-3001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "captainUsername": "elysee_jjc",
        "message": "On te veut dans l'équipe!",
        "status": "pending",
        "createdAt": "2026-10-16T19:00:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/users/me/invitations \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 10.12 `POST /users/me/invitations/:invitationId/accept`

**Description** : Accepte une invitation.

**Authentification** : Requise.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "confirm": true
}
```

**Validation** :
- `confirm` : doit être `true`

**Réponse 200** :
```json
{
    "success": true
}
```

**Effets de bord** :
- L'utilisateur est ajouté à l'équipe
- Toutes les demandes pending de l'utilisateur → `cancelled`
- Toutes les autres invitations reçues par l'utilisateur → `cancelled`
- Notifications envoyées à l'utilisateur et au capitaine

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `404 NOT_FOUND` : invitation introuvable
- `409 ALREADY_IN_TEAM` : déjà dans une équipe
- `409 JOIN_REQUEST_ALREADY_DECIDED` : invitation déjà traitée
- `409 TEAM_FULL` : équipe complète
- `410 INVITATION_EXPIRED` : invitation expirée

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/users/me/invitations/inv-3001/accept \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": true
  }'
```

---

### 10.13 `POST /users/me/invitations/:invitationId/reject`

**Description** : Rejette une invitation.

**Authentification** : Requise.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "reason": "Je préfère une autre équipe."
}
```

**Validation** :
- `reason` : optionnel, max 500 caractères

**Réponse 200** :
```json
{
    "success": true
}
```

**Effets de bord** :
- Notification envoyée au capitaine avec la raison

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `404 NOT_FOUND` : invitation introuvable
- `409 JOIN_REQUEST_ALREADY_DECIDED` : invitation déjà traitée

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/users/me/invitations/inv-3001/reject \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "reason": "Je préfère une autre équipe."
  }'
```

---

### 10.14 Règles métier automatiques

| Événement | Effet automatique |
|-----------|-------------------|
| Utilisateur rejoint une équipe | Demandes pending vers autres équipes → `cancelled` |
| Utilisateur rejoint une équipe | Invitations reçues → `cancelled` |
| Équipe dissoute | Demandes + invitations liées → `expired` |
| Équipe atteint `maxMembers` | Demandes pending → `rejected` (`TEAM_FULL`) |
| Demande pending > 30 min | → `expired` (expiration automatique) |
| Invitation pending > 30 min | → `expired` (expiration automatique) |
| Capitaine exclut un membre | Peut renvoyer une demande après 5 min |

---

## 11. Challenges — Workspace candidat

### 11.1 `GET /challenges`

**Description** : Récupère la liste des challenges publiés.

**Authentification** : Requise.

**🔒 Masquage conditionnel** : Aucun `context`, `instructions`, `targetConfig`, `attachments`, `flagConfig` ni texte d'indice dans la liste.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "chal-01",
        "title": "Infiltration du Portail RH",
        "category": "web",
        "points": 100,
        "calculatedLevel": 1,
        "status": "unlocked",
        "attemptsAllowed": 10,
        "attemptsRemaining": 8,
        "rateLimitSeconds": 15,
        "solvedByMe": false,
        "solvedCount": 3,
        "hintsAvailableCount": 2,
        "hintsUnlockedCount": 1,
        "hasTarget": true,
        "attachmentsCount": 0,
        "fileSubmissionRequired": false,
        "teamConstraints": {
            "teamRequired": true,
            "minPlayersPerTeam": 2,
            "maxPlayersPerTeam": 3
        }
    },
    {
        "id": "chal-02",
        "title": "Analyse de Capture PCAP",
        "category": "forensics",
        "points": 150,
        "calculatedLevel": 2,
        "status": "locked",
        "prerequisites": {
            "type": "AND",
            "challengeIds": ["chal-01"]
        }
    }
]
```

**Statuts possibles** :
- `locked` : prerequisites non satisfaits
- `unlocked` : accessible
- `in_progress` : démarré par l'équipe
- `solved` : résolu par l'équipe

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 11.2 `GET /challenges/:id`

**Description** : Récupère les détails d'un challenge.

**Authentification** : Requise.

**🔒 Masquage conditionnel** : Si `status = locked`, seuls les champs publics sont renvoyés.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200 (unlocked)** :
```json
{
    "id": "chal-01",
    "title": "Infiltration du Portail RH",
    "category": "web",
    "context": "Un employé de la comptabilité a cliqué sur un fichier suspect...\nLe serveur RH interne semble vulnérable.",
    "instructions": [
        "Analysez la cible web accessible sur rh.lab.",
        "Identifiez la vulnérabilité d'injection SQL.",
        "Extraire la table 'credentials'."
    ],
    "points": 100,
    "calculatedLevel": 1,
    "status": "unlocked",
    "attemptsAllowed": 10,
    "attemptsRemaining": 8,
    "rateLimitSeconds": 15,
    "targetConfig": {
        "enabled": true,
        "domain": "rh.lab",
        "ip": "10.0.1.50",
        "port": 80,
        "url": "http://rh.lab"
    },
    "teamConstraints": {
        "teamRequired": true,
        "minPlayersPerTeam": 2,
        "maxPlayersPerTeam": 3,
        "allowLateJoin": false,
        "compositionLocked": true,
        "canMyTeamStart": false,
        "canMyTeamAcceptNewMembers": false
    },
    "hints": [
        {
            "id": "h-1",
            "index": 1,
            "isFree": true,
            "cost": 0,
            "isUnlocked": true
        },
        {
            "id": "h-2",
            "index": 2,
            "isFree": false,
            "cost": 15,
            "isUnlocked": false
        }
    ],
    "attachments": [
        {
            "id": "att-001",
            "fileName": "hint.pdf",
            "mimeType": "application/pdf",
            "sizeBytes": 102400,
            "url": "/uploads/challenges/chal-01/attachments/hint.pdf"
        }
    ],
    "solvedCount": 3,
    "solvedByMe": false,
    "fileSubmissionRequired": false
}
```

**Réponse 200 (locked)** :
```json
{
    "id": "chal-02",
    "title": "Analyse de Capture PCAP",
    "category": "forensics",
    "points": 150,
    "calculatedLevel": 2,
    "status": "locked",
    "prerequisites": {
        "type": "AND",
        "challengeIds": ["chal-01"]
    }
}
```

**Erreurs possibles** :
- `404 NOT_FOUND` : challenge introuvable ou non publié

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 11.3 `POST /challenges/:id/submit`

**Description** : Soumet un flag pour un challenge.

**Authentification** : Requise + membre d'équipe.

**Rate limiting** : 10 soumissions par minute par utilisateur.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "flag": "CTF{SQLi_Byp4ss_M4st3r_2026}"
}
```

**Validation** :
- `flag` : 3-500 caractères

**Réponse 200 (succès)** :
```json
{
    "success": true,
    "isCorrect": true,
    "message": "Félicitations! Flag correct.",
    "pointsEarned": 100,
    "isFirstBlood": true,
    "newTotalScore": 250,
    "unlockedNewLevel": true,
    "nextUnlockedChallengeIds": ["chal-02"]
}
```

**Réponse 400 (échec)** :
```json
{
    "success": false,
    "isCorrect": false,
    "message": "Flag incorrect.",
    "attemptsRemaining": 7
}
```

**Réponse 429 (rate-limit)** :
```json
{
    "success": false,
    "message": "Trop de tentatives. Patientez.",
    "retryAfterSeconds": 15
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `400 FLAG_INCORRECT` : flag erroné
- `403 CHALLENGE_LOCKED` : challenge verrouillé
- `400 CHALLENGE_NOT_STARTED` : challenge pas encore lancé
- `429 ATTEMPTS_EXHAUSTED` : plus de tentatives
- `429 RATE_LIMITED` : rate-limit atteint

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/submit \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "flag": "CTF{SQLi_Byp4ss_M4st3r_2026}"
  }'
```

---

### 11.4 `POST /challenges/:id/upload-submission`

**Description** : Téléverse un fichier de rendu pour un challenge.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
```

**Payload (multipart)** :
- `file` (requis) : fichier (PDF, TXT, ZIP), max 20 MB

**Réponse 200** :
```json
{
    "success": true,
    "message": "Fichier téléversé.",
    "submission": {
        "id": "rendu-4001",
        "fileName": "rapport_binome01.pdf",
        "sizeBytes": 512000,
        "sha256": "a1b2c3d4...",
        "uploadedAt": "2026-10-16T18:45:00.000Z"
    }
}
```

**Erreurs possibles** :
- `403 NOT_TEAM_MEMBER` : utilisateur hors équipe
- `413 FILE_TOO_LARGE` : fichier trop volumineux

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/upload-submission \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "file=@rapport.pdf"
```

---

### 11.5 `DELETE /challenges/:id/upload-submission`

**Description** : Annule le rendu téléversé.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Rendu annulé."
}
```

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/challenges/chal-01/upload-submission \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 11.6 `GET /challenges/:id/files/:fileId`

**Description** : Télécharge un fichier joint à un challenge.

**Authentification** : Requise.

**🔒 Accès conditionnel** : Retourne le fichier binaire uniquement si le challenge est `unlocked`/`in_progress`/`solved` pour l'équipe.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse** : Fichier binaire avec headers `Content-Disposition` et `Content-Type`.

**Erreurs possibles** :
- `403 CHALLENGE_LOCKED` : challenge verrouillé
- `404 NOT_FOUND` : fichier introuvable

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/files/att-001 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o hint.pdf
```

---

### 11.7 `GET /challenges/:id/solves`

**Description** : Récupère la liste des équipes ayant résolu un challenge.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "solvedAt": "2026-10-16T18:35:00.000Z",
        "isFirstBlood": true
    },
    {
        "teamId": "team-05",
        "teamName": "NullByte",
        "solvedAt": "2026-10-16T18:47:00.000Z",
        "isFirstBlood": false
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/solves \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 12. Contraintes d'équipe par challenge

### 12.1 Schéma `teamConstraints`

| Champ | Type | Description |
|-------|------|-------------|
| `teamRequired` | boolean | Le challenge exige une équipe (min 2) |
| `minPlayersPerTeam` | integer | Nombre minimum (défaut : 1) |
| `maxPlayersPerTeam` | integer \| null | Si null → hérite du global admin |
| `allowLateJoin` | boolean | `true` = adhésions acceptées après démarrage |
| `lockOnFirstSubmission` | boolean | Verrouillage auto à la 1ʳᵉ soumission |

### 12.2 `POST /challenges/:id/start`

**Description** : Démarre un challenge pour l'équipe.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "confirm": true
}
```

**Validation** :
- `confirm` : doit être `true`

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge démarré. Composition d'équipe figée.",
    "challenge": {
        "id": "chal-01",
        "status": "in_progress",
        "teamCompositionLocked": true,
        "lockedAt": "2026-10-16T19:05:00.000Z",
        "teamSnapshot": {
            "members": [
                {
                    "id": "u-101",
                    "username": "elysee_jjc"
                },
                {
                    "id": "u-102",
                    "username": "alice"
                }
            ]
        }
    }
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `403 CHALLENGE_LOCKED` : challenge verrouillé
- `409 CHALLENGE_COMPOSITION_LOCKED` : composition d'équipe invalide

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/start \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": true
  }'
```

---

### 12.3 `GET /challenges/:id/team-status`

**Description** : Récupère le statut de l'équipe sur un challenge.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "challengeId": "chal-01",
    "teamId": "team-01",
    "teamRequired": true,
    "minPlayersPerTeam": 2,
    "maxPlayersPerTeam": 3,
    "currentMembersCount": 2,
    "allowLateJoin": false,
    "compositionLocked": true,
    "lockedAt": "2026-10-16T19:05:00.000Z",
    "canStart": false,
    "canAcceptNewMembers": false,
    "pendingJoinRequestsCount": 0,
    "members": [
        {
            "id": "u-101",
            "username": "elysee_jjc",
            "role": "captain"
        },
        {
            "id": "u-102",
            "username": "alice",
            "role": "member"
        }
    ]
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/team-status \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 13. Indices (Hints)

### 13.1 `GET /challenges/:id/hints`

**Description** : Récupère la liste des indices d'un challenge.

**Authentification** : Requise.

**🔒 Principe** : le texte d'un indice n'est jamais renvoyé dans la liste. Accessible uniquement après déverrouillage explicite.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "h-1",
        "index": 1,
        "isFree": true,
        "cost": 0,
        "isUnlocked": true,
        "unlockedAt": "2026-10-16T18:25:00.000Z"
    },
    {
        "id": "h-2",
        "index": 2,
        "isFree": false,
        "cost": 15,
        "isUnlocked": false
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/hints \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 13.2 `GET /challenges/:id/hints/:hintId`

**Description** : Récupère le texte d'un indice débloqué.

**Authentification** : Requise.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "id": "h-1",
    "index": 1,
    "isFree": true,
    "cost": 0,
    "isUnlocked": true,
    "text": "Regardez du côté du paramètre 'username' dans la requête POST.",
    "unlockedAt": "2026-10-16T18:25:00.000Z"
}
```

**Erreurs possibles** :
- `403 HINT_LOCKED` : indice verrouillé
- `404 NOT_FOUND` : indice introuvable

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/hints/h-1 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 13.3 `POST /challenges/:id/hints/:hintId/unlock`

**Description** : Débloque un indice (déduit les points).

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
```

**Payload** :
```json
{
    "confirm": true
}
```

**Validation** :
- `confirm` : doit être `true`

**Réponse 200** :
```json
{
    "success": true,
    "hint": {
        "id": "h-2",
        "index": 2,
        "text": "Essayez la payload ' OR 1=1--",
        "cost": 15,
        "isUnlocked": true
    },
    "deductedPoints": 15,
    "newTotalScore": 235
}
```

**Erreurs possibles** :
- `400 VALIDATION_ERROR` : données invalides
- `403 HINT_LOCKED` : indice verrouillé
- `404 NOT_FOUND` : indice introuvable
- `409 HINT_ALREADY_UNLOCKED` : indice déjà débloqué

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/hints/h-2/unlock \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "confirm": true
  }'
```

---

## 14. Terminal WebSocket

### 14.1 `GET /challenges/terminal-config`

**Description** : Récupère la configuration de connexion au terminal WebSocket.

**Authentification** : Requise + membre d'équipe.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "teamId": "team-01",
    "wsUrl": "wss://term-01.ctf.local/ws",
    "token": "ws-otp-8f7e6d5c4b3a",
    "expiresIn": 300
}
```

**🔒 Sécurité** :
- WebSocket en `wss://` obligatoire (certificat auto-signé distribué)
- Token transmis via l'en-tête `Sec-WebSocket-Protocol` lors du handshake
- Token éphémère (5 minutes)
- Vérification stricte de l'en-tête `Origin`

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/terminal-config \
  -H "Authorization: Bearer eyJhbGciOi..."
```

**Exemple connexion WebSocket (JavaScript)** :
```javascript
const config = await fetch('/api/v1/challenges/terminal-config', {
    headers: { 'Authorization': `Bearer ${token}` }
}).then(r => r.json());

const ws = new WebSocket(config.wsUrl, ['ctf-token', config.token]);

ws.onopen = () => {
    console.log('Terminal connecté');
};

ws.onmessage = (event) => {
    console.log(event.data);
};
```

---

## 15. Sites fictifs & Flags dynamiques

### 15.1 Concepts

**Sites fictifs** : Pages web HTML/CSS/JS déployées dans les réseaux virtuels des binômes pour servir de cibles de challenges.

**Flags dynamiques** : Flags générés automatiquement selon des règles (par équipe, global, rotatif) pour éviter le partage.

### 15.2 `GET /challenges/:id/flag/token`

**Description** : Génère un token d'accès au flag dynamique pour l'équipe connectée.

**Authentification** : Requise + membre d'équipe.

**🔒 Sécurité** :
- Token à usage unique (TTL 30 secondes)
- Token lié à l'IP/MAC de l'équipe
- Un seul token actif par (équipe, challenge)

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "success": true,
    "token": "ftok-abc123def456",
    "expiresIn": 30,
    "challengeId": "chal-01"
}
```

**Erreurs possibles** :
- `403 NOT_TEAM_MEMBER` : utilisateur hors équipe
- `404 NOT_FOUND` : challenge introuvable

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/flag/token \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 15.3 `GET /challenges/:id/flag`

**Description** : Récupère le flag dynamique pour l'équipe connectée.

**Authentification** : Requise + membre d'équipe + token valide.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
X-CTF-Token: ftok-abc123def456
```

**Réponse 200** :
```json
{
    "success": true,
    "flag": "CTF{DYN_01_1_a3f8b2c1}",
    "expiresIn": 3600
}
```

**Erreurs possibles** :
- `401 FLAG_TOKEN_MISSING` : token manquant
- `401 FLAG_TOKEN_INVALID` : token invalide ou expiré
- `403 NOT_TEAM_MEMBER` : utilisateur hors équipe
- `404 NOT_FOUND` : challenge introuvable

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/challenges/chal-01/flag \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-CTF-Token: ftok-abc123def456"
```

---

### 15.4 Types de flags

| Type | Description |
|------|-------------|
| `static` | Valeur fixe en BDD, comparaison case-sensitive ou non |
| `dynamic` | Généré selon règles : `per_team`, `global`, `time_rotating` |

### 15.5 Configuration `flagConfig` (dynamic)

```json
{
    "type": "dynamic",
    "generator": "per_team",
    "template": "CTF{DYN_%TEAM_SHORT%_%LEVEL%_%HASH8%}",
    "secret": "seed_2026_secure",
    "regeneration": {
        "enabled": false,
        "intervalSeconds": null
    },
    "validity": {
        "durationSeconds": 3600
    }
}
```

### 15.6 Générateurs disponibles

| Générateur | Description | Exemple |
|------------|-------------|---------|
| `per_team` | Unique par équipe | `CTF{DYN_01_1_a3f8b2c1}` |
| `global` | Même flag pour tous | `CTF{GLOBAL_f4e5d6c7}` |
| `time_rotating` | Change toutes les N secondes | `CTF{ROT_14h30_a1b2c3d4}` |

### 15.7 Variables de template

| Variable | Description |
|----------|-------------|
| `%TEAM_SHORT%` | Numéro d'équipe (`01`, `02`, ...) |
| `%LEVEL%` | Niveau du challenge |
| `%HASH8%` | Hash SHA256 (8 premiers caractères) |
| `%GEN%` | Numéro de génération (après régénération) |
| `%PERIOD%` | Période temporelle (time_rotating) |

---

## 16. Scoreboard

### 16.1 `GET /scoreboard/mountain`

**Description** : Récupère la vue "montagne" du scoreboard (position des équipes par niveau).

**Authentification** : Aucune (route publique).

**Rate limiting** : 60 requêtes par minute par IP.

**Réponse 200** :
```json
{
    "totalLevels": 5,
    "freezeActive": false,
    "teams": [
        {
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "logoUrl": "/uploads/logos/team-01.png",
            "color": "#FF5733",
            "currentLevel": 3,
            "lastLevelClearedAt": "2026-10-16T18:40:00.000Z"
        }
    ]
}
```

**🔒 Freeze** : Si `freezeActive = true`, les données sont figées côté backend.

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/scoreboard/mountain
```

---

### 16.2 `GET /scoreboard/leaderboard`

**Description** : Récupère le classement complet.

**Authentification** : Aucune (route publique).

**Rate limiting** : 60 requêtes par minute par IP.

**Query params** :
- `limit` (optionnel) : nombre d'éléments (défaut : 50, max : 100)
- `offset` (optionnel) : décalage (défaut : 0)

**Réponse 200** :
```json
{
    "freezeActive": false,
    "updatedAt": "2026-10-16T18:50:00.000Z",
    "entries": [
        {
            "rank": 1,
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "logoUrl": "/uploads/logos/team-01.png",
            "members": ["Jean Jacques Codo", "Alice"],
            "points": 350,
            "solvedCount": 3,
            "totalChallenges": 12,
            "progressPercent": 25,
            "firstBloodCount": 1,
            "lastSolveTimestamp": "2026-10-16T18:40:00.000Z"
        }
    ],
    "total": 12,
    "limit": 50,
    "offset": 0
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/scoreboard/leaderboard?limit=50&offset=0"
```

---

### 16.3 `GET /scoreboard/team/:teamId`

**Description** : Récupère les détails d'une équipe dans le scoreboard.

**Authentification** : Aucune (route publique).

**Réponse 200** :
```json
{
    "teamId": "team-01",
    "teamName": "CyberHackers",
    "rank": 1,
    "points": 350,
    "solved": [
        {
            "challengeId": "chal-01",
            "title": "Portail RH",
            "points": 100,
            "solvedAt": "2026-10-16T18:35:00.000Z",
            "isFirstBlood": true
        }
    ]
}
```

**Erreurs possibles** :
- `404 NOT_FOUND` : équipe introuvable

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/scoreboard/team/team-01
```

---

## 17. Administration — Paramètres globaux

### 17.1 `GET /admin/settings`

**Description** : Récupère tous les paramètres globaux.

**Authentification** : Requise + rôle admin.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "platformName": "CTF-AirGapped",
    "ctfState": "running",
    "scoreboardFrozen": false,
    "maxMembersPerTeam": 4,
    "rateLimitSeconds": 15,
    "requireApprovalForTeams": true,
    "registrationOpen": true,
    "eventStart": "2026-10-16T18:00:00.000Z",
    "eventEnd": "2026-10-16T22:00:00.000Z",
    "freezeBeforeEndSeconds": 1800
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/settings \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 17.2 `PUT /admin/settings`

**Description** : Met à jour les paramètres globaux.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "ctfState": "paused",
    "scoreboardFrozen": true,
    "maxMembersPerTeam": 5,
    "rateLimitSeconds": 10,
    "registrationOpen": false
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Paramètres mis à jour avec succès.",
    "updated": {
        "ctfState": "paused",
        "scoreboardFrozen": true,
        "maxMembersPerTeam": 5,
        "rateLimitSeconds": 10,
        "registrationOpen": false
    }
}
```

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/admin/settings \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "ctfState": "paused",
    "scoreboardFrozen": true
  }'
```

---

### 17.3 `POST /admin/system/maintenance`

**Description** : Active le mode maintenance.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "durationSeconds": 600,
    "message": "Maintenance réseau imminente."
}
```

**Validation** :
- `durationSeconds` : 60-86400 secondes
- `message` : max 500 caractères

**Réponse 200** :
```json
{
    "success": true,
    "message": "Mode maintenance activé pour 600 secondes.",
    "maintenance": {
        "until": "2026-10-16T19:10:00.000Z",
        "message": "Maintenance réseau imminente."
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/system/maintenance \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "durationSeconds": 600,
    "message": "Maintenance réseau imminente."
  }'
```

---

### 17.4 `POST /admin/scoreboard/recalculate`

**Description** : Recalcule manuellement le scoreboard.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "alsoRecalculateLevels": true
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Scoreboard recalculé et cache invalidé."
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/scoreboard/recalculate \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "alsoRecalculateLevels": true
  }'
```

---

## 18. Administration — Challenges

### 18.1 `GET /admin/challenges`

**Description** : Récupère la liste de tous les challenges (admin).

**Authentification** : Requise + rôle admin.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "chal-01",
        "title": "Infiltration du Portail RH",
        "category": "web",
        "points": 100,
        "calculatedLevel": 1,
        "status": "published",
        "order": 1,
        "solvedCount": 3,
        "hintsCount": 2,
        "teamConstraints": {
            "teamRequired": true,
            "minPlayersPerTeam": 2,
            "maxPlayersPerTeam": 3,
            "allowLateJoin": false,
            "lockOnFirstSubmission": true
        },
        "prerequisites": {
            "type": "AND",
            "challengeIds": []
        }
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/challenges \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 18.2 `GET /admin/challenges/:id`

**Description** : Récupère les détails complets d'un challenge (admin).

**Authentification** : Requise + rôle admin.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
{
    "id": "chal-01",
    "title": "Infiltration du Portail RH",
    "category": "web",
    "context": "Un employé a cliqué sur un lien suspect...",
    "instructions": ["Analysez rh.lab.", "Extraire la table 'credentials'."],
    "points": 100,
    "attemptsAllowed": 10,
    "rateLimitSeconds": 15,
    "teamConstraints": {
        "teamRequired": true,
        "minPlayersPerTeam": 2,
        "maxPlayersPerTeam": 3,
        "allowLateJoin": false,
        "lockOnFirstSubmission": true,
        "effectiveMaxPlayers": 3
    },
    "targetConfig": {
        "enabled": true,
        "domain": "rh.lab",
        "ip": "10.0.1.50",
        "port": 80
    },
    "hints": [
        {
            "id": "h-1",
            "text": "Regardez le paramètre username.",
            "isFree": true,
            "cost": 0
        },
        {
            "id": "h-2",
            "text": "Payload UNION SELECT",
            "isFree": false,
            "cost": 15
        }
    ],
    "flagConfig": {
        "type": "static",
        "value": "CTF{SQLi_Byp4ss_M4st3r_2026}",
        "caseSensitive": true
    },
    "prerequisites": {
        "type": "AND",
        "challengeIds": []
    },
    "status": "published",
    "order": 1
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 18.3 `GET /admin/challenges/:id/preview`

**Description** : Prévisualise le HTML de la cible web d'un challenge.

**Authentification** : Requise + rôle admin.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse** : HTML brut (Content-Type: text/html)

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01/preview \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 18.4 `POST /admin/challenges`

**Description** : Crée un nouveau challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload (multipart)** :
- `data` (requis) : JSON string contenant la configuration du challenge
- `webArchive` (optionnel) : fichier ZIP de la cible web
- `attachments` (optionnel) : fichiers joints multiples

**Exemple de `data`** :
```json
{
    "title": "Infiltration du Portail RH",
    "category": "web",
    "context": "Un employé a cliqué sur un lien suspect...",
    "instructions": ["Analysez rh.lab.", "Extraire la table 'credentials'."],
    "points": 100,
    "attemptsAllowed": 10,
    "rateLimitSeconds": 15,
    "teamConstraints": {
        "teamRequired": true,
        "minPlayersPerTeam": 2,
        "maxPlayersPerTeam": 3,
        "allowLateJoin": false,
        "lockOnFirstSubmission": true
    },
    "targetConfig": {
        "enabled": true,
        "domain": "rh.lab",
        "ip": "10.0.1.50",
        "port": 80
    },
    "hints": [
        {"text": "Regardez le paramètre username.", "isFree": true, "cost": 0},
        {"text": "Payload UNION SELECT", "isFree": false, "cost": 15}
    ],
    "flagConfig": {
        "type": "static",
        "value": "CTF{...}",
        "caseSensitive": true
    },
    "prerequisites": {
        "type": "AND",
        "challengeIds": []
    },
    "status": "published"
}
```

**Réponse 201** :
```json
{
    "success": true,
    "message": "Challenge créé.",
    "challenge": {
        "id": "chal-01",
        "title": "Infiltration du Portail RH",
        "status": "published"
    }
}
```

**🔒 Protection Zip Slip** : L'archive ZIP est validée avant décompression (voir section 2.2.6).

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F 'data={"title":"Test","category":"web","points":100,"flagConfig":{"type":"static","value":"CTF{test}"}}' \
  -F "webArchive=@target.zip" \
  -F "attachments=@hint.pdf"
```

---

### 18.5 `PUT /admin/challenges/:id`

**Description** : Met à jour un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "title": "Nouveau titre",
    "points": 150,
    "status": "published"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge mis à jour.",
    "challenge": {
        "id": "chal-01",
        "title": "Nouveau titre"
    }
}
```

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Nouveau titre",
    "points": 150
  }'
```

---

### 18.6 `POST /admin/challenges/:id/duplicate`

**Description** : Duplique un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 201** :
```json
{
    "success": true,
    "message": "Challenge dupliqué.",
    "challenge": {
        "id": "chal-02"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/duplicate \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 18.7 `POST /admin/challenges/:id/publish`

**Description** : Publie un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge publié.",
    "challenge": {
        "id": "chal-01",
        "status": "published"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/publish \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 18.8 `POST /admin/challenges/:id/unpublish`

**Description** : Dépublie un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge dépublié.",
    "challenge": {
        "id": "chal-01",
        "status": "unpublished"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/unpublish \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 18.9 `DELETE /admin/challenges/:id`

**Description** : Supprime un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge supprimé."
}
```

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 18.10 `PUT /admin/challenges/reorder`

**Description** : Réordonne les challenges.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "order": [
        {"id": "chal-02", "order": 1},
        {"id": "chal-01", "order": 2}
    ]
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Ordre mis à jour."
}
```

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/admin/challenges/reorder \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "order": [
        {"id": "chal-02", "order": 1},
        {"id": "chal-01", "order": 2}
    ]
  }'
```

---

### 18.11 `POST /admin/challenges/:id/force-unlock`

**Description** : Débloque un challenge pour une équipe spécifique.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "teamId": "team-01"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Challenge débloqué pour l'équipe."
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/force-unlock \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "teamId": "team-01"
  }'
```

---

### 18.12 `POST /admin/challenges/:id/reset-solves`

**Description** : Réinitialise les solves d'un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Solves réinitialisés."
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/reset-solves \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 18.13 `GET /admin/challenges/:id/flags`

**Description** : Liste les flags dynamiques générés pour un challenge.

**Authentification** : Requise + rôle admin.

**Headers** :
```
Authorization: Bearer eyJhbGciOi...
```

**Réponse 200** :
```json
[
    {
        "id": "dflag-001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "flagValue": "CTF{DYN_01_1_a3f8b2c1}",
        "generation": 1,
        "generatedAt": "2026-10-16T18:00:00.000Z",
        "expiresAt": "2026-10-16T19:00:00.000Z",
        "isActive": true
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01/flags \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 18.14 `POST /admin/challenges/:id/regenerate-flag`

**Description** : Régénère les flags dynamiques d'un challenge.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "targetMode": "single",
    "teamId": "team-01",
    "applyMode": "live_update"
}
```

**Modes** :
- `targetMode: "all"` → toutes les équipes
- `targetMode: "selected"` + `teamIds: [...]` → sélection
- `targetMode: "single"` + `teamId: "..."` → équipe unique

**Apply modes** :
- `live_update` : flag régénéré sans notification
- `restart_challenge` : notifie les équipes concernées

**Réponse 200** :
```json
{
    "success": true,
    "message": "1 flag(s) régénéré(s).",
    "regeneration": {
        "challengeId": "chal-01",
        "regeneratedCount": 1,
        "results": [
            {
                "teamId": "team-01",
                "flag": "CTF{DYN_01_1_x9y8z7w6}",
                "success": true
            }
        ]
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/regenerate-flag \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "targetMode": "single",
    "teamId": "team-01",
    "applyMode": "live_update"
  }'
```

---

## 19. Administration — Sites fictifs & templates

### 19.1 Templates de sites

#### 19.1.1 `GET /admin/site-templates`

**Description** : Liste tous les templates de sites.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "id": "tpl-login",
        "name": "Page de connexion",
        "description": "Formulaire de connexion classique",
        "category": "authentication",
        "isSystem": true,
        "variablesSchema": {
            "title": {"type": "string", "default": "Connexion", "label": "Titre"},
            "form_action": {"type": "string", "default": "/login", "label": "Action du formulaire"},
            "submit_text": {"type": "string", "default": "Se connecter", "label": "Texte du bouton"}
        },
        "createdAt": "2026-10-16T18:00:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/site-templates \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

#### 19.1.2 `GET /admin/site-templates/:templateId`

**Description** : Récupère un template complet.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
{
    "id": "tpl-login",
    "name": "Page de connexion",
    "description": "Formulaire de connexion classique",
    "category": "authentication",
    "htmlTemplate": "<!DOCTYPE html>...",
    "cssTemplate": "body { ... }",
    "jsTemplate": "console.log('hello');",
    "variablesSchema": {...},
    "isSystem": true
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/site-templates/tpl-login \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

#### 19.1.3 `POST /admin/site-templates`

**Description** : Crée un template custom.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "name": "Login Page Custom",
    "description": "Variante personnalisée",
    "category": "authentication",
    "htmlTemplate": "<!DOCTYPE html>...",
    "cssTemplate": "body { ... }",
    "jsTemplate": "console.log('hello');",
    "variablesSchema": {
        "title": {"type": "string", "default": "Login"}
    }
}
```

**Réponse 201** :
```json
{
    "success": true,
    "message": "Template créé.",
    "template": {
        "id": "tpl-custom-01",
        "name": "Login Page Custom",
        "category": "authentication"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/site-templates \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Login Page Custom",
    "htmlTemplate": "<!DOCTYPE html>...",
    "category": "authentication"
  }'
```

---

#### 19.1.4 `PUT /admin/site-templates/:templateId`

**Description** : Met à jour un template custom.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**🔒 Sécurité** : Les templates système (`isSystem: true`) ne peuvent pas être modifiés.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Template mis à jour.",
    "template": {
        "id": "tpl-custom-01",
        "name": "Login Page Custom v2"
    }
}
```

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/admin/site-templates/tpl-custom-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Login Page Custom v2"
  }'
```

---

#### 19.1.5 `DELETE /admin/site-templates/:templateId`

**Description** : Supprime un template custom.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**🔒 Sécurité** : Les templates système ne peuvent pas être supprimés. Un template utilisé par des sites ne peut pas être supprimé.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Template supprimé."
}
```

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/admin/site-templates/tpl-custom-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 19.2 Sites

#### 19.2.1 `GET /admin/sites`

**Description** : Liste tous les sites.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "id": "site-01",
        "name": "Portail RH",
        "mode": "config",
        "templateName": "Page de connexion",
        "entryPoint": "index.html",
        "deployments": [
            {"networkId": "net-binome-01", "domain": "rh.lab", "deployed": true},
            {"networkId": "net-binome-02", "domain": "rh.lab", "deployed": true}
        ],
        "createdAt": "2026-10-16T18:00:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/sites \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

#### 19.2.2 `GET /admin/sites/:siteId`

**Description** : Récupère les détails d'un site.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
{
    "id": "site-01",
    "name": "Portail RH",
    "mode": "config",
    "templateId": "tpl-login",
    "templateName": "Page de connexion",
    "entryPoint": "index.html",
    "deployments": [...],
    "filesCount": 0,
    "config": {
        "title": "Portail RH - Connexion",
        "metaDescription": "Accès employé",
        "variables": {
            "form_action": "/login",
            "submit_text": "Accéder"
        },
        "robotsTxt": "User-agent: *\nDisallow: /admin/",
        "extraJson": {"users": ["admin", "guest"]},
        "readmeMd": "# Documentation\n..."
    },
    "createdAt": "2026-10-16T18:00:00.000Z"
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

#### 19.2.3 `POST /admin/sites`

**Description** : Crée un nouveau site.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "name": "Portail RH",
    "mode": "config",
    "templateId": "tpl-login",
    "entryPoint": "index.html"
}
```

**Réponse 201** :
```json
{
    "success": true,
    "message": "Site créé.",
    "site": {
        "id": "site-01",
        "name": "Portail RH",
        "mode": "config"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/sites \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Portail RH",
    "mode": "config",
    "templateId": "tpl-login"
  }'
```

---

#### 19.2.4 `PUT /admin/sites/:siteId`

**Description** : Met à jour un site.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload (mode config)** :
```json
{
    "name": "Portail RH v2",
    "config": {
        "title": "Portail RH - Connexion",
        "metaDescription": "Accès employé",
        "variables": {
            "form_action": "/login",
            "submit_text": "Accéder"
        },
        "robotsTxt": "User-agent: *\nDisallow: /admin/",
        "extraJson": {"users": ["admin", "guest"]},
        "readmeMd": "# Documentation\n..."
    }
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Site mis à jour.",
    "site": {
        "id": "site-01",
        "name": "Portail RH v2"
    }
}
```

**Exemple curl** :
```bash
curl -X PUT http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Portail RH v2"
  }'
```

---

#### 19.2.5 `DELETE /admin/sites/:siteId`

**Description** : Supprime un site.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**🔒 Sécurité** : Le site doit être undéployé avant suppression.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Site supprimé."
}
```

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

#### 19.2.6 `POST /admin/sites/:siteId/upload`

**Description** : Upload une archive ZIP (mode upload uniquement).

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload (multipart)** :
- `archive` (requis) : fichier ZIP, max 50 MB

**Réponse 200** :
```json
{
    "success": true,
    "message": "Archive décompressée avec succès.",
    "upload": {
        "filesCount": 15,
        "files": [
            {
                "id": "file-01",
                "path": "/index.html",
                "mimeType": "text/html",
                "sizeBytes": 2048
            }
        ],
        "hasEntryPoint": true
    }
}
```

**🔒 Protection Zip Slip** : Validation stricte des chemins (voir section 2.2.6).

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/upload \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F "archive=@site.zip"
```

---

#### 19.2.7 `POST /admin/sites/:siteId/files`

**Description** : Upload un fichier unique (mode upload).

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: multipart/form-data
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload (multipart)** :
- `file` (requis) : fichier, max 10 MB

**Réponse 200** :
```json
{
    "success": true,
    "message": "Fichier ajouté.",
    "file": {
        "id": "file-02",
        "path": "/style.css",
        "mimeType": "text/css",
        "sizeBytes": 1024
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/files \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F "file=@style.css"
```

---

#### 19.2.8 `DELETE /admin/sites/:siteId/files/:fileId`

**Description** : Supprime un fichier d'un site.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Fichier supprimé."
}
```

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/admin/sites/site-01/files/file-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

#### 19.2.9 `POST /admin/sites/:siteId/deploy`

**Description** : Déploie un site sur un ou plusieurs réseaux.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "networkIds": ["all"],
    "domain": "rh.lab",
    "configOverride": {
        "challengeId": "chal-01"
    },
    "applyMode": "live_update"
}
```

**Modes** :
- `networkIds: ["all"]` → déploiement sur tous les réseaux
- `networkIds: ["net-binome-01", "net-binome-02"]` → réseaux spécifiques
- `applyMode: "live_update"` → pas de notification
- `applyMode: "restart_challenge"` → notifie les équipes

**🔒 Limites** : 20 sites max par réseau, 100 fichiers max par site.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Déploiement terminé.",
    "deployment": {
        "siteId": "site-01",
        "results": [
            {
                "networkId": "net-binome-01",
                "success": true,
                "domain": "rh.lab",
                "deployedAt": "2026-10-16T18:30:00.000Z"
            }
        ]
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/deploy \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "networkIds": ["all"],
    "domain": "rh.lab",
    "configOverride": {"challengeId": "chal-01"},
    "applyMode": "live_update"
  }'
```

---

#### 19.2.10 `POST /admin/sites/:siteId/undeploy`

**Description** : Retire un site d'un ou plusieurs réseaux.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "networkIds": ["net-binome-01"]
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Retrait terminé.",
    "deployment": {
        "siteId": "site-01",
        "results": [
            {
                "networkId": "net-binome-01",
                "success": true
            }
        ]
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/undeploy \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "networkIds": ["net-binome-01"]
  }'
```

---

#### 19.2.11 `GET /admin/sites/:siteId/preview`

**Description** : Prévisualise le HTML rendu d'un site.

**Authentification** : Requise + rôle admin.

**Réponse** : HTML rendu (Content-Type: text/html)

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/sites/site-01/preview \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 20. Administration — Utilisateurs & Équipes

### 20.1 `GET /admin/users`

**Description** : Liste tous les utilisateurs.

**Authentification** : Requise + rôle admin.

**Query params** :
- `search` (optionnel) : recherche par username/fullName/email
- `role` (optionnel) : filtre par rôle (`user` ou `admin`)
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)

**Réponse 200** :
```json
{
    "total": 42,
    "page": 1,
    "limit": 50,
    "users": [
        {
            "id": "u-101",
            "username": "elysee_jjc",
            "fullName": "Jean Jacques Codo",
            "email": "jjc@insti.binome.bj",
            "role": "user",
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "createdAt": "2026-10-16T18:00:00.000Z",
            "lastLogin": "2026-10-16T18:50:00.000Z",
            "isBanned": false
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/admin/users?search=elysee&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 20.2 `POST /admin/users/:id/ban`

**Description** : Bannit un utilisateur.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "reason": "Triche détectée"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "user": {
        "id": "u-101",
        "username": "elysee_jjc",
        "isBanned": true
    }
}
```

**Effets de bord** :
- Tous les refresh tokens sont révoqués
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/ban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "reason": "Triche détectée"
  }'
```

---

### 20.3 `POST /admin/users/:id/unban`

**Description** : Débannit un utilisateur.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "user": {
        "id": "u-101",
        "username": "elysee_jjc",
        "isBanned": false
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/unban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 20.4 `POST /admin/users/:id/reset-password`

**Description** : Réinitialise le mot de passe d'un utilisateur.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "newPassword": "TempPassword2026!",
    "forceChangeOnLogin": true
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Mot de passe réinitialisé."
}
```

**Effets de bord** :
- Tous les refresh tokens sont révoqués
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/reset-password \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "newPassword": "TempPassword2026!",
    "forceChangeOnLogin": true
  }'
```

---

### 20.5 `POST /admin/users/:id/force-logout`

**Description** : Force la déconnexion d'un utilisateur.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "revokedCount": 3
}
```

**Effets de bord** :
- Tous les refresh tokens sont révoqués
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/force-logout \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 20.6 `GET /admin/teams`

**Description** : Liste toutes les équipes.

**Authentification** : Requise + rôle admin.

**Query params** :
- `search` (optionnel) : recherche par nom
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)

**Réponse 200** :
```json
{
    "total": 12,
    "page": 1,
    "limit": 50,
    "teams": [
        {
            "id": "team-01",
            "name": "CyberHackers",
            "captainName": "elysee_jjc",
            "membersCount": 3,
            "maxMembers": 4,
            "dissolvedAt": null,
            "createdAt": "2026-10-16T18:10:00.000Z"
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/admin/teams?search=cyber&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 20.7 `DELETE /admin/teams/:id`

**Description** : Supprime une équipe.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Équipe supprimée."
}
```

**Effets de bord** :
- Tous les membres sont libérés
- Toutes les demandes/invitations pending → `expired`
- Notifications envoyées aux membres

**Exemple curl** :
```bash
curl -X DELETE http://ctf.local/api/v1/admin/teams/team-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

---

### 20.8 `POST /admin/teams/:id/force-member`

**Description** : Ajoute de force un membre à une équipe.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "userId": "u-105"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "Membre ajouté de force."
}
```

**Effets de bord** :
- Si l'utilisateur est déjà dans une équipe, il est retiré de l'ancienne
- Notification envoyée à l'utilisateur

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/teams/team-01/force-member \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "userId": "u-105"
  }'
```

---

## 21. Administration — Réseau

### 21.1 `GET /admin/networks`

**Description** : Liste tous les réseaux virtuels disponibles.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "id": "net-binome-01",
        "name": "Réseau Binôme 01",
        "description": "Réseau isolé pour le binôme 01",
        "sitesCount": 2,
        "maxSites": 20
    },
    {
        "id": "net-binome-02",
        "name": "Réseau Binôme 02",
        "description": "Réseau isolé pour le binôme 02",
        "sitesCount": 1,
        "maxSites": 20
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/networks \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 21.2 `GET /admin/network/map`

**Description** : Récupère la map réseau (ARP + DHCP leases).

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "ip": "192.168.1.15",
        "mac": "00:1A:2B:3C:4D:5E",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "username": "elysee_jjc",
        "hostname": "jjc-laptop",
        "status": "active",
        "lastSeen": "2026-10-16T18:50:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/network/map \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 21.3 `GET /admin/network/banned`

**Description** : Liste les adresses MAC bannies.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "id": "ban-001",
        "mac": "AA:BB:CC:DD:EE:FF",
        "reason": "IP_SPOOFING_ATTEMPT",
        "bannedAt": "2026-10-16T18:45:00.000Z",
        "bannedBy": "admin"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/network/banned \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 21.4 `POST /admin/network/ban`

**Description** : Bannit une adresse MAC.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "macAddress": "AA:BB:CC:DD:EE:FF",
    "reason": "IP_SPOOFING_ATTEMPT"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "ban": {
        "id": "ban-001",
        "mac": "AA:BB:CC:DD:EE:FF",
        "bannedAt": "2026-10-16T18:45:00.000Z"
    }
}
```

**Effets de bord** :
- Règle iptables ajoutée
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/network/ban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "macAddress": "AA:BB:CC:DD:EE:FF",
    "reason": "IP_SPOOFING_ATTEMPT"
  }'
```

---

### 21.5 `POST /admin/network/unban`

**Description** : Débannit une adresse MAC.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "macAddress": "AA:BB:CC:DD:EE:FF"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "message": "MAC débannie."
}
```

**Effets de bord** :
- Règle iptables supprimée
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/network/unban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "macAddress": "AA:BB:CC:DD:EE:FF"
  }'
```

---

## 22. Administration — Sécurité & Audit

### 22.1 `GET /admin/security/logs`

**Description** : Liste les logs de sécurité.

**Authentification** : Requise + rôle admin.

**Query params** :
- `severity` (optionnel) : filtre par sévérité (`low`, `medium`, `high`, `critical`)
- `type` (optionnel) : filtre par type
- `resolved` (optionnel) : filtre par état (`true` ou `false`)
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)

**Réponse 200** :
```json
{
    "total": 15,
    "page": 1,
    "limit": 50,
    "entries": [
        {
            "id": "log-501",
            "timestamp": "2026-10-16T18:42:10.000Z",
            "type": "IP_SPOOFING_ATTEMPT",
            "severity": "high",
            "teamId": "team-02",
            "teamName": "RootExploit",
            "username": null,
            "ip": "192.168.1.99",
            "mac": "AA:BB:CC:DD:EE:FF",
            "message": "Soumission depuis une IP non associée au bail DHCP.",
            "metadata": null,
            "resolved": false,
            "resolvedAt": null,
            "resolvedBy": null
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/admin/security/logs?severity=high&resolved=false&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 22.2 `POST /admin/security/logs/:id/resolve`

**Description** : Marque un log de sécurité comme résolu.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
{
    "success": true,
    "message": "Alerte de sécurité marquée comme résolue."
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/security/logs/log-501/resolve \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 22.3 `GET /admin/security/audit`

**Description** : Liste les logs d'audit des actions admin.

**Authentification** : Requise + rôle admin.

**Query params** :
- `action` (optionnel) : filtre par action
- `targetType` (optionnel) : filtre par type de cible
- `actorId` (optionnel) : filtre par acteur
- `page` (optionnel) : numéro de page (défaut : 1)
- `limit` (optionnel) : nombre d'éléments par page (défaut : 50, max : 100)

**Réponse 200** :
```json
{
    "total": 342,
    "page": 1,
    "limit": 50,
    "entries": [
        {
            "id": "aud-9001",
            "timestamp": "2026-10-16T19:05:00.000Z",
            "actor": "admin",
            "action": "CHALLENGE_PUBLISHED",
            "targetType": "challenge",
            "targetId": "chal-01",
            "ip": "192.168.1.2",
            "details": {
                "previousStatus": "draft"
            }
        }
    ]
}
```

**Exemple curl** :
```bash
curl "http://ctf.local/api/v1/admin/security/audit?action=CHALLENGE_PUBLISHED&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

## 23. Administration — Conteneurs

### 23.1 `GET /admin/containers`

**Description** : Liste les conteneurs CTF.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "teamId": "team-01",
        "containerName": "ctf-term-01",
        "status": "running",
        "statusRaw": "Up 2 hours",
        "ports": "0.0.0.0:7681->7681/tcp",
        "cpuPercent": 12.4,
        "memoryMb": 128
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/containers \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 23.2 `POST /admin/containers/reset-terminal`

**Description** : Réinitialise le terminal d'une équipe.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "teamId": "team-01"
}
```

**Réponse 200** :
```json
{
    "success": true,
    "teamId": "team-01",
    "containerName": "ctf-term-01"
}
```

**Effets de bord** :
- Conteneur redémarré
- Log de sécurité créé

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/containers/reset-terminal \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "teamId": "team-01"
  }'
```

---

## 24. Administration — Dashboard & Exports

### 24.1 `GET /admin/dashboard`

**Description** : Récupère les statistiques du dashboard admin.

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
{
    "ctfState": "running",
    "uptimeSeconds": 7200,
    "counters": {
        "users": 42,
        "teams": 12,
        "challenges": 15,
        "publishedChallenges": 12,
        "totalSubmissions": 340,
        "correctSubmissions": 89,
        "pendingJoinRequests": 5
    },
    "containers": {
        "running": 12,
        "stopped": 0
    },
    "security": {
        "alertsLastHour": 2,
        "bannedMacs": 1,
        "bannedUsers": 0
    },
    "topTeams": [
        {
            "rank": 1,
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "points": 350
        }
    ]
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/dashboard \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 24.2 `GET /admin/export/scores.csv`

**Description** : Exporte les scores en CSV.

**Authentification** : Requise + rôle admin.

**Réponse** : Fichier CSV brut

**Headers** :
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="scores.csv"
```

**Contenu CSV** :
```csv
rank,team_id,team_name,points,solved_count,last_solve
1,team-01,CyberHackers,350,3,2026-10-16T18:40:00Z
2,team-02,RootExploit,100,1,2026-10-16T18:20:00Z
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/export/scores.csv \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o scores.csv
```

---

### 24.3 `GET /admin/export/submissions.csv`

**Description** : Exporte toutes les soumissions en CSV.

**Authentification** : Requise + rôle admin.

**Réponse** : Fichier CSV brut

**Headers** :
```
Content-Type: text/csv; charset=utf-8
Content-Disposition: attachment; filename="submissions.csv"
```

**Contenu CSV** :
```csv
id,team_id,team_name,challenge_id,challenge_title,user_id,username,flag_submitted,is_correct,points_earned,is_first_blood,created_at
sub-9001,team-01,CyberHackers,chal-01,Portail RH,u-101,elysee_jjc,CTF{...},1,100,1,2026-10-16T18:35:00Z
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/export/submissions.csv \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o submissions.csv
```

---

## 25. Messages système

### 25.1 `GET /system/messages`

**Description** : Récupère les messages système actifs.

**Authentification** : Optionnelle (route publique).

**🔒 Filtrage automatique** par `targetAudience` :
- `all` → visible par tous
- `team:team-01` → visible uniquement par l'équipe `team-01`
- `user:u-101` → visible uniquement par l'utilisateur `u-101`

**Réponse 200** :
```json
{
    "success": true,
    "systemStatus": "operational",
    "messages": [
        {
            "id": "msg-001",
            "title": "Pause de Compétition",
            "message": "Suspension à 20h00 pour maintenance réseau de 10 minutes.",
            "severity": "warning",
            "displayType": "banner",
            "isDismissible": false,
            "createdAt": "2026-10-16T18:55:00.000Z"
        },
        {
            "id": "msg-002",
            "title": "Nouvelle Épreuve Disponible!",
            "message": "Le Challenge #5 vient d'être débloqué.",
            "severity": "info",
            "displayType": "toast",
            "isDismissible": true,
            "createdAt": "2026-10-16T19:00:00.000Z"
        }
    ]
}
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/system/messages
```

---

### 25.2 `GET /admin/system/messages`

**Description** : Liste tous les messages système (admin).

**Authentification** : Requise + rôle admin.

**Réponse 200** :
```json
[
    {
        "id": "msg-001",
        "title": "Pause de Compétition",
        "message": "Suspension à 20h00...",
        "severity": "warning",
        "displayType": "banner",
        "isDismissible": false,
        "targetAudience": "all",
        "createdBy": "admin",
        "createdAt": "2026-10-16T18:55:00.000Z"
    }
]
```

**Exemple curl** :
```bash
curl http://ctf.local/api/v1/admin/system/messages \
  -H "Authorization: Bearer eyJhbGciOi..."
```

---

### 25.3 `POST /admin/system/messages`

**Description** : Crée un message système.

**Authentification** : Requise + rôle admin OU `X-Admin-Key`.

**Headers** :
```
Content-Type: application/json
Authorization: Bearer eyJhbGciOi...
X-Admin-Key: MasterAdminKey2026!
```

**Payload** :
```json
{
    "title": "Annonce Importante",
    "message": "Un indice gratuit a été ajouté sur 'Portail RH'.",
    "severity": "info",
    "displayType": "toast",
    "isDismissible": true,
    "targetAudience": "all"
}
```

**Valeurs de `targetAudience`** :
- `"all"` → tous les utilisateurs
- `"team:team-01"` → équipe spécifique
- `"user:u-101"` → utilisateur spécifique

**Réponse 201** :
```json
{
    "success": true,
    "message": "Message système créé et diffusé.",
    "systemMessage": {
        "id": "msg-003",
        "title": "Annonce Importante",
        "createdAt": "2026-10-16T19:05:00.000Z"
    }
}
```

**Exemple curl** :
```bash
curl -X POST http://ctf.local/api/v1/admin/system/messages \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Annonce Importante",
    "message": "Un indice gratuit a été ajouté sur '\''Portail RH'\''."

```