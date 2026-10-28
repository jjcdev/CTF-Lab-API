# Documentation API — Plateforme CTF-Lab

Version API : 3.2
Auteur : @jjc
Date : 28 Octobre 2026
Base URL : `/api/v1`
Format d'erreur : Universel structuré
Préfixe d'authentification : `Authorization: Bearer <token>`

---

## Table des matières

1. Métadonnées et changelog
2. Principes généraux et sécurité
3. Modèle de menace CTF
4. Conventions et codes HTTP
5. Format d'erreur universel
6. Catalogue des codes d'erreur
7. Authentification et profils
8. Notifications personnelles
9. Équipes — cycle de vie complet
10. Demandes d'adhésion et invitations
11. Challenges — workspace candidat
12. Contraintes d'équipe par challenge
13. Indices (hints)
14. Terminal WebSocket
15. Sites fictifs et flags dynamiques
16. OSINT
17. Scoreboard
18. Administration — paramètres globaux
19. Administration — challenges
20. Administration — sites fictifs et templates
21. Administration — utilisateurs et équipes
22. Administration — réseau
23. Administration — sécurité et audit
24. Administration — conteneurs
25. Administration — dashboard et exports
26. Messages système
27. Santé et statut
28. Modèle de données
29. Système de templates filesystem
30. Variables d'environnement
31. Annexe — index complet des routes

---

## 1. Métadonnées et changelog

### 1.1 Informations produit

| Champ | Valeur |
|-------|--------|
| Nom | CTF-Lab |
| Version API | 3.2 |
| Auteur | @jjc |
| Date publication | 28 Octobre 2026 |
| Licence | Propriétaire — usage éducatif interne |
| Contact | admin@ctf.local |

### 1.2 Changelog v3.1 → v3.2

Sécurité et robustesse :

| # | Modification | Justification |
|---|--------------|---------------|
| 1 | Champ `binome_number` sur `Team`, nullable, unique | Association équipe-réseau physique |
| 2 | Protection read-only des templates filesystem via API | Séparation source (disque) / instances (DB) |
| 3 | Correction FK `sites.template_id` : contrainte supprimée | Autorise les IDs de template filesystem |
| 4 | `FlagAccessToken.site_id` nullable | Flags dynamiques sans site associé |
| 5 | Correction `randomBytes` manquant dans `flagAdminService` | Régénération de flags fonctionnelle |
| 6 | `seedSystemTemplates` neutralisé | Plus de recréation des `tpl-*` legacy en DB |

Fonctionnel :

| # | Modification | Justification |
|---|--------------|---------------|
| 7 | Système de templates filesystem (`backend/templates/`) | Templates réutilisables sans duplication |
| 8 | Manifeste `template.config.json` par template | Déclaration point d'entrée et variables |
| 9 | Substitution `{{var}}` (échappée) et `{{{var}}}` (brute) | Rendu sécurisé avec HTML riche |
| 10 | Fusion variables site et manifeste sans matérialisation disque | Instances multiples sans copie |
| 11 | Route `GET /admin/networks` | Liste de tous les réseaux configurés |
| 12 | Route `POST /admin/teams` accepte `captainUsername` et `binomeNumber` | Création d'équipes par binôme |
| 13 | Route `PUT /admin/teams/:id/binome` | Réassignation de binôme |
| 14 | Route `GET /admin/users/search/by-username/:username` | Lookup pour scripts admin |
| 15 | Route `GET /challenges/:id/files/:fileId` | Téléchargement attachments |
| 16 | Routes OSINT candidat : `/challenges/:id/osint/*` | Recherche, vérification, graphe |
| 17 | Routes OSINT admin : `/admin/challenges/:id/osint/*` | Configuration et review de preuves |
| 18 | Champ `canMyTeamStart` dans `GET /challenges` | Aide à la décision frontend |
| 19 | Champ `platformName` dans `/health` et `/admin/dashboard` | Cohérence frontend |
| 20 | Route `/system/health` (alternative à `/api/v1/health`) | Double point de contrôle |

Corrections d'incohérences :

| # | Correction |
|---|------------|
| 21 | `attemptsRemaining` clarifié : décrémenté par équipe |
| 22 | `calculatedLevel` clarifié : niveau du challenge |
| 23 | `currentLevel` clarifié : niveau max atteint par l'équipe |
| 24 | `GET /teams` expose `requiresJoinCode` et `acceptsJoinRequests` |
| 25 | Cycle de vie du token `X-CTF-Token` documenté explicitement |

---

## 2. Principes généraux et sécurité

### 2.1 Règles fondamentales

| Règle | Description | Implémentation |
|-------|-------------|----------------|
| Air-gap strict | Aucun appel externe | Pas de CDN, DNS local |
| JWT double token | Access 15 min, refresh 7 jours rotatif | HS256, refresh hashé SHA256 en BDD |
| RBAC | Rôles `user`, `captain` (via team), `admin` | Middlewares `requireRole`, `requireTeamCaptain`, `requireAdmin` |
| Auth admin hybride | JWT admin + header `X-Admin-Key` en complément | `requireAdminAccess` exige les deux |
| Masquage conditionnel | Contenus sensibles masqués si `locked` | `context`, `instructions`, `targetConfig`, `attachments`, `flagConfig`, texte d'indice |
| Double confirmation | Actions sensibles exigent mot de passe ou clé | Vérification bcrypt côté serveur |
| WebSocket sécurisé | `wss://` obligatoire, token via `Sec-WebSocket-Protocol` | Certificat auto-signé |
| Rate limiting | Redis distribué, seuils par endpoint | `createLimiter` |
| Politique mot de passe | Min 8 caractères, complexité | Validation serveur et frontend |
| Verrouillage compte | 10 échecs login → 15 min | Compteur Redis |
| Audit trail | Toutes actions admin tracées | Table `audit_logs` |
| Protection Zip Slip | Validation stricte des chemins | Refus `..`, `/`, `\0`, caractères spéciaux |
| CSP stricte | Content-Security-Policy sur toutes réponses | Helmet |
| Domaines séparés | Plateforme `ctf.local`, sites `*.lab` | Isolation XSS |

### 2.2 Politique de mot de passe

Définie dans `lib/constants.js` (`PASSWORD_POLICY`) :

- Longueur minimale : 8 caractères
- Au moins une majuscule, une minuscule, un chiffre, un caractère spécial parmi `!@#$%^&*(),.?":{}|<>`

Validation serveur : `services/authService.js` → `validatePasswordStrength(password)`
Validation frontend : schéma Yup dans chaque formulaire.

Violation retourne `AUTH_WEAK_PASSWORD` (422) avec liste des règles manquantes dans `details`.

### 2.3 Verrouillage de compte

| Paramètre | Valeur |
|-----------|--------|
| Tentatives max avant verrouillage | 10 |
| Durée de verrouillage | 15 minutes |
| Clé Redis (compteur échecs) | `login:fail:<username>` |
| Clé Redis (statut verrou) | `login:status:locked:<username>` |
| TTL | 900 secondes |
| Réinitialisation | Après login réussi |

### 2.4 Rate limiting par endpoint

| Endpoint | Fenêtre | Max | Clé |
|----------|---------|-----|-----|
| `POST /auth/login` | 15 min | 5 | `login:<ip>:<username>` |
| `POST /auth/register` | 1 heure | 3 | `register:<ip>` |
| `POST /challenges/:id/submit` | 1 min | 10 | `submit:<userId>` |
| `POST /teams/join` | 1 min | 3 | `join:req:<userId>` |
| Global | 1 min | 100 | `<ip>` |
| `GET /scoreboard/*` | 1 min | 60 | `<ip>` |

Rate limiting additionnel sur les soumissions de flag : `rate_limit_seconds` (défaut 15) entre deux soumissions par équipe et par challenge, via clé `submit:rate:<teamId>:<challengeId>`.

En-têtes de réponse :

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 45
```

### 2.5 Rotation des refresh tokens

1. Login : génération refresh token (7 jours)
2. Chaque appel `POST /auth/refresh` :
   - Vérifie le token
   - Marque l'ancien `revoked: true`, `replaced_by: <newTokenId>`
   - Génère un nouveau refresh token dans la même `family_id`
   - Retourne le nouveau
3. Réutilisation d'un token révoqué :
   - Détection de vol
   - Révocation de toute la famille
   - Déconnexion forcée
   - Log `REFRESH_TOKEN_REUSE_DETECTED`

Stockage :
- Token brut : jamais persisté
- Hash SHA256 : stocké dans `refresh_tokens.token_hash`
- Famille : `refresh_tokens.family_id`

### 2.6 Protection CSRF

- `accessToken` stocké en mémoire JavaScript (variable Zustand côté front)
- `refreshToken` retourné dans le JSON de réponse (implémentation actuelle, non cookie HttpOnly)
- Toutes les routes mutatives vérifient l'origine via CORS
- Pas de CSRF token explicite, JWT dans header suffit

Recommandation frontend : stocker le refresh token en cookie HttpOnly SameSite=Strict Secure côté client pour renforcer.

### 2.7 Protection Zip Slip

Validation avant décompression :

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

Application : `POST /admin/challenges` (webArchive), `POST /admin/sites/:siteId/upload`.

Erreur : `ZIP_SLIP_DETECTED` (400).

### 2.8 Content Security Policy

En-têtes Helmet appliqués :

```javascript
contentSecurityPolicy: {
    directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'", 'ws:', 'wss:'],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'self'"],
        frameAncestors: ["'none'"],
    },
}
```

En-têtes additionnels : `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

### 2.9 Anti-multi-comptes

Prévu mais non implémenté en v3.2. Table `user_macs` réservée, non utilisée par le flow auth actuel.

---

## 3. Modèle de menace CTF

### 3.1 Contexte

Un CTF air-gapped n'est pas une application web classique. Les utilisateurs sont des attaquants compétents avec accès réseau direct.

| Contrainte | Application classique | CTF air-gapped |
|-----------|----------------------|----------------|
| Utilisateurs | Clients de confiance | Attaquants compétents |
| Réseau | Internet filtré | LAN partagé, accès direct |
| Objectif | Fournir un service | Être attaqué, rester équitable |
| Tolérance abus | Moyenne | Zéro |
| Surface | Frontend + API | Frontend + API + conteneurs + sites + réseau |

### 3.2 Vecteurs mitigés

| Vecteur | Risque | Mitigation |
|---------|--------|------------|
| Sniffing WebSocket | Élevé | `wss://` obligatoire |
| Vol de flag via XSS | Élevé | Token usage unique, lié IP/MAC |
| Brute force flags | Moyen | Rate limiting, `attemptsAllowed` |
| Manipulation scoreboard | Critique | Freeze, audit trail |
| Fuite adminKey | Critique | Header, jamais payload |
| XSS via site fictif | Élevé | Domaine séparé `*.lab`, CSP |
| Zip Slip | Moyen | Validation chemins |
| Timing attack login | Faible | Comparaison temps constant |
| CSRF | Moyen | JWT header, SameSite |

### 3.3 Modèle de menace des sites fictifs

Les sites fictifs sont volontairement vulnérables, mais le token d'accès au flag ne doit pas être exploitable par une autre équipe.

Solution :
1. Token à usage unique (TTL 30 secondes)
2. Token lié IP/MAC
3. Token obtenu via `/api/v1/challenges/:id/flag/token`
4. Site fictif servi sur domaine séparé `*.lab` (isolation cookies)

Flux :

```
1. Candidat accède à http://challenge1.lab
2. Le site appelle GET /api/v1/challenges/:id/flag/token
3. Backend identifie l'équipe via IP source
4. Backend génère token usage unique (TTL 30s)
5. Site appelle GET /api/v1/challenges/:id/flag avec le token
6. Backend valide et retourne le flag
7. Token marqué used = true
```

---

## 4. Conventions et codes HTTP

### 4.1 Conventions

| Convention | Description |
|------------|-------------|
| Timestamps | ISO 8601 UTC |
| IDs | Chaînes opaques préfixées |
| Uploads | `multipart/form-data` |
| Autres | `application/json` |
| Pagination | `?page=1&limit=50` (défaut page 1, limit 50, max 100) |
| Tri | Query params selon endpoint |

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
| `tpl-` | SiteTemplate DB | `tpl-2AxHa3SM` |
| `ftok-` | FlagAccessToken | `ftok-abc123` |
| `dflag-` | DynamicFlag | `dflag-001` |
| `att-` | ChallengeAttachment | `att-001` |
| `cstart-` | ChallengeStart | `cstart-001` |
| `csub-` | ChallengeSubmission | `csub-001` |
| `tm-` | TeamMember | `tm-001` |
| `fam-` | Famille refresh token | `fam-001` |
| `tok-` | JWT jti | `tok-001` |
| `set-` | Setting | `set-001` |

### 4.3 Codes HTTP

| Code | Signification |
|------|---------------|
| 200 | Succès |
| 201 | Ressource créée |
| 202 | Accepté (workflow asynchrone) |
| 400 | Payload invalide |
| 401 | Non authentifié |
| 403 | Interdit |
| 404 | Introuvable |
| 409 | Conflit logique |
| 410 | Ressource expirée |
| 413 | Fichier trop volumineux |
| 422 | Validation sémantique |
| 429 | Rate-limit atteint |
| 500 | Erreur interne |
| 503 | Service indisponible (CTF, maintenance) |

### 4.4 En-têtes standards

| En-tête | Direction | Description |
|---------|-----------|-------------|
| `Authorization` | Request | `Bearer <accessToken>` |
| `X-Admin-Key` | Request | Clé admin (en complément du JWT) |
| `X-CTF-Token` | Request | Token d'accès flag dynamique |
| `X-Team-ID` | Request | Accepté par CORS, non utilisé |
| `X-RateLimit-*` | Response | Limites de requêtes |
| `Content-Type` | Request/Response | JSON ou multipart |
| `Sec-WebSocket-Protocol` | WebSocket | Token WS |

---

## 5. Format d'erreur universel

### 5.1 Structure

```json
{
    "success": false,
    "error": {
        "code": "AUTH_INVALID_CREDENTIALS",
        "title": "Identifiants incorrects",
        "message": "Identifiants incorrects.",
        "severity": "warning",
        "displayType": "toast",
        "timestamp": "2026-10-28T15:00:00.000Z",
        "details": null
    }
}
```

### 5.2 Champs

| Champ | Type | Description |
|-------|------|-------------|
| `success` | boolean | `false` |
| `error.code` | string | Code machine stable |
| `error.title` | string | Titre lisible |
| `error.message` | string | Message détaillé |
| `error.severity` | string | `info`, `warning`, `error`, `critical` |
| `error.displayType` | string | `toast`, `modal`, `banner` |
| `error.timestamp` | string | ISO 8601 UTC |
| `error.details` | object/array | Optionnel, souvent tableau par champ |

### 5.3 Sévérités et types d'affichage

| Sévérité | Usage | Affichage recommandé |
|----------|-------|---------------------|
| `info` | Information neutre | Toast bleu, auto-dismiss |
| `warning` | Avertissement | Toast orange, auto-dismiss |
| `error` | Erreur bloquante | Modal rouge |
| `critical` | Erreur critique | Modal rouge + log admin |

---

## 6. Catalogue des codes d'erreur

### 6.1 Authentification

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `AUTH_TOKEN_EXPIRED` | 401 | info | toast | Access token expiré |
| `AUTH_INVALID_CREDENTIALS` | 401 | warning | toast | Identifiants ou token invalides |
| `AUTH_REFRESH_INVALID` | 401 | warning | modal | Refresh token révoqué ou réutilisé |
| `AUTH_ACCOUNT_LOCKED` | 429 | warning | modal | Compte verrouillé |
| `AUTH_WEAK_PASSWORD` | 422 | warning | modal | Mot de passe hors politique |
| `MULTI_ACCOUNT_DETECTED` | 409 | error | modal | MAC déjà associée (non implémenté v3.2) |

### 6.2 Autorisation

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `FORBIDDEN_ADMIN_ONLY` | 403 | error | modal | Route admin |
| `NOT_TEAM_CAPTAIN` | 403 | warning | modal | Action capitaine |
| `NOT_TEAM_MEMBER` | 403 | warning | modal | Hors équipe |

### 6.3 Conflits

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `ALREADY_IN_TEAM` | 409 | warning | modal | Déjà membre |
| `CAPTAIN_CANNOT_LEAVE` | 409 | warning | modal | Transfert requis |
| `TEAM_FULL` | 409 | warning | toast | Max membres atteint |
| `TEAM_NAME_TAKEN` | 409 | warning | toast | Nom indisponible |
| `USERNAME_TAKEN` | 409 | warning | toast | Pseudo indisponible |
| `EMAIL_TAKEN` | 409 | warning | toast | Email utilisé |

### 6.4 Adhésions et invitations

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `JOIN_REQUEST_RATE_LIMITED` | 429 | warning | toast | Trop de demandes |
| `JOIN_REQUEST_EXPIRED` | 410 | info | toast | Demande expirée |
| `JOIN_REQUEST_ALREADY_DECIDED` | 409 | warning | toast | Demande traitée |
| `INVITATION_EXPIRED` | 410 | info | toast | Invitation expirée |

### 6.5 Challenges

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `CHALLENGE_LOCKED` | 403 | info | toast | Challenge verrouillé |
| `CHALLENGE_COMPOSITION_LOCKED` | 409 | warning | modal | Composition figée |
| `CHALLENGE_NOT_STARTED` | 400 | info | toast | Challenge non démarré |
| `HINT_LOCKED` | 403 | info | toast | Indice verrouillé |
| `HINT_ALREADY_UNLOCKED` | 409 | info | toast | Indice débloqué |
| `FLAG_INCORRECT` | 400 | info | toast | Flag erroné |
| `FLAG_TOKEN_MISSING` | 401 | warning | toast | X-CTF-Token absent |
| `FLAG_TOKEN_INVALID` | 401 | warning | toast | Token invalide ou consommé |
| `ATTEMPTS_EXHAUSTED` | 429 | error | modal | Plus de tentatives |

### 6.6 État CTF

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `RATE_LIMITED` | 429 | warning | toast | Rate-limit global |
| `CTF_PAUSED` | 503 | warning | banner | CTF en pause |
| `CTF_FINISHED` | 503 | info | banner | CTF terminé |
| `MAINTENANCE_MODE` | 503 | warning | banner | Maintenance |
| `REGISTRATION_CLOSED` | 403 | warning | modal | Inscriptions fermées |

### 6.7 Système

| Code | HTTP | Sévérité | Display | Signification |
|------|------|----------|---------|---------------|
| `SYSTEM_DATABASE_ERROR` | 500 | critical | modal | Erreur BDD |
| `DOCKER_CONTAINER_FAILURE` | 500 | error | modal | Erreur Docker |
| `FILE_TOO_LARGE` | 413 | warning | toast | Fichier trop gros |
| `INVALID_JSON` | 400 | warning | toast | JSON malformé |
| `ROUTE_NOT_FOUND` | 404 | info | toast | Route inexistante |
| `VALIDATION_ERROR` | 400 | warning | toast | Données invalides |
| `INTERNAL_ERROR` | 500 | critical | modal | Erreur générique |
| `ZIP_SLIP_DETECTED` | 400 | error | modal | Archive dangereuse |

---

## 7. Authentification et profils

### 7.1 POST /auth/register

Crée un compte. Route publique. Rate-limitée à 3 par heure par IP.

Requête :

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

Validation : `username` 3-30 caractères `[a-zA-Z0-9_.-]`, `fullName` 2-100, `email` valide, `password` conforme.

Réponse 201 :

```json
{
    "success": true,
    "message": "Compte créé avec succès.",
    "token": "eyJhbGciOi...",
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
        "createdAt": "2026-10-28T18:00:00.000Z"
    }
}
```

Erreurs : `VALIDATION_ERROR`, `USERNAME_TAKEN`, `EMAIL_TAKEN`, `AUTH_WEAK_PASSWORD`, `REGISTRATION_CLOSED`.

### 7.2 POST /auth/login

Authentifie un utilisateur. Route publique. Rate-limitée à 5 par 15 min par (IP + username).

Requête :

```bash
curl -X POST http://ctf.local/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "username": "elysee_jjc",
    "password": "Password123!"
  }'
```

Réponse 200 : structure identique à `/auth/register`.

Erreurs : `VALIDATION_ERROR`, `AUTH_INVALID_CREDENTIALS`, `AUTH_ACCOUNT_LOCKED`.

### 7.3 POST /auth/refresh

Renouvelle l'access token.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "rt_9f8e7d6c5b4a..."
  }'
```

Réponse 200 :

```json
{
    "success": true,
    "token": "eyJhbGciOi...",
    "refreshToken": "rt_newtoken...",
    "expiresIn": 900
}
```

Erreurs : `VALIDATION_ERROR`, `AUTH_REFRESH_INVALID`.

### 7.4 POST /auth/logout

Révoque le refresh token.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/auth/logout \
  -H "Content-Type: application/json" \
  -d '{
    "refreshToken": "rt_9f8e7d6c5b4a..."
  }'
```

Réponse 200 : `{ "success": true, "message": "Session terminée." }`.

### 7.5 GET /users/me

Profil complet.

Requête :

```bash
curl http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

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

Erreurs : `AUTH_TOKEN_EXPIRED`, `AUTH_INVALID_CREDENTIALS`.

### 7.6 PUT /users/me

Modifie le profil. Multipart.

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "fullName=Jean Jacques Codo (JJC)" \
  -F "email=jjc.updated@insti.binome.bj" \
  -F "avatar=@avatar.png"
```

Champs : `fullName` optionnel 2-100, `email` optionnel unique, `avatar` optionnel (PNG/JPEG/WebP, max 2 MB).

Réponse 200 :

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

Erreurs : `VALIDATION_ERROR`, `EMAIL_TAKEN`, `FILE_TOO_LARGE`.

### 7.7 PUT /users/me/password

Change le mot de passe. Révoque tous les refresh tokens.

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/users/me/password \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "oldPassword": "Password123!",
    "newPassword": "NewSecurePassword2026!"
  }'
```

Réponse 200 : `{ "success": true, "message": "Mot de passe modifié. Reconnectez-vous." }`.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `AUTH_WEAK_PASSWORD`.

### 7.8 DELETE /users/me

Supprime le compte. Double confirmation.

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/users/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "password": "NewSecurePassword2026!",
    "confirmUsername": "elysee_jjc"
  }'
```

Effets : révocation refresh tokens, retrait de l'équipe, cascade DB.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `CAPTAIN_CANNOT_LEAVE`.

### 7.9 GET /users/me/submissions

Historique des soumissions de l'utilisateur.

Requête :

```bash
curl http://ctf.local/api/v1/users/me/submissions \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "sub-9001",
        "challengeId": "chal-01",
        "challengeTitle": "Infiltration du Portail RH",
        "submittedAt": "2026-10-28T18:35:00.000Z",
        "isCorrect": true,
        "pointsEarned": 100,
        "isFirstBlood": true
    }
]
```

---

## 8. Notifications personnelles

### 8.1 GET /users/me/notifications

Requête :

```bash
curl "http://ctf.local/api/v1/users/me/notifications?page=1&limit=50&isRead=false" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Query params : `page` (défaut 1), `limit` (défaut 50, max 100), `isRead` (booléen optionnel).

Réponse 200 :

```json
{
    "total": 15,
    "page": 1,
    "limit": 50,
    "notifications": [
        {
            "id": "notif-3001",
            "type": "JOIN_REQUEST_RECEIVED",
            "title": "Nouvelle demande",
            "message": "alice souhaite rejoindre CyberHackers.",
            "payload": { "requestId": "req-7001", "teamId": "team-01" },
            "severity": "info",
            "isRead": false,
            "readAt": null,
            "createdAt": "2026-10-28T18:55:00.000Z"
        }
    ]
}
```

Types : `JOIN_REQUEST_RECEIVED`, `JOIN_REQUEST_APPROVED`, `JOIN_REQUEST_REJECTED`, `INVITATION_RECEIVED`, `INVITATION_ACCEPTED`, `INVITATION_REJECTED`, `CHALLENGE_UNLOCKED`, `HINT_UNLOCKED`, `SYSTEM_MESSAGE`, `TEAM_DISSOLVED`, `MEMBER_KICKED`, `CAPTAIN_TRANSFERRED`, `TEAM_JOINED_ADMIN`, `CHALLENGE_RESET`, `MEMBER_LEFT`.

### 8.2 POST /users/me/notifications/:id/read

Requête :

```bash
curl -X POST http://ctf.local/api/v1/users/me/notifications/notif-3001/read \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true }`.

Erreur : `NOT_FOUND`.

### 8.3 POST /users/me/notifications/read-all

Requête :

```bash
curl -X POST http://ctf.local/api/v1/users/me/notifications/read-all \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true, "updated": 5 }`.

---

## 9. Équipes — cycle de vie complet

### 9.1 GET /teams

Liste des équipes actives.

Requête :

```bash
curl "http://ctf.local/api/v1/teams?page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "total": 12,
    "page": 1,
    "limit": 50,
    "teams": [
        {
            "id": "team-01",
            "name": "CyberHackers",
            "logoUrl": null,
            "captainName": "elysee_jjc",
            "membersCount": 2,
            "maxMembers": 4,
            "requiresJoinCode": true,
            "acceptsJoinRequests": true,
            "createdAt": "2026-10-28T18:10:00.000Z"
        }
    ]
}
```

### 9.2 GET /teams/search

Requête :

```bash
curl "http://ctf.local/api/v1/teams/search?q=cyber" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : structure identique, avec `query` et `results`.

### 9.3 GET /teams/:id

Détail public d'une équipe. Jamais de `joinCode` ni email.

Requête :

```bash
curl http://ctf.local/api/v1/teams/team-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "id": "team-01",
    "name": "CyberHackers",
    "logoUrl": null,
    "captainId": "u-101",
    "captainName": "elysee_jjc",
    "members": [
        { "id": "u-101", "username": "elysee_jjc", "avatarUrl": null, "role": "captain" },
        { "id": "u-102", "username": "alice", "avatarUrl": null, "role": "member" }
    ],
    "stats": { "points": 350, "solvedCount": 3, "rank": null }
}
```

`stats.rank` non calculé dans cette route, utiliser `/scoreboard/team/:teamId`.

Erreur : `NOT_FOUND`.

### 9.4 POST /teams

Crée une équipe. L'utilisateur devient capitaine.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "name=CyberHackers" \
  -F "joinCode=SecretCode2026" \
  -F "logo=@logo.png"
```

Champs : `name` 3-50 (unique), `joinCode` optionnel, `logo` optionnel (PNG/JPEG/WebP/SVG, max 5 MB).

Réponse 201 :

```json
{
    "success": true,
    "message": "Équipe créée. Vous êtes Capitaine.",
    "team": {
        "id": "team-01",
        "name": "CyberHackers",
        "logoUrl": "/uploads/logos/team-01.png",
        "captainId": "u-101",
        "binomeNumber": null,
        "members": [
            { "id": "u-101", "username": "elysee_jjc", "role": "captain" }
        ]
    }
}
```

Erreurs : `VALIDATION_ERROR`, `ALREADY_IN_TEAM`, `TEAM_NAME_TAKEN`, `FILE_TOO_LARGE`.

`binomeNumber` vaut `null` par défaut. Un admin peut l'assigner ensuite via `PUT /admin/teams/:id/binome`.

### 9.5 GET /teams/me

Requête :

```bash
curl http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 (membre) : objet équipe avec `id`, `name`, `logoUrl`, `captainId`, `maxMembers`, `color`, `members`.

Réponse 200 (capitaine) : champ `joinCode` ajouté.

Erreur : `NOT_TEAM_MEMBER`.

### 9.6 PUT /teams/me

Capitaine uniquement. Multipart.

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "name=CyberHackers Elite" \
  -F "joinCode=NewSecretCode" \
  -F "logo=@new-logo.png"
```

Champs : `name` optionnel, `joinCode` optionnel (vide = suppression), `logo` optionnel.

Réponse 200 : `{ "success": true, "team": { "id": "...", "name": "...", "logoUrl": "..." } }`.

Erreurs : `NOT_TEAM_CAPTAIN`, `TEAM_NAME_TAKEN`, `FILE_TOO_LARGE`.

### 9.7 POST /teams/leave

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/leave \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true, "message": "Vous avez quitté l'équipe." }` (ou `"...L'équipe vide a été dissoute."` si capitaine seul).

Erreurs : `NOT_TEAM_MEMBER`, `CAPTAIN_CANNOT_LEAVE`.

### 9.8 POST /teams/me/transfer-captain

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/me/transfer-captain \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "newCaptainUserId": "u-102",
    "captainConfirmPassword": "Password123!"
  }'
```

Réponse 200 : `{ "success": true, "message": "Rôle transféré à u-102." }`.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `NOT_TEAM_CAPTAIN`, `NOT_FOUND`.

### 9.9 DELETE /teams/me/members/:userId

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/teams/me/members/u-102 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

Réponse 200 : `{ "success": true, "message": "Membre exclu de l'équipe." }`.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `NOT_TEAM_CAPTAIN`, `NOT_FOUND`, `CAPTAIN_CANNOT_LEAVE` (auto-exclusion).

### 9.10 DELETE /teams/me

Dissout l'équipe. Triple confirmation.

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/teams/me \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!",
    "confirmTeamName": "CyberHackers"
  }'
```

Effets : membres libérés, demandes et invitations pending expirées, notifications envoyées.

Réponse 200 : `{ "success": true, "message": "Équipe dissoute définitivement." }`.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `NOT_TEAM_CAPTAIN`.

### 9.11 GET /teams/me/activity

Requête :

```bash
curl "http://ctf.local/api/v1/teams/me/activity?limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "act-001",
        "type": "MEMBER_JOINED",
        "actorUsername": "alice",
        "message": "alice a rejoint l'équipe.",
        "metadata": null,
        "timestamp": "2026-10-28T18:57:00.000Z"
    }
]
```

Types : `TEAM_CREATED`, `TEAM_UPDATED`, `TEAM_DISSOLVED`, `MEMBER_JOINED`, `MEMBER_LEFT`, `MEMBER_KICKED`, `CAPTAIN_TRANSFERRED`.

---

## 10. Demandes d'adhésion et invitations

### 10.1 Principe

Le code de ralliement valide crée une demande `pending`. Le capitaine doit approuver explicitement. Inversement, le capitaine peut inviter un utilisateur qui doit accepter.

### 10.2 POST /teams/join

Crée une demande. Réponse 202 Accepted.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/join \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "teamId": "team-01",
    "joinCode": "SecretCode2026",
    "message": "Salut, je suis dispo!"
  }'
```

Réponse 202 :

```json
{
    "success": true,
    "message": "Demande d'adhésion envoyée. En attente de validation du Capitaine.",
    "joinRequest": {
        "id": "req-7001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "requesterUsername": "alice",
        "status": "pending",
        "createdAt": "2026-10-28T18:55:00.000Z",
        "expiresAt": "2026-10-28T19:25:00.000Z"
    },
    "checks": {
        "globalMaxMembersReached": false,
        "activeChallengeConstraints": []
    },
    "warnings": []
}
```

Erreurs : `VALIDATION_ERROR`, `AUTH_INVALID_CREDENTIALS` (code incorrect), `NOT_FOUND`, `ALREADY_IN_TEAM`, `TEAM_FULL`, `JOIN_REQUEST_ALREADY_DECIDED`, `JOIN_REQUEST_RATE_LIMITED`.

### 10.3 GET /users/me/join-requests

Requête :

```bash
curl http://ctf.local/api/v1/users/me/join-requests \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "req-7001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "status": "pending",
        "createdAt": "2026-10-28T18:55:00.000Z",
        "expiresAt": "2026-10-28T19:25:00.000Z"
    }
]
```

### 10.4 DELETE /users/me/join-requests/:requestId

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/users/me/join-requests/req-7001 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true, "message": "Demande annulée." }`.

Erreurs : `NOT_FOUND`, `JOIN_REQUEST_ALREADY_DECIDED`.

### 10.5 GET /teams/me/join-requests

Capitaine uniquement.

Requête :

```bash
curl http://ctf.local/api/v1/teams/me/join-requests \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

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
                "avatarUrl": null
            },
            "message": "Salut",
            "status": "pending",
            "createdAt": "2026-10-28T18:55:00.000Z"
        }
    ]
}
```

Erreur : `NOT_TEAM_CAPTAIN`.

### 10.6 POST /teams/me/join-requests/:requestId/approve

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/approve \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

Réponse 200 :

```json
{
    "success": true,
    "message": "alice a rejoint l'équipe.",
    "joinRequest": {
        "id": "req-7001",
        "status": "approved",
        "requesterUsername": "alice",
        "decidedAt": "2026-10-28T18:57:00.000Z"
    },
    "team": { "id": "team-01" }
}
```

Effets : demandeur ajouté, autres demandes pending annulées, invitations pending annulées, notification envoyée.

Erreurs : `AUTH_INVALID_CREDENTIALS`, `NOT_TEAM_CAPTAIN`, `NOT_FOUND`, `JOIN_REQUEST_ALREADY_DECIDED`, `TEAM_FULL`, `JOIN_REQUEST_EXPIRED`.

### 10.7 POST /teams/me/join-requests/:requestId/reject

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/reject \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!",
    "reason": "Équipe complète"
  }'
```

Réponse 200 : `{ "success": true }`. Notification envoyée au demandeur.

### 10.8 POST /teams/me/join-requests/bulk-approve

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/bulk-approve \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "requestIds": ["req-7001", "req-7003"],
    "captainConfirmPassword": "Password123!"
  }'
```

Réponse 200 :

```json
{
    "success": true,
    "approved": ["req-7001"],
    "failed": [
        { "requestId": "req-7003", "reason": "TEAM_FULL" }
    ]
}
```

### 10.9 POST /teams/me/join-requests/:id/expire-now

Requête :

```bash
curl -X POST http://ctf.local/api/v1/teams/me/join-requests/req-7001/expire-now \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{
    "captainConfirmPassword": "Password123!"
  }'
```

Réponse 200 : `{ "success": true }`.

### 10.10 POST /teams/me/invitations

Requête :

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

Réponse 201 :

```json
{
    "success": true,
    "message": "Invitation envoyée à bob_master.",
    "invitation": {
        "id": "inv-3001",
        "targetUserId": "u-105",
        "status": "pending",
        "createdAt": "2026-10-28T19:00:00.000Z",
        "expiresAt": "2026-10-28T19:30:00.000Z"
    }
}
```

Erreurs : `AUTH_INVALID_CREDENTIALS`, `NOT_TEAM_CAPTAIN`, `NOT_FOUND`, `ALREADY_IN_TEAM`, `JOIN_REQUEST_ALREADY_DECIDED`.

### 10.11 GET /users/me/invitations

Requête :

```bash
curl http://ctf.local/api/v1/users/me/invitations \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "inv-3001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "captainUsername": "elysee_jjc",
        "message": "On te veut!",
        "status": "pending",
        "createdAt": "2026-10-28T19:00:00.000Z"
    }
]
```

### 10.12 POST /users/me/invitations/:invitationId/accept

Requête :

```bash
curl -X POST http://ctf.local/api/v1/users/me/invitations/inv-3001/accept \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "confirm": true }'
```

Réponse 200 : `{ "success": true }`.

Effets : rejoindre l'équipe, annuler demandes pending, annuler autres invitations pending, notification au capitaine.

Erreurs : `VALIDATION_ERROR`, `NOT_FOUND`, `ALREADY_IN_TEAM`, `JOIN_REQUEST_ALREADY_DECIDED`, `TEAM_FULL`, `INVITATION_EXPIRED`.

### 10.13 POST /users/me/invitations/:invitationId/reject

Requête :

```bash
curl -X POST http://ctf.local/api/v1/users/me/invitations/inv-3001/reject \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "reason": "Je préfère une autre équipe." }'
```

Réponse 200 : `{ "success": true }`. Notification au capitaine.

### 10.14 Règles métier automatiques

| Événement | Effet |
|-----------|-------|
| Utilisateur rejoint une équipe | Demandes pending vers autres équipes → `cancelled` |
| Utilisateur rejoint une équipe | Invitations reçues → `cancelled` |
| Équipe dissoute | Demandes + invitations → `expired` |
| Équipe pleine | Demandes pending → `rejected` (`TEAM_FULL`) |
| Demande pending > 30 min | → `expired` |
| Invitation pending > 30 min | → `expired` |
| Capitaine exclut membre | Peut renvoyer une demande après 5 min |

---

## 11. Challenges — workspace candidat

### 11.1 GET /challenges

Requête :

```bash
curl http://ctf.local/api/v1/challenges \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Masquage : `context`, `instructions`, `targetConfig`, `attachments`, `flagConfig`, texte d'indice jamais renvoyés dans la liste.

Réponse 200 :

```json
[
    {
        "id": "chal-01",
        "title": "Portail RH",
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
        },
        "canMyTeamStart": true
    },
    {
        "id": "chal-02",
        "title": "Analyse PCAP",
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

Statuts : `locked`, `unlocked`, `in_progress`, `solved`.

### 11.2 GET /challenges/:id

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 (unlocked) :

```json
{
    "id": "chal-01",
    "title": "Portail RH",
    "category": "web",
    "context": "Un employé a cliqué...",
    "instructions": ["Analysez rh.lab.", "Extraire credentials."],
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
        { "id": "h-1", "index": 1, "isFree": true, "cost": 0, "isUnlocked": true },
        { "id": "h-2", "index": 2, "isFree": false, "cost": 15, "isUnlocked": false }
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

Réponse 200 (locked) : seulement `id`, `title`, `category`, `points`, `calculatedLevel`, `status`, `prerequisites`, `teamConstraints`.

Erreur : `NOT_FOUND`.

### 11.3 POST /challenges/:id/submit

Requête :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/submit \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "flag": "CTF{SQLi_Byp4ss}" }'
```

Réponse 200 (correct) :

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

Réponse 200 (déjà résolu) : `{ "success": true, "isCorrect": true, "message": "Challenge déjà résolu.", "alreadySolved": true }`.

Réponse 400 (incorrect) : `FLAG_INCORRECT`, `details.attemptsRemaining`.

Erreurs : `CHALLENGE_LOCKED`, `CHALLENGE_NOT_STARTED`, `ATTEMPTS_EXHAUSTED`, `RATE_LIMITED`, `FLAG_INCORRECT`.

### 11.4 POST /challenges/:id/upload-submission

Requête :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/upload-submission \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "file=@rapport.pdf"
```

Champ `file` requis, max 20 MB.

Réponse 200 :

```json
{
    "success": true,
    "message": "Fichier téléversé.",
    "submission": {
        "id": "csub-4001",
        "fileName": "rapport.pdf",
        "sizeBytes": 512000,
        "sha256": "a1b2c3...",
        "uploadedAt": "2026-10-28T18:45:00.000Z"
    }
}
```

Erreurs : `NOT_FOUND` (challenge inexistant ou `fileSubmissionRequired = false`), `NOT_TEAM_MEMBER`, `FILE_TOO_LARGE`.

### 11.5 DELETE /challenges/:id/upload-submission

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/challenges/chal-01/upload-submission \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true, "message": "Rendu annulé." }`.

### 11.6 GET /challenges/:id/files/:fileId

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/files/att-001 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o hint.pdf
```

Réponse : binaire, avec `Content-Type` et `Content-Disposition`.

Erreurs : `CHALLENGE_LOCKED`, `NOT_FOUND`.

### 11.7 GET /challenges/:id/solves

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/solves \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    { "teamId": "team-01", "teamName": "CyberHackers", "solvedAt": "2026-10-28T18:35:00.000Z", "isFirstBlood": true },
    { "teamId": "team-05", "teamName": "NullByte", "solvedAt": "2026-10-28T18:47:00.000Z", "isFirstBlood": false }
]
```

---

## 12. Contraintes d'équipe par challenge

### 12.1 Schéma teamConstraints

| Champ | Type | Description |
|-------|------|-------------|
| `teamRequired` | boolean | Exige une équipe (min 2) |
| `minPlayersPerTeam` | integer | Min (défaut 1) |
| `maxPlayersPerTeam` | integer/null | null = hérite du global |
| `allowLateJoin` | boolean | Adhésions après démarrage |
| `lockOnFirstSubmission` | boolean | Verrouillage à la 1re soumission |

### 12.2 POST /challenges/:id/start

Requête :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/start \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "confirm": true }'
```

Réponse 200 :

```json
{
    "success": true,
    "message": "Challenge démarré.",
    "challenge": {
        "id": "chal-01",
        "status": "in_progress",
        "teamCompositionLocked": true,
        "lockedAt": "2026-10-28T19:05:00.000Z",
        "teamSnapshot": {
            "members": [
                { "id": "u-101", "username": "elysee_jjc", "role": "captain" },
                { "id": "u-102", "username": "alice", "role": "member" }
            ]
        }
    }
}
```

Erreurs : `VALIDATION_ERROR`, `CHALLENGE_LOCKED`, `CHALLENGE_COMPOSITION_LOCKED`.

### 12.3 GET /challenges/:id/team-status

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/team-status \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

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
    "lockedAt": "2026-10-28T19:05:00.000Z",
    "canStart": false,
    "canAcceptNewMembers": false,
    "pendingJoinRequestsCount": 0,
    "members": [
        { "id": "u-101", "username": "elysee_jjc", "role": "captain" },
        { "id": "u-102", "username": "alice", "role": "member" }
    ]
}
```

---

## 13. Indices (hints)

### 13.1 GET /challenges/:id/hints

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/hints \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    { "id": "h-1", "index": 1, "isFree": true, "cost": 0, "isUnlocked": true, "unlockedAt": "..." },
    { "id": "h-2", "index": 2, "isFree": false, "cost": 15, "isUnlocked": false }
]
```

Le texte n'est jamais renvoyé dans la liste.

### 13.2 GET /challenges/:id/hints/:hintId

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/hints/h-1 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "id": "h-1",
    "index": 1,
    "isFree": true,
    "cost": 0,
    "isUnlocked": true,
    "text": "Regardez le paramètre username.",
    "unlockedAt": "..."
}
```

Erreurs : `HINT_LOCKED`, `NOT_FOUND`.

### 13.3 POST /challenges/:id/hints/:hintId/unlock

Déduit les points via soumission négative (`__HINT_UNLOCK__:<hintId>`).

Requête :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/hints/h-2/unlock \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "confirm": true }'
```

Réponse 200 :

```json
{
    "success": true,
    "hint": {
        "id": "h-2",
        "index": 2,
        "text": "Essayez UNION SELECT",
        "cost": 15,
        "isUnlocked": true
    },
    "deductedPoints": 15,
    "newTotalScore": 235
}
```

Erreurs : `HINT_LOCKED`, `HINT_ALREADY_UNLOCKED`, `NOT_FOUND`.

---

## 14. Terminal WebSocket

### 14.1 GET /challenges/terminal-config

Requête :

```bash
curl http://ctf.local/api/v1/challenges/terminal-config \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "success": true,
    "teamId": "team-01",
    "binomeNumber": 1,
    "wsUrl": "wss://term-01.ctf.local/ws",
    "token": "ws-otp-8f7e6d5c4b3a",
    "expiresIn": 300
}
```

Sécurité : `wss://` obligatoire, token via `Sec-WebSocket-Protocol`, TTL 5 min, vérification `Origin`.

Erreur : `NOT_TEAM_MEMBER`. Erreur 500 si `binome_number` non configuré.

Exemple connexion client :

```javascript
const config = await fetch('/api/v1/challenges/terminal-config', {
    headers: { 'Authorization': `Bearer ${token}` }
}).then(r => r.json());

const ws = new WebSocket(config.wsUrl, ['ctf-token', config.token]);
```

---

## 15. Sites fictifs et flags dynamiques

### 15.1 GET /challenges/:id/flag/token

Génère un token usage unique (TTL 30 s), un seul actif par triplet (team, challenge, site).

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/flag/token \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "success": true,
    "token": "ftok_abc123def456",
    "expiresIn": 30,
    "challengeId": "chal-01"
}
```

### 15.2 GET /challenges/:id/flag

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/flag \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-CTF-Token: ftok_abc123def456"
```

Réponse 200 :

```json
{
    "success": true,
    "flag": "CTF{DYN_01_1_a3f8b2c1}",
    "expiresIn": 3600
}
```

Le token est marqué `used = true` après succès.

Erreurs : `FLAG_TOKEN_MISSING`, `FLAG_TOKEN_INVALID`, `NOT_TEAM_MEMBER`, `NOT_FOUND`.

### 15.3 Configuration flagConfig dynamic

```json
{
    "type": "dynamic",
    "generator": "per_team",
    "template": "CTF{DYN_%TEAM_SHORT%_%LEVEL%_%HASH8%}",
    "secret": "seed_2026",
    "caseSensitive": true,
    "validity": { "durationSeconds": 3600 }
}
```

Générateurs : `per_team`, `global`, `time_rotating`.

Variables de template :

| Token | Valeur |
|-------|--------|
| `%TEAM_SHORT%` | ID équipe sans préfixe `team-` |
| `%LEVEL%` | calculated_level |
| `%HASH8%` | 8 premiers caractères SHA256 |
| `%GEN%` | Numéro de génération |
| `%PERIOD%` | Période temporelle (rotatif) |

### 15.4 Cycle d'accès

1. `GET /challenges/:id/flag/token` : génère ou retourne un token valide
2. `GET /challenges/:id/flag` avec `X-CTF-Token` : valide, marque `used = true`, retourne le flag
3. Rejeu impossible

### 15.5 Régénération

`POST /admin/challenges/:id/regenerate-flag` :

- Désactive anciens flags
- Incrémente `generation`
- Crée nouveau flag
- Révoque tokens actifs pour le couple
- Log dans `admin_modifications`
- Si `restart_challenge`, notifie les équipes

---

## 16. OSINT

### 16.1 GET /challenges/:id/osint/config

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/osint/config \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "mode": "simulated",
    "internetEnabled": false,
    "verificationType": "question_answer",
    "allowlist": []
}
```

Modes : `simulated`, `hybrid`, `real`. Vérification : `static_flag`, `question_answer`, `chain`, `proof_submission`.

### 16.2 GET /challenges/:id/osint/search

Requête :

```bash
curl "http://ctf.local/api/v1/challenges/chal-01/osint/search?q=mot" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "query": "mot",
    "total": 2,
    "results": [
        {
            "type": "site_config",
            "domain": "rh.lab",
            "url": "http://rh.lab",
            "title": "Portail RH",
            "snippet": "...",
            "siteId": "site-xxxxx"
        }
    ]
}
```

Types : `site_config`, `site_file`. Max 50 résultats.

### 16.3 POST /challenges/:id/osint/verify

Mode Q&A (JSON) :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/osint/verify \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "Content-Type: application/json" \
  -d '{ "questionId": "osint-q-xxxxx", "answerText": "réponse" }'
```

Mode preuve (multipart) :

```bash
curl -X POST http://ctf.local/api/v1/challenges/chal-01/osint/verify \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -F "proof=@preuve.png" \
  -F "description=Capture d'écran"
```

Réponse 200 (Q&A correct) :

```json
{
    "success": true,
    "isCorrect": true,
    "message": "Bonne réponse !",
    "pointsEarned": 50,
    "nextQuestionId": "osint-q-yyyyy"
}
```

Réponse 200 (preuve) :

```json
{
    "success": true,
    "message": "Preuve soumise...",
    "proofId": "proof-xxxxx",
    "status": "pending"
}
```

### 16.4 GET /challenges/:id/osint/graph

Requête :

```bash
curl http://ctf.local/api/v1/challenges/chal-01/osint/graph \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "nodes": [], "edges": [] }`.

---

## 17. Scoreboard

### 17.1 GET /scoreboard/mountain

Publique. Rate-limitée 60/min IP. Cache 2 s.

Requête :

```bash
curl http://ctf.local/api/v1/scoreboard/mountain
```

Réponse 200 :

```json
{
    "totalLevels": 5,
    "freezeActive": false,
    "teams": [
        {
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "logoUrl": null,
            "color": "#3B82F6",
            "currentLevel": 3,
            "lastLevelClearedAt": "2026-10-28T18:40:00.000Z"
        }
    ]
}
```

`currentLevel` : niveau max atteint par l'équipe.

### 17.2 GET /scoreboard/leaderboard

Publique. Cache 2 s uniquement sur `limit=50&offset=0`.

Requête :

```bash
curl "http://ctf.local/api/v1/scoreboard/leaderboard?limit=50&offset=0"
```

Réponse 200 :

```json
{
    "freezeActive": false,
    "updatedAt": "2026-10-28T18:50:00.000Z",
    "entries": [
        {
            "rank": 1,
            "teamId": "team-01",
            "teamName": "CyberHackers",
            "logoUrl": null,
            "members": ["Jean Jacques Codo", "Alice"],
            "points": 350,
            "solvedCount": 3,
            "totalChallenges": 12,
            "progressPercent": 25,
            "firstBloodCount": 1,
            "lastSolveTimestamp": "2026-10-28T18:40:00.000Z"
        }
    ],
    "total": 12,
    "limit": 50,
    "offset": 0
}
```

### 17.3 GET /scoreboard/team/:teamId

Publique. Cache 5 s.

Requête :

```bash
curl http://ctf.local/api/v1/scoreboard/team/team-01
```

Réponse 200 :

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
            "solvedAt": "2026-10-28T18:35:00.000Z",
            "isFirstBlood": true
        }
    ]
}
```

Erreur : `NOT_FOUND`.

---

## 18. Administration — paramètres globaux

### 18.1 GET /admin/settings

Requête :

```bash
curl http://ctf.local/api/v1/admin/settings \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : objet à plat avec `platformName`, `ctfState`, `registrationOpen`, `scoreboardFrozen`, `maxMembersPerTeam`, `rateLimitSeconds`, `osint_default_mode`, `osint_allow_internet`, `osint_max_requests_per_team`, `site_default_robots_txt`, `site_auto_deploy`, `site_network_isolation_level`, `auto_calc_levels`, `level_calculation_formula`, `first_blood_bonus_points`, `maintenance_message`, `maintenance_until`.

### 18.2 PUT /admin/settings

Requête :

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

Réponse 200 : `{ "success": true, "message": "Paramètres mis à jour.", "settings": { ... } }`.

Clés inconnues ignorées avec warning log.

### 18.3 POST /admin/settings/reset

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/settings/reset \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "message": "Paramètres réinitialisés.", "settings": { ... } }`.

### 18.4 POST /admin/system/maintenance

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/system/maintenance \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "durationSeconds": 600,
    "message": "Maintenance imminente."
  }'
```

Réponse 200 : `{ "success": true, "message": "...", "maintenance": { "until": "...", "message": "..." } }`.

### 18.5 POST /admin/scoreboard/recalculate

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/scoreboard/recalculate \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "alsoRecalculateLevels": true }'
```

Réponse 200 : `{ "success": true, "message": "..." }`.

---

## 19. Administration — challenges

### 19.1 GET /admin/challenges

Requête :

```bash
curl http://ctf.local/api/v1/admin/challenges \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : tableau avec `id`, `title`, `category`, `points`, `calculatedLevel`, `status`, `order`, `solvedCount`, `hintsCount`, `attachmentsCount`, `teamConstraints`, `prerequisites`, `osintMode`, `createdAt`, `publishedAt`.

### 19.2 GET /admin/challenges/:id

Requête :

```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : détail complet avec `context`, `instructions`, `teamConstraints`, `targetConfig`, `hints`, `flagConfig`, `prerequisites`, `attachments`, `osintConfig`.

### 19.3 GET /admin/challenges/:id/preview

Requête :

```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01/preview \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse : HTML brut.

### 19.4 POST /admin/challenges

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F 'data={"title":"Test","category":"web","points":100,"flagConfig":{"type":"static","value":"CTF{test}"}}' \
  -F "webArchive=@target.zip" \
  -F "attachments=@hint.pdf"
```

Multipart : `data` (JSON string), `webArchive` (ZIP optionnel), `attachments` (fichiers multiples optionnels, max 10).

Réponse 201 : `{ "success": true, "challenge": { "id": "chal-01", "title": "...", "status": "..." } }`.

`title` absent → génération `Challenge <8_chars_id>`.

Erreurs : `INVALID_DATA`, `ZIP_SLIP_DETECTED`, `FILE_TOO_LARGE`.

### 19.5 PUT /admin/challenges/:id

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "title": "Nouveau titre", "points": 150, "status": "published" }'
```

Réponse 200 : `{ "success": true, "challenge": { ... } }`.

### 19.6 POST /admin/challenges/:id/duplicate

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/duplicate \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 201 : `{ "success": true, "challenge": { "id": "chal-02" } }`. Suffixe `(copie)`, statut `draft`.

### 19.7 POST /admin/challenges/:id/publish

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/publish \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "challenge": { "id": "...", "status": "published" } }`.

### 19.8 POST /admin/challenges/:id/unpublish

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/unpublish \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "challenge": { "status": "unpublished" } }`.

### 19.9 DELETE /admin/challenges/:id

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/challenges/chal-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Suppression cascade : submissions, challenge_starts, challenge_submissions, hints, attachments, dynamic_flags, flag_access_tokens, osint_*, dossier `uploads/challenges/<id>/`.

Réponse 200 : `{ "success": true, "message": "Challenge supprimé." }`.

### 19.10 PUT /admin/challenges/reorder

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/challenges/reorder \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "order": [{ "id": "chal-02", "order": 1 }, { "id": "chal-01", "order": 2 }] }'
```

Réponse 200 : `{ "success": true, "message": "Ordre mis à jour." }`.

### 19.11 POST /admin/challenges/:id/force-unlock

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/force-unlock \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "teamId": "team-01" }'
```

Crée une soumission `__ADMIN_FORCE_UNLOCK__`, 0 point, non first blood.

Réponse 200 : `{ "success": true, "message": "..." }`.

### 19.12 POST /admin/challenges/:id/reset-solves

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/reset-solves \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Supprime toutes submissions et challenge_starts du challenge.

Réponse 200 : `{ "success": true, "message": "Solves réinitialisés." }`.

### 19.13 GET /admin/challenges/:id/flags

Requête :

```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01/flags \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "dflag-001",
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "flagValue": "CTF{DYN_01_1_a3f8b2c1}",
        "generation": 1,
        "generatedAt": "...",
        "expiresAt": "...",
        "isActive": true
    }
]
```

`teamName` vaut `"Global"` pour les flags générés avec `generator: "global"`.

### 19.14 POST /admin/challenges/:id/regenerate-flag

Requête :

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

`targetMode` : `all`, `selected` (avec `teamIds`), `single` (avec `teamId`).
`applyMode` : `live_update` ou `restart_challenge`.

Réponse 200 :

```json
{
    "success": true,
    "message": "1 flag(s) régénéré(s).",
    "regeneration": {
        "challengeId": "chal-01",
        "regeneratedCount": 1,
        "results": [{ "teamId": "team-01", "flag": "CTF{...}", "success": true }]
    }
}
```

Erreur si `flagConfig.type !== "dynamic"`.

### 19.15 PUT /admin/challenges/:id/osint

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/challenges/chal-01/osint \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "simulated",
    "internetEnabled": false,
    "verificationType": "question_answer",
    "questions": [
      {
        "text": "Qui est le PDG ?",
        "answers": ["Jean Dupont"],
        "caseSensitive": false
      }
    ]
  }'
```

Les questions existantes sont supprimées et recréées.

Réponse 200 : `{ "success": true, "message": "Configuration OSINT mise à jour." }`.

### 19.16 GET /admin/challenges/:id/osint/proofs

Requête :

```bash
curl http://ctf.local/api/v1/admin/challenges/chal-01/osint/proofs \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : tableau avec `id`, `challengeId`, `teamId`, `teamName`, `submitterUsername`, `fileName`, `filePath`, `mimeType`, `sizeBytes`, `description`, `status`, `adminReviewNote`, `reviewerUsername`, `reviewedAt`, `createdAt`.

### 19.17 POST /admin/challenges/:id/osint/proofs/:proofId/review

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/challenges/chal-01/osint/proofs/proof-001/review \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "status": "approved", "reviewNote": "Conforme" }'
```

Si `approved` : crée soumission `__OSINT_PROOF_APPROVED__:<proofId>` avec 100 points.

Réponse 200 : `{ "success": true, "message": "Preuve approuvée." }`.

---

## 20. Administration — sites fictifs et templates

### 20.1 GET /admin/site-templates

Liste fusionnée filesystem + database. Filesystem prioritaire en cas de collision d'ID.

Requête :

```bash
curl http://ctf.local/api/v1/admin/site-templates \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "corp-login",
        "name": "Corporate Login",
        "description": "Portail de connexion employé",
        "category": "corporate",
        "version": "1.0.0",
        "entryPoint": "index.html",
        "variables": {
            "company_name": { "type": "string", "default": "Acme Corp", "required": true }
        },
        "isSystem": true,
        "source": "filesystem"
    },
    {
        "id": "tpl-2AxHa3SM",
        "name": "Landing Simple",
        "category": "marketing",
        "isSystem": false,
        "source": "database",
        "variablesSchema": { ... }
    }
]
```

`source` : `filesystem` ou `database`.

### 20.2 GET /admin/site-templates/:templateId

Requête :

```bash
curl http://ctf.local/api/v1/admin/site-templates/corp-login \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : pour filesystem, manifeste complet plus `entryContent`. Pour database, champs `htmlTemplate`, `cssTemplate`, `jsTemplate`, `variablesSchema`.

Erreur : `NOT_FOUND`.

### 20.3 POST /admin/site-templates

Crée un template DB custom.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/site-templates \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Landing Simple",
    "description": "Landing basique",
    "category": "marketing",
    "htmlTemplate": "<!DOCTYPE html>...",
    "variablesSchema": {
      "title": { "type": "string", "default": "Landing" }
    }
  }'
```

`htmlTemplate` requis. ID généré (`tpl-xxxxx`), `is_system: false`.

Réponse 201 : `{ "success": true, "template": { ... }, "source": "database" }`.

### 20.4 PUT /admin/site-templates/:templateId

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/site-templates/tpl-2AxHa3SM \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "name": "Landing Simple v2" }'
```

Refus si filesystem ou `is_system: true`.

Réponse 200 : `{ "success": true, "template": { ... } }`.

Erreurs : `VALIDATION_ERROR` (filesystem en lecture seule, ou système non modifiable).

### 20.5 DELETE /admin/site-templates/:templateId

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/site-templates/tpl-2AxHa3SM \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Refus si filesystem, système, ou utilisé par des sites.

Réponse 200 : `{ "success": true }`.

Erreurs : `VALIDATION_ERROR` avec messages explicites.

### 20.6 GET /admin/sites

Requête :

```bash
curl http://ctf.local/api/v1/admin/sites \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "site-01",
        "name": "Portail RH",
        "mode": "config",
        "entryPoint": "index.html",
        "templateId": "corp-login",
        "templateName": "Corporate Login",
        "templateMissing": false,
        "filesCount": 0,
        "deployments": [
            {
                "id": "deploy-001",
                "networkId": "net-binome-01",
                "domain": "rh.lab",
                "deployed": true,
                "deployedAt": "..."
            }
        ],
        "createdAt": "..."
    }
]
```

`templateMissing: true` si le template filesystem référencé n'existe plus.

### 20.7 GET /admin/sites/:siteId

Requête :

```bash
curl http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : détail complet avec `config` (title, metaDescription, bodyContent, customCss, customJs, customHead, robotsTxt, readmeMd, variables), `files`, `deployments`, `template`.

### 20.8 POST /admin/sites

Requête (mode config) :

```bash
curl -X POST http://ctf.local/api/v1/admin/sites \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Portail RH",
    "mode": "config",
    "templateId": "corp-login",
    "entryPoint": "index.html"
  }'
```

Requête (mode upload) : idem, sans `templateId`.

Le template filesystem doit exister si `mode = "config"`. Dossier `uploads/sites/<siteId>/` créé uniquement pour mode upload.

Réponse 201 : `{ "success": true, "site": { ... } }`.

Erreurs : `VALIDATION_ERROR`.

### 20.9 PUT /admin/sites/:siteId

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Portail RH v2",
    "config": {
      "variables": { "company_name": "BetaCorp", "tagline": "Portail Beta" }
    }
  }'
```

Champs : `name`, `entryPoint`, `templateId`, `config` (title, metaDescription, customHead, bodyContent, customCss, customJs, robotsTxt, readmeMd, extraJson, variables).

`variables` surcharge les valeurs par défaut du manifeste.

Réponse 200 : `{ "success": true, "site": { ... } }`.

### 20.10 DELETE /admin/sites/:siteId

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/sites/site-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Suppression cascade : deployments, files, config, flag_access_tokens, site, dossier `uploads/sites/<siteId>/`.

Réponse 200 : `{ "success": true }`.

### 20.11 POST /admin/sites/:siteId/upload

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/upload \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F "archive=@site.zip"
```

Multipart : `archive` requis, max 50 MB. Mode upload uniquement.

Réponse 200 : `{ "success": true, "filesCount": 15 }`.

Erreurs : `VALIDATION_ERROR` (mode), `FILE_TOO_LARGE`, `ZIP_SLIP_DETECTED`.

### 20.12 POST /admin/sites/:siteId/files

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/files \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -F "file=@style.css"
```

Multipart, `file` requis, max 10 MB.

Réponse 201 : `{ "success": true, "file": { ... } }`.

### 20.13 DELETE /admin/sites/:siteId/files/:fileId

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/sites/site-01/files/file-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true }`.

### 20.14 POST /admin/sites/:siteId/deploy

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/deploy \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "networkIds": ["net-binome-01", "net-binome-02"],
    "domains": ["rh.lab", "rh2.lab"]
  }'
```

`domains` optionnel, dérivé du nom du site si absent. Un domaine ne peut être utilisé que par un site déployé à la fois.

Réponse 200 : `{ "success": true, "site": { ... } }`.

Erreurs : `VALIDATION_ERROR` (domaine invalide ou déjà pris).

### 20.15 POST /admin/sites/:siteId/undeploy

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/sites/site-01/undeploy \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "networkIds": ["net-binome-01"] }'
```

Si `networkIds` absent, retire tous les déploiements du site.

Réponse 200 : `{ "success": true }`.

### 20.16 GET /admin/sites/:siteId/preview

Requête :

```bash
curl http://ctf.local/api/v1/admin/sites/site-01/preview \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Mode config : variables du site fusionnées avec valeurs par défaut du manifeste. Mode upload : `index.html` statique.

Réponse : `text/html`.

Erreur : `NOT_FOUND`.

---

## 21. Administration — utilisateurs et équipes

### 21.1 GET /admin/users

Requête :

```bash
curl "http://ctf.local/api/v1/admin/users?search=elysee&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Query params : `search`, `role` (`user` ou `admin`), `page`, `limit`.

Réponse 200 :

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
            "teamRole": "captain",
            "createdAt": "...",
            "lastLogin": "...",
            "isBanned": false
        }
    ]
}
```

### 21.2 GET /admin/users/search/by-username/:username

Requête :

```bash
curl http://ctf.local/api/v1/admin/users/search/by-username/jdoe \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "id": "u-101", "username": "jdoe", "fullName": "John Doe" }`.

Erreur : `NOT_FOUND`.

### 21.3 POST /admin/users/:id/ban

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/ban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "reason": "Triche détectée" }'
```

Effets : `is_banned = true`, révocation refresh tokens, log de sécurité.

Réponse 200 : `{ "success": true, "user": { "isBanned": true } }`.

### 21.4 POST /admin/users/:id/unban

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/unban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "user": { "isBanned": false } }`.

### 21.5 POST /admin/users/:id/reset-password

Requête :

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

Effets : hash remplacé, `must_change_password` positionné, refresh tokens révoqués, log de sécurité.

Réponse 200 : `{ "success": true, "message": "Mot de passe réinitialisé." }`.

Erreurs : `NOT_FOUND`, `AUTH_WEAK_PASSWORD`.

### 21.6 POST /admin/users/:id/force-logout

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/users/u-101/force-logout \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "revokedCount": 3 }`.

### 21.7 GET /admin/teams

Requête :

```bash
curl "http://ctf.local/api/v1/admin/teams?search=cyber&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Tri : `binome_number` asc, `dissolved_at` asc, `created_at` desc.

Réponse 200 :

```json
{
    "total": 12,
    "page": 1,
    "limit": 50,
    "teams": [
        {
            "id": "team-01",
            "name": "CyberHackers",
            "captainId": "u-101",
            "captainName": "elysee_jjc",
            "membersCount": 2,
            "maxMembers": 4,
            "binomeNumber": 1,
            "dissolvedAt": null,
            "createdAt": "..."
        }
    ]
}
```

### 21.8 POST /admin/teams

Crée une équipe avec capitaine existant.

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/teams \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Binôme 01",
    "captainUsername": "binome01",
    "binomeNumber": 1
  }'
```

`binomeNumber` optionnel, unique si fourni.

Réponse 201 : `{ "success": true, "team": { "id": "...", "binomeNumber": 1 } }`.

Erreurs : `NOT_FOUND` (capitaine), `VALIDATION_ERROR` (capitaine déjà en équipe ou binôme déjà assigné).

### 21.9 PUT /admin/teams/:id/binome

Requête :

```bash
curl -X PUT http://ctf.local/api/v1/admin/teams/team-01/binome \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "binomeNumber": 2 }'
```

Réponse 200 : `{ "success": true, "binomeNumber": 2 }`.

Erreur `VALIDATION_ERROR` si binôme déjà pris.

### 21.10 DELETE /admin/teams/:id

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/teams/team-01 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Effets : `dissolved_at` mis à jour, `TeamMember` supprimés, demandes et invitations expirées, notifications aux membres.

Réponse 200 : `{ "success": true, "message": "Équipe supprimée." }`.

### 21.11 POST /admin/teams/:id/force-member

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/teams/team-01/force-member \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "userId": "u-105" }'
```

Si l'utilisateur est dans une autre équipe, retiré.

Réponse 200 : `{ "success": true, "message": "Membre ajouté de force." }`.

Erreurs : `NOT_FOUND`, `TEAM_FULL`.

---

## 22. Administration — réseau

### 22.1 GET /admin/networks

Liste tous les réseaux configurés (1 à `CTF_MAX_BINOMES`).

Requête :

```bash
curl http://ctf.local/api/v1/admin/networks \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "net-binome-01",
        "name": "Réseau Binôme 01",
        "description": "Réseau isolé pour le binôme 01",
        "binomeNumber": 1,
        "teamId": "team-01",
        "teamName": "CyberHackers",
        "assigned": true,
        "sitesCount": 2,
        "maxSites": 20
    }
]
```

`assigned` : vrai si une équipe porte ce `binomeNumber`.

### 22.2 GET /admin/network/map

Requête :

```bash
curl http://ctf.local/api/v1/admin/network/map \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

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
        "lastSeen": "..."
    }
]
```

### 22.3 GET /admin/network/banned

Requête :

```bash
curl http://ctf.local/api/v1/admin/network/banned \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
[
    {
        "id": "ban-001",
        "mac": "AA:BB:CC:DD:EE:FF",
        "reason": "IP_SPOOFING_ATTEMPT",
        "bannedAt": "...",
        "bannedBy": "admin"
    }
]
```

### 22.4 POST /admin/network/ban

Enregistrement DB uniquement. L'iptables est appliqué côté script `ban.sh`.

Requête :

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

Réponse 200 : `{ "success": true, "ban": { "id": "...", "mac": "...", "bannedAt": "..." } }`.

### 22.5 POST /admin/network/unban

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/network/unban \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "macAddress": "AA:BB:CC:DD:EE:FF" }'
```

Réponse 200 : `{ "success": true, "message": "MAC débannie." }`.

Erreur : `NOT_FOUND`.

---

## 23. Administration — sécurité et audit

### 23.1 GET /admin/security/logs

Requête :

```bash
curl "http://ctf.local/api/v1/admin/security/logs?severity=high&resolved=false&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Query params : `severity` (`low`, `medium`, `high`, `critical`), `type`, `resolved` (booléen), `page`, `limit`.

Réponse 200 :

```json
{
    "total": 15,
    "page": 1,
    "limit": 50,
    "entries": [
        {
            "id": "slog-501",
            "timestamp": "...",
            "type": "IP_SPOOFING_ATTEMPT",
            "severity": "high",
            "teamId": "team-02",
            "teamName": "RootExploit",
            "username": null,
            "ip": "192.168.1.99",
            "mac": "AA:BB:CC:DD:EE:FF",
            "message": "...",
            "metadata": null,
            "resolved": false,
            "resolvedAt": null,
            "resolvedBy": null
        }
    ]
}
```

### 23.2 POST /admin/security/logs/:id/resolve

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/security/logs/slog-501/resolve \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : `{ "success": true, "message": "Alerte de sécurité marquée comme résolue." }`.

### 23.3 GET /admin/security/audit

Requête :

```bash
curl "http://ctf.local/api/v1/admin/security/audit?action=CHALLENGE_PUBLISHED&page=1&limit=50" \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Query params : `action`, `targetType`, `actorId`, `page`, `limit`.

Réponse 200 :

```json
{
    "total": 342,
    "page": 1,
    "limit": 50,
    "entries": [
        {
            "id": "aud-9001",
            "timestamp": "...",
            "actor": "admin",
            "action": "CHALLENGE_PUBLISHED",
            "targetType": "challenge",
            "targetId": "chal-01",
            "ip": "192.168.1.2",
            "details": { "previousStatus": "draft" }
        }
    ]
}
```

---

## 24. Administration — conteneurs

### 24.1 GET /admin/containers

Requête :

```bash
curl http://ctf.local/api/v1/admin/containers \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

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

### 24.2 POST /admin/containers/reset-terminal

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/containers/reset-terminal \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{ "teamId": "team-01" }'
```

Réponse 200 : `{ "success": true, "teamId": "team-01", "containerName": "ctf-term-01" }`.

Log de sécurité `TERMINAL_RESET` créé.

---

## 25. Administration — dashboard et exports

### 25.1 GET /admin/dashboard

Requête :

```bash
curl http://ctf.local/api/v1/admin/dashboard \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 :

```json
{
    "ctfState": "running",
    "platformName": "CTF-Lab",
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
    "containers": { "running": 12, "stopped": 0 },
    "security": { "alertsLastHour": 2, "bannedMacs": 1, "bannedUsers": 0 },
    "topTeams": [
        { "rank": 1, "teamId": "team-01", "teamName": "CyberHackers", "points": 350 }
    ]
}
```

### 25.2 GET /admin/export/scores.csv

Requête :

```bash
curl http://ctf.local/api/v1/admin/export/scores.csv \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o scores.csv
```

CSV : `rank,team_id,team_name,points,solved_count,last_solve`.

### 25.3 GET /admin/export/submissions.csv

Requête :

```bash
curl http://ctf.local/api/v1/admin/export/submissions.csv \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -o submissions.csv
```

CSV : `id,team_id,team_name,challenge_id,challenge_title,user_id,username,flag_submitted,is_correct,points_earned,is_first_blood,created_at`.

---

## 26. Messages système

### 26.1 GET /system/messages

Route publique, authentification optionnelle.

Requête :

```bash
curl http://ctf.local/api/v1/system/messages
```

Filtrage par audience :
- Anonyme : `all` uniquement
- Authentifié : `all`, `team:<teamId>`, `user:<userId>`

Réponse 200 :

```json
{
    "success": true,
    "systemStatus": "operational",
    "messages": [
        {
            "id": "msg-001",
            "title": "Pause de Compétition",
            "message": "Suspension à 20h00.",
            "severity": "warning",
            "displayType": "banner",
            "isDismissible": false,
            "targetAudience": "all",
            "createdAt": "..."
        }
    ]
}
```

### 26.2 GET /admin/system/messages

Requête :

```bash
curl http://ctf.local/api/v1/admin/system/messages \
  -H "Authorization: Bearer eyJhbGciOi..."
```

Réponse 200 : liste complète avec `creatorUsername`.

### 26.3 POST /admin/system/messages

Requête :

```bash
curl -X POST http://ctf.local/api/v1/admin/system/messages \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Annonce",
    "message": "Contenu",
    "severity": "info",
    "displayType": "toast",
    "isDismissible": true,
    "targetAudience": "all"
  }'
```

`severity` : `info`, `warning`, `error`, `success`.
`displayType` : `toast`, `banner`, `modal`.
`targetAudience` : `all`, `team:<teamId>`, `user:<userId>`.

Réponse 201 : `{ "success": true, "systemMessage": { ... } }`.

### 26.4 DELETE /admin/system/messages/:id

Requête :

```bash
curl -X DELETE http://ctf.local/api/v1/admin/system/messages/msg-001 \
  -H "Authorization: Bearer eyJhbGciOi..." \
  -H "X-Admin-Key: MasterAdminKey2026!"
```

Réponse 200 : `{ "success": true, "message": "Message supprimé." }`.

Erreur : `NOT_FOUND`.

---

## 27. Santé et statut

### 27.1 GET /api/v1/health

Route montée dans `server.js`. Publique.

Requête :

```bash
curl http://ctf.local/api/v1/health
```

Réponse 200 :

```json
{
    "status": "operational",
    "platformName": "CTF-Lab",
    "ctfState": "paused",
    "uptime": 3600,
    "timestamp": "...",
    "services": {
        "database": "up",
        "redis": "up",
        "docker": "unknown",
        "websocket": "unknown",
        "scoreboard": "unknown"
    }
}
```

### 27.2 GET /system/health

Alternative, montée dans `routes/system.js`. Publique.

Requête :

```bash
curl http://ctf.local/api/v1/system/health
```

Réponse 200 si `operational`, 503 sinon. Structure identique.

---

## 28. Modèle de données

Tables Sequelize dans `models/` :

| Table | Rôle | Points clés |
|-------|------|-------------|
| `users` | Comptes | `role`, `is_banned`, `must_change_password`, `last_login_at` |
| `refresh_tokens` | Sessions | `token_hash`, `family_id`, `replaced_by`, `revoked` |
| `teams` | Équipes | `captain_id`, `binome_number` nullable unique, `max_members`, `join_code`, `dissolved_at` |
| `team_members` | Association | `role`, unique sur `user_id` |
| `join_requests` | Demandes | `status`, `expires_at` |
| `invitations` | Invitations | `status`, `expires_at` |
| `team_activity` | Journal | `type`, `message`, `metadata_json` |
| `challenges` | Challenges | `flag_config_json`, `team_constraints_json`, `prerequisites_json`, `target_config_json`, `file_submission_required` |
| `challenge_hints` | Indices | `index_order` unique par challenge |
| `challenge_attachments` | Pièces jointes | `file_path`, `sha256` |
| `challenge_starts` | Démarrages | `team_snapshot_json`, `composition_locked`, unique par (challenge, team) |
| `challenge_submissions` | Rendus fichier | unique par (challenge, team) |
| `submissions` | Soumissions flags | `is_correct`, `points_earned`, `is_first_blood` |
| `hint_unlocks` | Indices débloqués | unique par (hint, team) |
| `dynamic_flags` | Flags dynamiques | `flag_value`, `generation`, `is_active` |
| `flag_access_tokens` | Tokens flag | `token` unique, `used`, `revoked`, `expires_at`, `site_id` nullable |
| `notifications` | Notifications | `type`, `severity`, `is_read`, `payload_json` |
| `system_messages` | Messages | `severity`, `display_type`, `target_audience` |
| `security_logs` | Logs sécurité | `type`, `severity`, `resolved` |
| `audit_logs` | Audit admin | `actor_id`, `action`, `target_type`, `target_id` |
| `banned_macs` | MAC bannies | `mac_address` unique |
| `settings` | Paramètres | `key` primary, `value` string |
| `sites` | Sites | `mode`, `template_id` (texte libre sans FK), `entry_point` |
| `site_configs` | Config site config | `title`, `body_content`, `variables_json` |
| `site_files` | Fichiers site upload | `path`, `content` (BLOB), `sha256` |
| `site_deployments` | Déploiements | `network_id`, `domain`, `deployed`, unique par (site, network) |
| `site_templates` | Templates DB custom | `html_template`, `is_system: false` |
| `osint_configs` | Config OSINT | `mode`, `internet_enabled`, `verification_type` |
| `osint_questions` | Questions OSINT | `order_index`, `answers` JSON |
| `osint_proof_submissions` | Preuves | `status` : `pending`, `approved`, `rejected` |
| `admin_modifications` | Journal admin | `action_type`, `target_type`, `apply_mode` |

Champs JSON stockés en TEXT avec getter/setter automatiques : `flag_config_json`, `team_constraints_json`, `prerequisites_json`, `target_config_json`, `payload_json`, `metadata_json`, `details_json`, `team_snapshot_json`, `variables_json`, `extra_json`, `answers`.

---

## 29. Système de templates filesystem

### 29.1 Structure

Chaque template est un dossier dans `backend/templates/<template-id>/` :

- `template.config.json` (obligatoire)
- `index.html` ou autre point d'entrée déclaré
- Assets éventuels

### 29.2 Manifeste template.config.json

```json
{
  "name": "Corporate Login",
  "description": "Portail de connexion employé",
  "category": "corporate",
  "version": "1.0.0",
  "entryPoint": "index.html",
  "variables": {
    "company_name": {
      "type": "string",
      "label": "Nom de l'entreprise",
      "default": "Acme Corp",
      "required": true
    },
    "employees_html": {
      "type": "html",
      "default": "<div>Liste...</div>"
    }
  }
}
```

Types : `string`, `number`, `boolean`, `html`, `enum` (avec tableau `options` non vide).

### 29.3 Substitution

- `{{variable}}` : substitué puis échappé HTML
- `{{{variable}}}` : substitué brut (HTML direct)

Variable absente côté site : valeur `default` utilisée. Si `default` absent, chaîne vide.

Fichiers binaires copiés verbatim. Fichiers texte traités : MIME `text/*`, `application/json`, `application/javascript`, `application/xml`, `image/svg+xml`.

### 29.4 Fusion variables

Ordre :
1. Valeurs `default` du manifeste
2. Surcharges `SiteConfig.variables_json`

Aucune matérialisation disque. Rendu à la volée.

### 29.5 Rendu mode config

1. Résolution chemin vers fichier template (fallback SPA vers `entryPoint`)
2. Lecture fichier
3. Fusion variables
4. Substitution
5. Retour avec MIME approprié

Mode upload : fichiers servis statiquement depuis `uploads/sites/<siteId>/`.

### 29.6 Multi-instances

Un template peut servir N sites. Chaque site stocke ses surcharges en DB. Le template source sur disque n'est jamais modifié par les éditions de sites.

---

## 30. Variables d'environnement

Fichier `backend/.env` :

| Variable | Défaut | Description |
|----------|--------|-------------|
| `PORT` | `3000` | Port HTTP |
| `HOST` | `0.0.0.0` | Interface écoute |
| `NODE_ENV` | `development` | Environnement |
| `DB_PATH` | `./data/ctf.db` | SQLite |
| `REDIS_URL` | `redis://localhost:6379` | Redis |
| `JWT_ACCESS_SECRET` | `dev_access_secret` | Secret JWT access |
| `JWT_REFRESH_SECRET` | `dev_refresh_secret` | Secret JWT refresh |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Durée access |
| `JWT_REFRESH_EXPIRES_IN` | `7d` | Durée refresh |
| `BCRYPT_ROUNDS` | `12` | Rounds bcrypt |
| `UPLOAD_MAX_SIZE_MB` | `50` | Taille max upload |
| `UPLOAD_DIR` | `./uploads` | Dossier uploads |
| `LOG_LEVEL` | `info` | Niveau logs |
| `LOG_DIR` | `./logs` | Dossier logs |
| `CTF_DEFAULT_STATE` | `paused` | État CTF initial |
| `CTF_DEFAULT_MAX_MEMBERS_PER_TEAM` | `4` | Membres max |
| `CTF_DEFAULT_RATE_LIMIT_SECONDS` | `15` | Rate limit soumissions |
| `ADMIN_USERNAME` | `admin` | Admin initial |
| `ADMIN_PASSWORD` | `Admin123!` | Mot de passe admin |
| `ADMIN_EMAIL` | `admin@ctf.local` | Email admin |
| `ADMIN_MASTER_KEY` | `MasterAdminKey2026!` | Clé X-Admin-Key |

Variables réseau (scripts shell) :

| Variable | Défaut | Description |
|----------|--------|-------------|
| `CTF_NET_INTERFACE` | `wlan0` | Interface réseau labo |
| `CTF_SERVER_IP` | `192.168.1.100` | IP serveur |
| `CTF_DHCP_RANGE_START` | `192.168.1.10` | Début plage DHCP |
| `CTF_DHCP_RANGE_END` | `192.168.1.200` | Fin plage DHCP |
| `CTF_NETMASK` | `255.255.255.0` | Masque |
| `CTF_DOMAIN` | `ctf.local` | Domaine principal |
| `CTF_MAX_BINOMES` | `15` | Nombre max binômes |
| `CTF_BINOME_PREFIX` | `binome` | Préfixe binômes |
| `CTF_BACKEND_PORT` | `3000` | Port backend |
| `CTF_TTYD_BASE_PORT` | `7680` | Port base terminaux |
| `CTF_DOCKER_SUBNET_PREFIX` | `10.0` | Préfixe sous-réseaux |
| `CTF_DOCKER_SUBNET_MASK` | `28` | Masque sous-réseaux |

---

## 31. Annexe — index complet des routes

### Authentification et profils
- `POST /auth/register`
- `POST /auth/login`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /users/me`
- `PUT /users/me`
- `PUT /users/me/password`
- `DELETE /users/me`
- `GET /users/me/submissions`
- `GET /users/me/notifications`
- `POST /users/me/notifications/:id/read`
- `POST /users/me/notifications/read-all`

### Équipes — cycle de vie
- `GET /teams`
- `GET /teams/search`
- `GET /teams/:id`
- `POST /teams`
- `GET /teams/me`
- `PUT /teams/me`
- `POST /teams/leave`
- `POST /teams/me/transfer-captain`
- `DELETE /teams/me/members/:userId`
- `DELETE /teams/me`
- `GET /teams/me/activity`

### Adhésions et invitations
- `POST /teams/join`
- `GET /users/me/join-requests`
- `DELETE /users/me/join-requests/:requestId`
- `GET /teams/me/join-requests`
- `POST /teams/me/join-requests/:requestId/approve`
- `POST /teams/me/join-requests/:requestId/reject`
- `POST /teams/me/join-requests/bulk-approve`
- `POST /teams/me/join-requests/:id/expire-now`
- `POST /teams/me/invitations`
- `GET /users/me/invitations`
- `POST /users/me/invitations/:invitationId/accept`
- `POST /users/me/invitations/:invitationId/reject`

### Challenges
- `GET /challenges`
- `GET /challenges/:id`
- `POST /challenges/:id/submit`
- `POST /challenges/:id/upload-submission`
- `DELETE /challenges/:id/upload-submission`
- `GET /challenges/:id/files/:fileId`
- `GET /challenges/:id/solves`
- `POST /challenges/:id/start`
- `GET /challenges/:id/team-status`
- `GET /challenges/:id/hints`
- `GET /challenges/:id/hints/:hintId`
- `POST /challenges/:id/hints/:hintId/unlock`
- `GET /challenges/terminal-config`
- `GET /challenges/:id/flag/token`
- `GET /challenges/:id/flag`
- `GET /challenges/:id/osint/config`
- `GET /challenges/:id/osint/search`
- `POST /challenges/:id/osint/verify`
- `GET /challenges/:id/osint/graph`

### Scoreboard
- `GET /scoreboard/mountain`
- `GET /scoreboard/leaderboard`
- `GET /scoreboard/team/:teamId`

### Système
- `GET /system/messages`
- `GET /system/health`
- `GET /api/v1/health`

### Admin — dashboard et settings
- `GET /admin/dashboard`
- `GET /admin/settings`
- `PUT /admin/settings`
- `POST /admin/settings/reset`
- `POST /admin/system/maintenance`
- `POST /admin/scoreboard/recalculate`

### Admin — challenges
- `GET /admin/challenges`
- `GET /admin/challenges/:id`
- `GET /admin/challenges/:id/preview`
- `POST /admin/challenges`
- `PUT /admin/challenges/:id`
- `POST /admin/challenges/:id/duplicate`
- `POST /admin/challenges/:id/publish`
- `POST /admin/challenges/:id/unpublish`
- `DELETE /admin/challenges/:id`
- `PUT /admin/challenges/reorder`
- `POST /admin/challenges/:id/force-unlock`
- `POST /admin/challenges/:id/reset-solves`
- `GET /admin/challenges/:id/flags`
- `POST /admin/challenges/:id/regenerate-flag`
- `PUT /admin/challenges/:id/osint`
- `GET /admin/challenges/:id/osint/proofs`
- `POST /admin/challenges/:id/osint/proofs/:proofId/review`

### Admin — templates et sites
- `GET /admin/site-templates`
- `GET /admin/site-templates/:templateId`
- `POST /admin/site-templates`
- `PUT /admin/site-templates/:templateId`
- `DELETE /admin/site-templates/:templateId`
- `GET /admin/sites`
- `GET /admin/sites/:siteId`
- `POST /admin/sites`
- `PUT /admin/sites/:siteId`
- `DELETE /admin/sites/:siteId`
- `POST /admin/sites/:siteId/upload`
- `POST /admin/sites/:siteId/files`
- `DELETE /admin/sites/:siteId/files/:fileId`
- `POST /admin/sites/:siteId/deploy`
- `POST /admin/sites/:siteId/undeploy`
- `GET /admin/sites/:siteId/preview`

### Admin — utilisateurs et équipes
- `GET /admin/users`
- `GET /admin/users/search/by-username/:username`
- `POST /admin/users/:id/ban`
- `POST /admin/users/:id/unban`
- `POST /admin/users/:id/reset-password`
- `POST /admin/users/:id/force-logout`
- `GET /admin/teams`
- `POST /admin/teams`
- `PUT /admin/teams/:id/binome`
- `DELETE /admin/teams/:id`
- `POST /admin/teams/:id/force-member`

### Admin — réseau
- `GET /admin/networks`
- `GET /admin/network/map`
- `GET /admin/network/banned`
- `POST /admin/network/ban`
- `POST /admin/network/unban`

### Admin — sécurité et audit
- `GET /admin/security/logs`
- `POST /admin/security/logs/:id/resolve`
- `GET /admin/security/audit`

### Admin — conteneurs
- `GET /admin/containers`
- `POST /admin/containers/reset-terminal`

### Admin — exports
- `GET /admin/export/scores.csv`
- `GET /admin/export/submissions.csv`

### Admin — messages système
- `GET /admin/system/messages`
- `POST /admin/system/messages`
- `DELETE /admin/system/messages/:id`

### Admin — database
- `GET /admin/database/status`
- `POST /admin/database/sync`

---

Fin de la documentation v3.2.