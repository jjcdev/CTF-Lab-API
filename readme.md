# Documentation API — Plateforme CTF Air-Gapped

**Auteur : @jjc**
**Github : https://github.com/jjcdev**
**Version : 3.1 — Consolidée & Sécurisée**
**Date : 15 Octobre 2026**
**Base URL :** `/api/v1`
**Format d'erreur :** Universel structuré

---

## Table des matières

1. [Principes généraux & sécurité](#1-principes-généraux--sécurité)
2. [Authentification & profils](#2-authentification--profils)
3. [Notifications personnelles](#3-notifications-personnelles)
4. [Équipes — Cycle de vie complet](#4-équipes--cycle-de-vie-complet)
5. [Demandes d'adhésion & invitations](#5-demandes-dadhésion--invitations)
6. [Challenges — Workspace candidat](#6-challenges--workspace-candidat)
7. [Contraintes d'équipe par challenge](#7-contraintes-déquipe-par-challenge)
8. [Indices (Hints)](#8-indices-hints)
9. [Terminal WebSocket](#9-terminal-websocket)
10. [Sites fictifs & Flags dynamiques](#10-sites-fictifs--flags-dynamiques)
11. [Scoreboard](#11-scoreboard)
12. [Administration — Paramètres globaux](#12-administration--paramètres-globaux)
13. [Administration — Challenges](#13-administration--challenges)
14. [Administration — Utilisateurs & Équipes](#14-administration--utilisateurs--équipes)
15. [Administration — Réseau, conteneurs & sécurité](#15-administration--réseau-conteneurs--sécurité)
16. [Administration — Dashboard, exports & audit](#16-administration--dashboard-exports--audit)
17. [Administration — Sites fictifs](#17-administration--sites-fictifs)
18. [Messages système](#18-messages-système)
19. [Santé & statut](#19-santé--statut)
20. [Codes d'erreur standardisés](#20-codes-derreur-standardisés)
21. [Annexe — Index complet des routes](#21-annexe--index-complet-des-routes)

---

## 1. Principes généraux & sécurité

### 1.1 Règles fondamentales

| Règle | Description |
|-------|-------------|
| **Air-gap strict** | Aucun appel externe. Toutes les ressources sont locales. |
| **JWT double token** | `accessToken` (15 min) + `refreshToken` (7 jours, rotatif, révocable). |
| **RBAC** | Rôles : `user`, `captain` (implicite via team), `admin`. |
| **Auth admin** | JWT admin **OU** `adminKey` (conformité rétro-compatible). |
| **Masquage conditionnel** | Contenus sensibles (`context`, `instructions`, `hints`, `flagConfig`) renvoyés uniquement si accès légitime. |
| **Double confirmation** | Actions sensibles exigent `captainConfirmPassword` ou `adminKey`. |
| **WebSocket éphémère** | Token WS : durée de vie de 5 minutes. |
| **Rate limiting** | Redis distribué, par IP et par utilisateur selon l'endpoint. |
| **Politique mot de passe** | Min 8 caractères, majuscule, minuscule, chiffre, spécial. |
| **Verrouillage compte** | 10 échecs login → verrouillage 15 min. |

### 1.2 Conventions

- **Timestamps** : ISO 8601 UTC (`2026-10-15T18:00:00.000Z`)
- **IDs** : strings opaques (`u-101`, `team-01`, `chal-01`, `req-7001`, `h-1`, `site-01`)
- **Uploads** : `multipart/form-data` — autres routes : `application/json`
- **Routes admin** : `adminKey` **ou** JWT admin dans le header `Authorization`

### 1.3 Codes HTTP utilisés

| Code | Signification |
|------|---------------|
| 200 | Succès |
| 201 | Ressource créée |
| 202 | Accepté (workflow asynchrone) |
| 400 | Payload invalide |
| 401 | Non authentifié |
| 403 | Interdit (rôle, ressource verrouillée) |
| 404 | Ressource introuvable |
| 409 | Conflit logique |
| 410 | Ressource expirée (demande/invitation) |
| 422 | Validation sémantique échouée |
| 429 | Rate-limit atteint |
| 500 | Erreur interne |
| 503 | Service indisponible (CTF en pause) |

---

## 2. Authentification & profils

### `POST /auth/register`

**Payload**
```json
{
  "username": "elysee_jjc",
  "fullName": "Jean Jacques Codo",
  "email": "jjc@insti.binome.bj",
  "password": "Password123!"
}
```

**Réponse 201**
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
    "teamId": null,
    "createdAt": "2026-10-15T18:00:00.000Z"
  }
}
```

### `POST /auth/login`

**Payload**
```json
{
  "username": "elysee_jjc",
  "password": "Password123!"
}
```

**Réponse 200**
```json
{
  "success": true,
  "token": "eyJhbGciOi...",
  "refreshToken": "rt_9f8e7d6c5b4a...",
  "expiresIn": 900,
  "user": {
    "id": "u-101",
    "username": "elysee_jjc",
    "role": "user",
    "mustChangePassword": false,
    "team": {
      "id": "team-01",
      "name": "CyberHackers",
      "isCaptain": true
    }
  }
}
```

**Sécurité** : Rate limit de 5 tentatives / 15 min / (IP + username). Verrouillage du compte après 10 échecs.

### `POST /auth/refresh`

**Payload**
```json
{
  "refreshToken": "rt_9f8e7d6c5b4a..."
}
```

**Réponse 200**
```json
{
  "success": true,
  "token": "eyJhbGciOi...",
  "refreshToken": "rt_newtoken...",
  "expiresIn": 900
}
```

  **Sécurité** : Rotation automatique du refresh token. Réutilisation d'un token révoqué → révocation de toute la famille.

### `POST /auth/logout`

**Payload**
```json
{
  "refreshToken": "rt_9f8e7d6c5b4a..."
}
```

**Réponse 200**
```json
{
  "success": true,
  "message": "Session terminée."
}
```

### `GET /users/me`

**Réponse 200**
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

### `PUT /users/me` (multipart/form-data)

**Payload** : `fullName`, `email`, `avatar` (fichier binaire)

**Réponse 200**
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

### `PUT /users/me/password`

**Payload**
```json
{
  "oldPassword": "Password123!",
  "newPassword": "NewSecurePassword2026!"
}
```

**Réponse 200**
```json
{
  "success": true,
  "message": "Mot de passe modifié. Reconnectez-vous."
}
```

  **Sécurité** : Révocation automatique de tous les refresh tokens.

### `DELETE /users/me`

**Payload**
```json
{
  "password": "NewSecurePassword2026!",
  "confirmUsername": "elysee_jjc"
}
```

**Réponse 200**
```json
{
  "success": true,
  "message": "Compte supprimé définitivement."
}
```

### `GET /users/me/submissions`

**Réponse 200**
```json
[
  {
    "id": "sub-9001",
    "challengeId": "chal-01",
    "challengeTitle": "Infiltration du Portail RH",
    "submittedAt": "2026-10-15T18:35:00.000Z",
    "isCorrect": true,
    "pointsEarned": 100,
    "isFirstBlood": true
  }
]
```

---

## 3. Notifications personnelles

### `GET /users/me/notifications`

**Réponse 200**
```json
[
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
    "createdAt": "2026-10-15T18:55:00.000Z"
  }
]
```

**Types** : `JOIN_REQUEST_RECEIVED`, `JOIN_REQUEST_APPROVED`, `JOIN_REQUEST_REJECTED`, `INVITATION_RECEIVED`, `INVITATION_ACCEPTED`, `INVITATION_REJECTED`, `CHALLENGE_UNLOCKED`, `HINT_UNLOCKED`, `SYSTEM_MESSAGE`, `TEAM_DISSOLVED`, `MEMBER_KICKED`, `CAPTAIN_TRANSFERRED`, `TEAM_JOINED_ADMIN`, `CHALLENGE_RESET`

### `POST /users/me/notifications/:id/read`

**Réponse 200**
```json
{ "success": true }
```

### `POST /users/me/notifications/read-all`

**Réponse 200**
```json
{ "success": true, "markedCount": 5 }
```

---

## 4. Équipes — Cycle de vie complet

### `GET /teams`

**Réponse 200**
```json
[
  {
    "id": "team-01",
    "name": "CyberHackers",
    "logoUrl": "/uploads/logos/team-01.png",
    "captainName": "elysee_jjc",
    "membersCount": 2,
    "maxMembers": 4,
    "createdAt": "2026-10-15T18:10:00.000Z"
  }
]
```

### `GET /teams/search?q=cyber`

**Réponse 200**
```json
{
  "query": "cyber",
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

### `GET /teams/:id`

  **Sécurité** : jamais de `joinCode` ni d'`email` exposés publiquement.

**Réponse 200**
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

### `POST /teams` (multipart/form-data)

**Payload** : `name`, `joinCode`, `logo`

**Réponse 201**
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
      { "id": "u-101", "username": "elysee_jjc", "role": "captain" }
    ]
  }
}
```

### `GET /teams/me`

**Réponse 200 (Membre)**
```json
{
  "id": "team-01",
  "name": "CyberHackers",
  "logoUrl": "/uploads/logos/team-01.png",
  "captainId": "u-101",
  "members": [
    { "id": "u-101", "username": "elysee_jjc", "role": "captain" },
    { "id": "u-102", "username": "alice", "role": "member" }
  ]
}
```

**Réponse 200 (Capitaine)** — champ `joinCode` ajouté :
```json
{
  "id": "team-01",
  "name": "CyberHackers",
  "joinCode": "SecretCode2026",
  "captainId": "u-101",
  "members": ["..."]
}
```

### `PUT /teams/me` (Capitaine uniquement)

**Réponse 200**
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

### `POST /teams/leave`

**Réponse 200**
```json
{ "success": true, "message": "Vous avez quitté l'équipe." }
```

**Réponse 409 (Capitaine avec membres)**
```json
{
  "success": false,
  "error": {
    "code": "CAPTAIN_CANNOT_LEAVE",
    "title": "Action impossible",
    "message": "Transférez d'abord le rôle de capitaine.",
    "severity": "warning",
    "displayType": "modal"
  }
}
```

### `POST /teams/me/transfer-captain`

**Payload**
```json
{
  "newCaptainUserId": "u-102",
  "captainConfirmPassword": "Password123!"
}
```

**Réponse 200**
```json
{ "success": true, "message": "Rôle transféré à u-102." }
```

### `DELETE /teams/me/members/:userId`

**Payload**
```json
{ "captainConfirmPassword": "Password123!" }
```

### `DELETE /teams/me`

**Payload**
```json
{
  "captainConfirmPassword": "Password123!",
  "confirmTeamName": "CyberHackers"
}
```

### `GET /teams/me/activity`

**Réponse 200**
```json
[
  {
    "id": "act-001",
    "type": "MEMBER_JOINED",
    "actorUsername": "alice",
    "message": "alice a rejoint l'équipe.",
    "timestamp": "2026-10-15T18:57:00.000Z"
  }
]
```

---

## 5. Demandes d'adhésion & invitations

**Règle fondamentale** : Le code de ralliement valide ne fait que créer une demande `pending`. Le Capitaine doit explicitement approuver avant rattachement. Inversement, le Capitaine peut inviter un utilisateur qui doit explicitement accepter.

### `POST /teams/join` (⚠ crée une demande, ne rejoint pas directement)

**Payload**
```json
{
  "teamId": "team-01",
  "joinCode": "SecretCode2026",
  "message": "Salut, je suis dispo pour la partie!"
}
```

**Réponse 202 Accepted**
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
    "createdAt": "2026-10-15T18:55:00.000Z",
    "expiresAt": "2026-10-15T19:25:00.000Z"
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

### `GET /users/me/join-requests`

**Réponse 200**
```json
[
  {
    "id": "req-7001",
    "teamId": "team-01",
    "teamName": "CyberHackers",
    "teamLogoUrl": "/uploads/logos/team-01.png",
    "status": "pending",
    "createdAt": "2026-10-15T18:55:00.000Z",
    "expiresAt": "2026-10-15T19:25:00.000Z"
  }
]
```

### `DELETE /users/me/join-requests/:requestId`

**Réponse 200**
```json
{
  "success": true,
  "message": "Demande annulée.",
  "joinRequest": { "id": "req-7001", "status": "cancelled" }
}
```

### `GET /teams/me/join-requests` (Capitaine)

**Réponse 200**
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
      "createdAt": "2026-10-15T18:55:00.000Z"
    }
  ]
}
```

### `POST /teams/me/join-requests/:requestId/approve`

**Payload**
```json
{ "captainConfirmPassword": "Password123!" }
```

**Réponse 200**
```json
{
  "success": true,
  "message": "alice a rejoint l'équipe CyberHackers.",
  "joinRequest": {
    "id": "req-7001",
    "status": "approved",
    "decidedAt": "2026-10-15T18:57:00.000Z"
  },
  "team": {
    "id": "team-01",
    "membersCount": 3,
    "maxMembers": 4
  }
}
```

### `POST /teams/me/join-requests/:requestId/reject`

**Payload**
```json
{
  "captainConfirmPassword": "Password123!",
  "reason": "Équipe complète"
}
```

### `POST /teams/me/join-requests/bulk-approve`

**Payload**
```json
{
  "requestIds": ["req-7001", "req-7003"],
  "captainConfirmPassword": "Password123!"
}
```

**Réponse 200**
```json
{
  "success": true,
  "approved": ["req-7001"],
  "failed": [
    { "requestId": "req-7003", "reason": "TEAM_FULL" }
  ]
}
```

### `POST /teams/me/join-requests/:id/expire-now`

**Payload**
```json
{ "captainConfirmPassword": "Password123!" }
```

### `POST /teams/me/invitations`

**Payload**
```json
{
  "targetUserId": "u-105",
  "message": "On te veut dans l'équipe!",
  "captainConfirmPassword": "Password123!"
}
```

**Réponse 201**
```json
{
  "success": true,
  "message": "Invitation envoyée à bob_master.",
  "invitation": {
    "id": "inv-3001",
    "targetUserId": "u-105",
    "status": "pending",
    "createdAt": "2026-10-15T19:00:00.000Z",
    "expiresAt": "2026-10-15T19:30:00.000Z"
  }
}
```

### `GET /users/me/invitations`

**Réponse 200**
```json
[
  {
    "id": "inv-3001",
    "teamId": "team-01",
    "teamName": "CyberHackers",
    "captainUsername": "elysee_jjc",
    "message": "On te veut dans l'équipe!",
    "status": "pending",
    "createdAt": "2026-10-15T19:00:00.000Z"
  }
]
```

### `POST /users/me/invitations/:invitationId/accept`

**Payload**
```json
{ "confirm": true }
```

### `POST /users/me/invitations/:invitationId/reject`

**Payload**
```json
{ "reason": "Je préfère une autre équipe." }
```

### Règles métier automatiques

| Événement | Effet automatique |
|-----------|-------------------|
| Utilisateur rejoint une équipe | Demandes pending vers autres équipes → `cancelled` |
| Utilisateur rejoint une équipe | Invitations reçues → `cancelled` |
| Équipe dissoute | Demandes + invitations liées → `expired` |
| Équipe atteint `maxMembers` | Demandes pending → `rejected` (`TEAM_FULL`) |
| Demande pending > 30 min | → `expired` |
| Capitaine exclut un membre | Peut renvoyer une demande après 5 min |

---

## 6. Challenges — Workspace candidat

### `GET /challenges`

  **Masquage** : Aucun `context`, `instructions`, `targetConfig`, `attachments`, `flagConfig` ni texte d'indice dans la liste.

**Réponse 200**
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
    "prerequisites": { "type": "AND", "challengeIds": ["chal-01"] }
  }
]
```

### `GET /challenges/:id`

**Réponse 200 (unlocked)**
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
    { "id": "h-1", "index": 1, "isFree": true, "cost": 0, "isUnlocked": true },
    { "id": "h-2", "index": 2, "isFree": false, "cost": 15, "isUnlocked": false }
  ]
}
```

### `POST /challenges/:id/submit`

**Payload**
```json
{ "flag": "CTF{SQLi_Byp4ss_M4st3r_2026}" }
```

**Réponse 200 (succès)**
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

**Réponse 400 (échec)**
```json
{
  "success": false,
  "isCorrect": false,
  "message": "Flag incorrect.",
  "attemptsRemaining": 7
}
```

**Réponse 429 (rate-limit)**
```json
{
  "success": false,
  "message": "Trop de tentatives. Patientez.",
  "retryAfterSeconds": 15
}
```

### `POST /challenges/:id/upload-submission` (multipart/form-data)

**Réponse 200**
```json
{
  "success": true,
  "message": "Fichier téléversé.",
  "submission": {
    "id": "rendu-4001",
    "fileName": "rapport_binome01.pdf",
    "sizeBytes": 512000,
    "sha256": "a1b2c3d4...",
    "uploadedAt": "2026-10-15T18:45:00.000Z"
  }
}
```

### `DELETE /challenges/:id/upload-submission`

**Réponse 200**
```json
{ "success": true, "message": "Rendu annulé." }
```

### `GET /challenges/:id/files/:fileId`

  **Accès conditionnel** : Retourne le fichier binaire uniquement si le challenge est `unlocked`/`in_progress`/`solved` pour l'équipe.

**Réponse** : Fichier binaire avec headers `Content-Disposition` et `Content-Type`.

### `GET /challenges/:id/solves`

**Réponse 200**
```json
[
  {
    "teamId": "team-01",
    "teamName": "CyberHackers",
    "solvedAt": "2026-10-15T18:35:00.000Z",
    "isFirstBlood": true
  },
  {
    "teamId": "team-05",
    "teamName": "NullByte",
    "solvedAt": "2026-10-15T18:47:00.000Z",
    "isFirstBlood": false
  }
]
```

---

## 7. Contraintes d'équipe par challenge

Chaque challenge peut imposer ses propres règles d'équipe : nombre min/max de joueurs, obligation d'être en équipe, et autorisation ou non d'adhésion tardive (late join).

### Schéma `teamConstraints`

| Champ | Type | Description |
|-------|------|-------------|
| `teamRequired` | boolean | Le challenge exige une équipe (min 2) |
| `minPlayersPerTeam` | integer | Nombre minimum (défaut : 1) |
| `maxPlayersPerTeam` | integer \| null | Si null → hérite du global admin |
| `allowLateJoin` | boolean | `true` = adhésions acceptées après démarrage |
| `lockOnFirstSubmission` | boolean | Verrouillage auto à la 1ʳᵉ soumission |

### `POST /challenges/:id/start`

**Payload**
```json
{ "confirm": true }
```

**Réponse 200**
```json
{
  "success": true,
  "message": "Challenge démarré. Composition d'équipe figée.",
  "challenge": {
    "id": "chal-01",
    "status": "in_progress",
    "teamCompositionLocked": true,
    "lockedAt": "2026-10-15T19:05:00.000Z",
    "teamSnapshot": {
      "members": [
        { "id": "u-101", "username": "elysee_jjc" },
        { "id": "u-102", "username": "alice" }
      ]
    }
  }
}
```

### `GET /challenges/:id/team-status`

**Réponse 200**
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
  "lockedAt": "2026-10-15T19:05:00.000Z",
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

## 8. Indices (Hints)

**Principe** : le texte d'un indice n'est jamais renvoyé dans la liste. Accessible uniquement après déverrouillage explicite, ou via `GET /challenges/:id/hints/:hintId` si déjà déverrouillé.

### `GET /challenges/:id/hints`

**Réponse 200**
```json
[
  {
    "id": "h-1",
    "index": 1,
    "isFree": true,
    "cost": 0,
    "isUnlocked": true,
    "unlockedAt": "2026-10-15T18:25:00.000Z"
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

### `GET /challenges/:id/hints/:hintId`

**Réponse 200**
```json
{
  "id": "h-1",
  "index": 1,
  "isFree": true,
  "cost": 0,
  "isUnlocked": true,
  "text": "Regardez du côté du paramètre 'username' dans la requête POST.",
  "unlockedAt": "2026-10-15T18:25:00.000Z"
}
```

### `POST /challenges/:id/hints/:hintId/unlock`

**Payload**
```json
{ "confirm": true }
```

**Réponse 200**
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

---

## 9. Terminal WebSocket

### `GET /challenges/terminal-config`

**Réponse 200**
```json
{
  "success": true,
  "teamId": "team-01",
  "wsUrl": "ws://term-01.ctf.local/ws",
  "token": "ws-otp-8f7e6d5c4b3a",
  "expiresIn": 300
}
```

Token WS éphémère (5 min). Reconnexion nécessaire après expiration.

---

## 10. Sites fictifs & Flags dynamiques 

### 10.1 Accès au flag dynamique (candidat)

### `GET /challenges/:id/flag`

**Authentification** : Header `X-CTF-Token` injecté automatiquement dans le HTML du site fictif par `<meta name="ctf-token">`.

**Réponse 200**
```json
{
  "success": true,
  "flag": "CTF{DYN_01_1_a3f8b2c1}",
  "expiresIn": 3600
}
```

**Réponse 401 (token invalide)**
```json
{
  "success": false,
  "error": {
    "code": "FLAG_TOKEN_INVALID",
    "title": "Token invalide",
    "message": "Token d'accès invalide ou expiré.",
    "severity": "warning",
    "displayType": "toast"
  }
}
```

### 10.2 Types de flags

| Type | Description |
|------|-------------|
| `static` | Valeur fixe en BDD, comparaison case-sensitive ou non |
| `dynamic` | Généré selon règles : `per_team`, `global`, `time_rotating` |

### 10.3 Configuration `flagConfig` (dynamic)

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

### 10.4 Générateurs disponibles

| Générateur | Description | Exemple |
|------------|-------------|---------|
| `per_team` | Unique par équipe | `CTF{DYN_01_1_a3f8b2c1}` |
| `global` | Même flag pour tous | `CTF{GLOBAL_f4e5d6c7}` |
| `time_rotating` | Change toutes les N secondes | `CTF{ROT_14h30_a1b2c3d4}` |

### 10.5 Variables de template

| Variable | Description |
|----------|-------------|
| `%TEAM_SHORT%` | Numéro d'équipe (`01`, `02`, ...) |
| `%LEVEL%` | Niveau du challenge |
| `%HASH8%` | Hash SHA256 (8 premiers caractères) |
| `%GEN%` | Numéro de génération (après régénération) |
| `%PERIOD%` | Période temporelle (time_rotating) |

---

## 11. Scoreboard

### `GET /scoreboard/mountain`

**Réponse 200**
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
      "lastLevelClearedAt": "2026-10-15T18:40:00.000Z"
    }
  ]
}
```

### `GET /scoreboard/leaderboard`

**Réponse 200**
```json
{
  "freezeActive": false,
  "updatedAt": "2026-10-15T18:50:00.000Z",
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
      "lastSolveTimestamp": "2026-10-15T18:40:00.000Z"
    }
  ],
  "total": 12,
  "limit": 50,
  "offset": 0
}
```

  **Pagination** : `?limit=50&offset=0` (défaut 50, max 100)

### `GET /scoreboard/team/:teamId`

**Réponse 200**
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
      "solvedAt": "2026-10-15T18:35:00.000Z",
      "isFirstBlood": true
    }
  ]
}
```

  **Freeze** : Manuel (`scoreboardFrozen: true`) ou auto (`freezeBeforeEndSeconds` avant `eventEnd`).

---

## 12. Administration — Paramètres globaux

**Authentification** : JWT admin OU `adminKey` dans le payload.

### `GET /admin/settings`

**Réponse 200**
```json
{
  "ctfState": "running",
  "scoreboardFrozen": false,
  "maxMembersPerTeam": 4,
  "rateLimitSeconds": 15,
  "requireApprovalForTeams": true,
  "registrationOpen": true,
  "eventStart": "2026-10-15T18:00:00.000Z",
  "eventEnd": "2026-10-15T22:00:00.000Z",
  "freezeBeforeEndSeconds": 1800
}
```

### `PUT /admin/settings`

**Payload**
```json
{
  "adminKey": "MasterAdminKey2026!",
  "ctfState": "paused",
  "scoreboardFrozen": true,
  "maxMembersPerTeam": 5,
  "rateLimitSeconds": 10,
  "registrationOpen": false
}
```

### `POST /admin/system/maintenance`

**Payload**
```json
{
  "adminKey": "MasterAdminKey2026!",
  "durationSeconds": 600,
  "message": "Maintenance réseau imminente."
}
```

### `POST /admin/scoreboard/recalculate`

**Payload**
```json
{
  "adminKey": "MasterAdminKey2026!",
  "alsoRecalculateLevels": true
}
```

---

## 13. Administration — Challenges

### `GET /admin/challenges`

**Réponse 200**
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
    "prerequisites": { "type": "AND", "challengeIds": [] }
  }
]
```

### `GET /admin/challenges/:id`

**Réponse 200**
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
    { "id": "h-1", "text": "Regardez le paramètre username.", "isFree": true, "cost": 0 },
    { "id": "h-2", "text": "Payload UNION SELECT", "isFree": false, "cost": 15 }
  ],
  "flagConfig": {
    "type": "static",
    "value": "CTF{SQLi_Byp4ss_M4st3r_2026}",
    "caseSensitive": true
  },
  "prerequisites": { "type": "AND", "challengeIds": [] },
  "status": "published",
  "order": 1
}
```

### `GET /admin/challenges/:id/preview`

**Réponse** : HTML brut de la cible web (pour prévisualisation admin).

### `POST /admin/challenges` (multipart/form-data)

**Payload** : `data` (JSON String), `webArchive` (ZIP optionnel), `attachments` (fichiers joints multiples)

```json
{
  "data": "{\"title\":\"Infiltration du Portail RH\",\"category\":\"web\",\"points\":100,\"flagConfig\":{\"type\":\"static\",\"value\":\"CTF{...}\"}}",
  "adminKey": "MasterAdminKey2026!"
}
```

**Réponse 201**
```json
{
  "success": true,
  "message": "Challenge créé.",
  "challenge": { "id": "chal-01", "title": "Infiltration du Portail RH", "status": "draft" }
}
```

### Autres routes challenges admin

| Méthode | Route | Description |
|---------|-------|-------------|
| `PUT` | `/admin/challenges/:id` | Mise à jour |
| `POST` | `/admin/challenges/:id/duplicate` | Duplication |
| `POST` | `/admin/challenges/:id/publish` | Publication |
| `POST` | `/admin/challenges/:id/unpublish` | Dépublication |
| `DELETE` | `/admin/challenges/:id` | Suppression |
| `PUT` | `/admin/challenges/reorder` | Réordonnancement |
| `POST` | `/admin/challenges/:id/force-unlock` | Déblocage forcé pour une équipe |
| `POST` | `/admin/challenges/:id/reset-solves` | Réinitialisation des solves |

### `GET /admin/challenges/:id/flags`  

Liste les flags dynamiques générés pour un challenge.

**Réponse 200**
```json
[
  {
    "id": "dflag-001",
    "teamId": "team-01",
    "teamName": "CyberHackers",
    "flagValue": "CTF{DYN_01_1_a3f8b2c1}",
    "generation": 1,
    "generatedAt": "2026-10-15T18:00:00.000Z",
    "expiresAt": "2026-10-15T19:00:00.000Z",
    "isActive": true
  }
]
```

### `POST /admin/challenges/:id/regenerate-flag`

**Payload**
```json
{
  "targetMode": "single",
  "teamId": "team-01",
  "applyMode": "live_update",
  "adminKey": "MasterAdminKey2026!"
}
```

**Modes** :
- `targetMode: "all"` → toutes les équipes
- `targetMode: "selected"` + `teamIds: [...]` → sélection
- `targetMode: "single"` + `teamId: "..."` → équipe unique

**Apply modes** :
- `live_update` : flag régénéré sans notification
- `restart_challenge` : notifie les équipes concernées

**Réponse 200**
```json
{
  "success": true,
  "message": "1 flag(s) régénéré(s).",
  "regeneration": {
    "challengeId": "chal-01",
    "regeneratedCount": 1,
    "results": [
      { "teamId": "team-01", "flag": "CTF{DYN_01_1_x9y8z7w6}", "success": true }
    ]
  }
}
```

---

## 14. Administration — Utilisateurs & Équipes

### `GET /admin/users`

**Réponse 200**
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
      "createdAt": "2026-10-15T18:00:00.000Z",
      "lastLogin": "2026-10-15T18:50:00.000Z",
      "isBanned": false
    }
  ]
}
```

### `POST /admin/users/:id/ban`

**Payload**
```json
{
  "reason": "Triche détectée",
  "adminKey": "MasterAdminKey2026!"
}
```

### `POST /admin/users/:id/unban`

### `POST /admin/users/:id/reset-password`

**Payload**
```json
{
  "adminKey": "MasterAdminKey2026!",
  "newPassword": "TempPassword2026!",
  "forceChangeOnLogin": true
}
```

### `POST /admin/users/:id/force-logout`

### `GET /admin/teams`

**Réponse 200**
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
      "createdAt": "2026-10-15T18:10:00.000Z"
    }
  ]
}
```

### `DELETE /admin/teams/:id`

### `POST /admin/teams/:id/force-member`

**Payload**
```json
{
  "userId": "u-105",
  "adminKey": "MasterAdminKey2026!"
}
```

---

## 15. Administration — Réseau, conteneurs & sécurité

### `GET /admin/network/map`

**Réponse 200**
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
    "lastSeen": "2026-10-15T18:50:00.000Z"
  }
]
```

### `GET /admin/network/banned`

**Réponse 200**
```json
[
  {
    "id": "ban-001",
    "mac": "AA:BB:CC:DD:EE:FF",
    "reason": "IP_SPOOFING_ATTEMPT",
    "bannedAt": "2026-10-15T18:45:00.000Z",
    "bannedBy": "admin"
  }
]
```

### `POST /admin/network/ban`

**Payload**
```json
{
  "macAddress": "AA:BB:CC:DD:EE:FF",
  "reason": "IP_SPOOFING_ATTEMPT",
  "adminKey": "MasterAdminKey2026!"
}
```

### `POST /admin/network/unban`

**Payload**
```json
{
  "macAddress": "AA:BB:CC:DD:EE:FF",
  "adminKey": "MasterAdminKey2026!"
}
```

### `GET /admin/security/logs`

**Réponse 200**
```json
{
  "total": 15,
  "page": 1,
  "limit": 50,
  "entries": [
    {
      "id": "log-501",
      "timestamp": "2026-10-15T18:42:10.000Z",
      "type": "IP_SPOOFING_ATTEMPT",
      "severity": "high",
      "teamId": "team-02",
      "teamName": "RootExploit",
      "ip": "192.168.1.99",
      "mac": "AA:BB:CC:DD:EE:FF",
      "message": "Soumission depuis une IP non associée au bail DHCP.",
      "resolved": false
    }
  ]
}
```

### `POST /admin/security/logs/:id/resolve`

### `GET /admin/security/audit`

**Réponse 200**
```json
{
  "total": 342,
  "page": 1,
  "limit": 50,
  "entries": [
    {
      "id": "aud-9001",
      "timestamp": "2026-10-15T19:05:00.000Z",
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

### `GET /admin/containers`

**Réponse 200**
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

### `POST /admin/containers/reset-terminal`

**Payload**
```json
{
  "teamId": "team-01",
  "adminKey": "MasterAdminKey2026!"
}
```

---

## 16. Administration — Dashboard, exports & audit

### `GET /admin/dashboard`

**Réponse 200**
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
    { "rank": 1, "teamId": "team-01", "teamName": "CyberHackers", "points": 350 }
  ]
}
```

### `GET /admin/export/scores.csv`

**Réponse** : Fichier CSV brut
```csv
rank,team_id,team_name,points,solved_count,last_solve
1,team-01,CyberHackers,350,3,2026-10-15T18:40:00Z
2,team-02,RootExploit,100,1,2026-10-15T18:20:00Z
```

### `GET /admin/export/submissions.csv`

**Réponse** : Fichier CSV brut avec toutes les soumissions.

---

## 17. Administration — Sites fictifs  

### 17.1 Templates de sites

### `GET /admin/site-templates`

**Réponse 200**
```json
[
  {
    "id": "tpl-login",
    "name": "Page de connexion",
    "description": "Formulaire de connexion classique",
    "category": "authentication",
    "isSystem": true,
    "variablesSchema": {
      "title": { "type": "string", "default": "Connexion", "label": "Titre" },
      "form_action": { "type": "string", "default": "/login", "label": "Action du formulaire" },
      "submit_text": { "type": "string", "default": "Se connecter", "label": "Texte du bouton" }
    },
    "createdAt": "2026-10-15T18:00:00.000Z"
  }
]
```

### `GET /admin/site-templates/:templateId`

Retourne le template complet avec `htmlTemplate`, `cssTemplate`, `jsTemplate`.

### `POST /admin/site-templates`

**Payload**
```json
{
  "name": "Login Page Custom",
  "description": "Variante personnalisée",
  "category": "authentication",
  "htmlTemplate": "<!DOCTYPE html>...",
  "cssTemplate": "body { ... }",
  "jsTemplate": "console.log('hello');",
  "variablesSchema": { "title": { "type": "string", "default": "Login" } }
}
```

### `PUT /admin/site-templates/:templateId`

### `DELETE /admin/site-templates/:templateId`

  Les templates système (`isSystem: true`) ne peuvent pas être modifiés ni supprimés.

### 17.2 Sites

### `GET /admin/sites`

**Réponse 200**
```json
[
  {
    "id": "site-01",
    "name": "Portail RH",
    "mode": "config",
    "templateName": "Page de connexion",
    "entryPoint": "index.html",
    "deployments": [
      { "networkId": "net-binome-01", "domain": "rh.lab", "deployed": true },
      { "networkId": "net-binome-02", "domain": "rh.lab", "deployed": true }
    ],
    "createdAt": "2026-10-15T18:00:00.000Z"
  }
]
```

### `GET /admin/sites/:siteId`

### `POST /admin/sites`

**Payload**
```json
{
  "name": "Portail RH",
  "mode": "config",
  "templateId": "tpl-login",
  "entryPoint": "index.html"
}
```

### `PUT /admin/sites/:siteId`

**Payload (mode config)**
```json
{
  "name": "Portail RH v2",
  "config": {
    "title": "Portail RH - Connexion",
    "metaDescription": "Accès employé",
    "variables": { "form_action": "/login", "submit_text": "Accéder" },
    "robotsTxt": "User-agent: *\nDisallow: /admin/",
    "extraJson": { "users": ["admin", "guest"] },
    "readmeMd": "# Documentation\n..."
  }
}
```

### `DELETE /admin/sites/:siteId`

  Le site doit être undéployé avant suppression.

### `POST /admin/sites/:siteId/upload` (multipart/form-data, mode upload uniquement)

**Payload** : `archive` (fichier ZIP, max 50 MB)

**Réponse 200**
```json
{
  "success": true,
  "message": "Archive décompressée avec succès.",
  "upload": {
    "filesCount": 15,
    "files": [
      { "id": "file-01", "path": "/index.html", "mimeType": "text/html", "sizeBytes": 2048 }
    ],
    "hasEntryPoint": true
  }
}
```

### `POST /admin/sites/:siteId/files` (multipart/form-data)

Upload d'un fichier unique (max 10 MB).

### `DELETE /admin/sites/:siteId/files/:fileId`

### `POST /admin/sites/:siteId/deploy`

**Payload**
```json
{
  "networkIds": ["all"],
  "domain": "rh.lab",
  "configOverride": { "challengeId": "chal-01" },
  "applyMode": "live_update",
  "adminKey": "MasterAdminKey2026!"
}
```

**Modes** :
- `networkIds: ["all"]` → déploiement sur tous les réseaux
- `networkIds: ["net-binome-01", "net-binome-02"]` → réseaux spécifiques
- `applyMode: "live_update"` → pas de notification
- `applyMode: "restart_challenge"` → notifie les équipes

  **Limites** : 20 sites max par réseau, 100 fichiers max par site.

### `POST /admin/sites/:siteId/undeploy`

**Payload**
```json
{
  "networkIds": ["net-binome-01"],
  "adminKey": "MasterAdminKey2026!"
}
```

### `GET /admin/sites/:siteId/preview`

**Réponse** : HTML rendu du site (pour prévisualisation admin).

---

## 18. Messages système

### `GET /system/messages`

  **Filtrage automatique** par `targetAudience` :
- `all` → visible par tous
- `team:team-01` → visible uniquement par l'équipe `team-01`
- `user:u-101` → visible uniquement par l'utilisateur `u-101`

**Réponse 200**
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
      "createdAt": "2026-10-15T18:55:00.000Z"
    },
    {
      "id": "msg-002",
      "title": "Nouvelle Épreuve Disponible!",
      "message": "Le Challenge #5 vient d'être débloqué.",
      "severity": "info",
      "displayType": "toast",
      "isDismissible": true,
      "createdAt": "2026-10-15T19:00:00.000Z"
    }
  ]
}
```

### `POST /admin/system/messages`

**Payload**
```json
{
  "title": "Annonce Importante",
  "message": "Un indice gratuit a été ajouté sur 'Portail RH'.",
  "severity": "info",
  "displayType": "toast",
  "isDismissible": true,
  "targetAudience": "all",
  "adminKey": "MasterAdminKey2026!"
}
```

**Valeurs de `targetAudience`** : `"all"`, `"team:team-01"`, `"user:u-101"`

### `GET /admin/system/messages`

Liste tous les messages (admin).

### `DELETE /admin/system/messages/:id`

---

## 19. Santé & statut

### `GET /health`

**Réponse 200**
```json
{
  "status": "operational",
  "ctfState": "running",
  "uptime": 36000,
  "timestamp": "2026-10-15T19:00:00.000Z",
  "services": {
    "database": "up",
    "redis": "up",
    "docker": "up",
    "websocket": "up",
    "scoreboard": "up"
  }
}
```

**Statuts possibles** :
- `operational` : tous les services sont `up`
- `degraded` : au moins un service est `down` ou `degraded`

---

## 20. Codes d'erreur standardisés

### Structure universelle

```json
{
  "success": false,
  "error": {
    "code": "SYSTEM_DATABASE_ERROR",
    "title": "Erreur Système Critique",
    "message": "Base de données indisponible. Patientez.",
    "severity": "critical",
    "displayType": "modal",
    "timestamp": "2026-10-15T19:00:00.000Z",
    "details": "WAL journal locked."
  }
}
```

**`severity`** : `info` | `warning` | `error` | `critical`
**`displayType`** : `toast` | `modal` | `banner`

### Catalogue exhaustif

| Code | HTTP | Signification |
|------|------|---------------|
| `AUTH_TOKEN_EXPIRED` | 401 | Token JWT expiré |
| `AUTH_INVALID_CREDENTIALS` | 401 | Identifiants incorrects |
| `AUTH_REFRESH_INVALID` | 401 | Refresh token révoqué |
| `AUTH_ACCOUNT_LOCKED` | 429 | Compte temporairement verrouillé |
| `AUTH_WEAK_PASSWORD` | 422 | Mot de passe trop faible |
| `FORBIDDEN_ADMIN_ONLY` | 403 | Route réservée admin |
| `NOT_TEAM_CAPTAIN` | 403 | Action Capitaine uniquement |
| `NOT_TEAM_MEMBER` | 403 | Utilisateur hors équipe |
| `ALREADY_IN_TEAM` | 409 | Déjà membre d'une équipe |
| `CAPTAIN_CANNOT_LEAVE` | 409 | Transfert requis avant départ |
| `TEAM_FULL` | 409 | Max membres atteint |
| `TEAM_NAME_TAKEN` | 409 | Nom d'équipe indisponible |
| `USERNAME_TAKEN` | 409 | Pseudo indisponible |
| `EMAIL_TAKEN` | 409 | Email déjà utilisé |
| `JOIN_REQUEST_RATE_LIMITED` | 429 | Trop de demandes |
| `JOIN_REQUEST_EXPIRED` | 410 | Demande expirée |
| `JOIN_REQUEST_ALREADY_DECIDED` | 409 | Demande déjà traitée |
| `INVITATION_EXPIRED` | 410 | Invitation expirée |
| `CHALLENGE_LOCKED` | 403 | Challenge verrouillé |
| `CHALLENGE_COMPOSITION_LOCKED` | 409 | Composition figée |
| `CHALLENGE_NOT_STARTED` | 400 | Challenge pas encore lancé |
| `HINT_LOCKED` | 403 | Indice verrouillé |
| `HINT_ALREADY_UNLOCKED` | 409 | Indice déjà déverrouillé |
| `FLAG_INCORRECT` | 400 | Flag erroné |
| `FLAG_TOKEN_MISSING` | 401 | Token d'accès flag manquant   |
| `FLAG_TOKEN_INVALID` | 401 | Token d'accès flag invalide   |
| `ATTEMPTS_EXHAUSTED` | 429 | Plus de tentatives |
| `RATE_LIMITED` | 429 | Rate-limit global |
| `CTF_PAUSED` | 503 | CTF en pause |
| `CTF_FINISHED` | 503 | CTF terminé |
| `MAINTENANCE_MODE` | 503 | Mode maintenance |
| `REGISTRATION_CLOSED` | 403 | Inscriptions fermées |
| `SYSTEM_DATABASE_ERROR` | 500 | Erreur BDD |
| `DOCKER_CONTAINER_FAILURE` | 500 | Erreur Docker |
| `FILE_TOO_LARGE` | 413 | Fichier trop volumineux |
| `INVALID_JSON` | 400 | JSON malformé |
| `ROUTE_NOT_FOUND` | 404 | Route inexistante |
| `VALIDATION_ERROR` | 400 | Données invalides |
| `INTERNAL_ERROR` | 500 | Erreur interne générique |

---

## 21. Annexe — Index complet des routes

### Authentification & Profils

| Méthode | Route |
|---------|-------|
| `POST` | `/auth/register` |
| `POST` | `/auth/login` |
| `POST` | `/auth/refresh` |
| `POST` | `/auth/logout` |
| `GET` | `/users/me` |
| `PUT` | `/users/me` |
| `PUT` | `/users/me/password` |
| `DELETE` | `/users/me` |
| `GET` | `/users/me/submissions` |
| `GET` | `/users/me/notifications` |
| `POST` | `/users/me/notifications/:id/read` |
| `POST` | `/users/me/notifications/read-all` |

### Équipes

| Méthode | Route |
|---------|-------|
| `GET` | `/teams` |
| `GET` | `/teams/search` |
| `GET` | `/teams/:id` |
| `POST` | `/teams` |
| `GET` | `/teams/me` |
| `PUT` | `/teams/me` |
| `POST` | `/teams/leave` |
| `POST` | `/teams/me/transfer-captain` |
| `DELETE` | `/teams/me/members/:userId` |
| `DELETE` | `/teams/me` |
| `GET` | `/teams/me/activity` |

### Adhésion & Invitations

| Méthode | Route |
|---------|-------|
| `POST` | `/teams/join` |
| `GET` | `/users/me/join-requests` |
| `DELETE` | `/users/me/join-requests/:requestId` |
| `GET` | `/teams/me/join-requests` |
| `POST` | `/teams/me/join-requests/:requestId/approve` |
| `POST` | `/teams/me/join-requests/:requestId/reject` |
| `POST` | `/teams/me/join-requests/bulk-approve` |
| `POST` | `/teams/me/join-requests/:id/expire-now` |
| `POST` | `/teams/me/invitations` |
| `GET` | `/users/me/invitations` |
| `POST` | `/users/me/invitations/:invitationId/accept` |
| `POST` | `/users/me/invitations/:invitationId/reject` |

### Challenges

| Méthode | Route |
|---------|-------|
| `GET` | `/challenges` |
| `GET` | `/challenges/:id` |
| `POST` | `/challenges/:id/submit` |
| `POST` | `/challenges/:id/upload-submission` |
| `DELETE` | `/challenges/:id/upload-submission` |
| `GET` | `/challenges/:id/files/:fileId` |
| `GET` | `/challenges/:id/solves` |
| `POST` | `/challenges/:id/start` |
| `GET` | `/challenges/:id/team-status` |
| `GET` | `/challenges/:id/hints` |
| `GET` | `/challenges/:id/hints/:hintId` |
| `POST` | `/challenges/:id/hints/:hintId/unlock` |
| `GET` | `/challenges/terminal-config` |
| `GET` | `/challenges/:id/flag`   |

### Scoreboard

| Méthode | Route |
|---------|-------|
| `GET` | `/scoreboard/mountain` |
| `GET` | `/scoreboard/leaderboard` |
| `GET` | `/scoreboard/team/:teamId` |

### Administration

| Méthode | Route |
|---------|-------|
| `GET` | `/admin/dashboard` |
| `GET` | `/admin/settings` |
| `PUT` | `/admin/settings` |
| `POST` | `/admin/system/maintenance` |
| `POST` | `/admin/scoreboard/recalculate` |
| `GET` | `/admin/challenges` |
| `GET` | `/admin/challenges/:id` |
| `GET` | `/admin/challenges/:id/preview` |
| `POST` | `/admin/challenges` |
| `PUT` | `/admin/challenges/:id` |
| `POST` | `/admin/challenges/:id/duplicate` |
| `POST` | `/admin/challenges/:id/publish` |
| `POST` | `/admin/challenges/:id/unpublish` |
| `DELETE` | `/admin/challenges/:id` |
| `PUT` | `/admin/challenges/reorder` |
| `POST` | `/admin/challenges/:id/force-unlock` |
| `POST` | `/admin/challenges/:id/reset-solves` |
| `GET` | `/admin/challenges/:id/flags`   |
| `POST` | `/admin/challenges/:id/regenerate-flag`   |
| `GET` | `/admin/users` |
| `POST` | `/admin/users/:id/ban` |
| `POST` | `/admin/users/:id/unban` |
| `POST` | `/admin/users/:id/reset-password` |
| `POST` | `/admin/users/:id/force-logout` |
| `GET` | `/admin/teams` |
| `DELETE` | `/admin/teams/:id` |
| `POST` | `/admin/teams/:id/force-member` |
| `GET` | `/admin/network/map` |
| `GET` | `/admin/network/banned` |
| `POST` | `/admin/network/ban` |
| `POST` | `/admin/network/unban` |
| `GET` | `/admin/security/logs` |
| `POST` | `/admin/security/logs/:id/resolve` |
| `GET` | `/admin/security/audit` |
| `GET` | `/admin/containers` |
| `POST` | `/admin/containers/reset-terminal` |
| `GET` | `/admin/export/scores.csv` |
| `GET` | `/admin/export/submissions.csv` |
| `GET` | `/admin/system/messages` |
| `POST` | `/admin/system/messages` |
| `DELETE` | `/admin/system/messages/:id` |
| `GET` | `/admin/site-templates`   |
| `GET` | `/admin/site-templates/:templateId`   |
| `POST` | `/admin/site-templates`   |
| `PUT` | `/admin/site-templates/:templateId`   |
| `DELETE` | `/admin/site-templates/:templateId`   |
| `GET` | `/admin/sites`   |
| `GET` | `/admin/sites/:siteId`   |
| `POST` | `/admin/sites`   |
| `PUT` | `/admin/sites/:siteId`   |
| `DELETE` | `/admin/sites/:siteId`   |
| `POST` | `/admin/sites/:siteId/upload`   |
| `POST` | `/admin/sites/:siteId/files`   |
| `DELETE` | `/admin/sites/:siteId/files/:fileId`   |
| `POST` | `/admin/sites/:siteId/deploy`   |
| `POST` | `/admin/sites/:siteId/undeploy`   |
| `GET` | `/admin/sites/:siteId/preview`   |

### Système

| Méthode | Route |
|---------|-------|
| `GET` | `/system/messages` |
| `GET` | `/health` |

---

##   Changelog v3.0 → v3.1

### Ajouts majeurs
-   **Section 10** : Sites fictifs & Flags dynamiques
-   **Section 17** : Administration des sites fictifs et templates
-   **Route `GET /challenges/:id/flag`** : Accès au flag dynamique via token
-   **Routes admin flags** : `GET /admin/challenges/:id/flags`, `POST /admin/challenges/:id/regenerate-flag`
-   **Routes admin sites** : 13 nouveaux endpoints
-   **Routes admin templates** : 5 nouveaux endpoints
-   **Codes d'erreur** : `FLAG_TOKEN_MISSING`, `FLAG_TOKEN_INVALID`

### Améliorations de sécurité
-   **Auth admin hybride** : JWT admin OU `adminKey` (rétro-compatible)
-   **Refresh tokens rotatifs** : Détection de réutilisation → révocation famille
-   **Rate limiting Redis** : Distribué, par IP et utilisateur
-   **Politique mot de passe** : Validation stricte (8+ chars, complexité)
-   **Verrouillage compte** : 10 échecs → 15 min de lockout
-   **Audit trail complet** : Toutes les actions admin tracées

### Améliorations fonctionnelles
-   **Scoreboard freeze** : Manuel + auto (basé sur `eventEnd` - `freezeBeforeEndSeconds`)
-   **Messages système ciblés** : `targetAudience` (all, team:X, user:X)
-   **Health check complet** : Database, Redis, Docker, WebSocket, Scoreboard
-   **Téléchargement attachments** : `GET /challenges/:id/files/:fileId` avec masquage conditionnel

---

**Documentation API — Plateforme CTF Air-Gapped**
**Version 3.1 — Fin du document**