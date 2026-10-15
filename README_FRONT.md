# 📘 README — Cahier de Vue Frontend Détaillé
## Plateforme CTF Air-Gapped — Interface React JS

**Version UI : 1.1**
**Stack : React JS + Vite + Bootstrap (@react-bootstrap) + CSS modulaire**
**Design System : Dark Theme / Green Neon / Cyber Aesthetic**
**Auteur du frontend : à compléter**
**Basé sur : Documentation API v3.1 — @jjc**

---

## Table des matières

1. Philosophie de design & identité visuelle
2. Dépendances nécessaires
3. Arborescence du projet
4. Système de routage (App.jsx unique)
5. Système de thème & fichiers CSS
6. Animation d'arrière-plan (Canvas Matrix Hybride)
7. Composants transverses
8. Pages publiques
9. Pages d'authentification
10. Pages utilisateur
11. Pages équipe
12. Pages challenges
13. Terminal WebSocket intégré
14. Scoreboard (Mountain + Leaderboard)
15. Pages administration
16. Modèle des sites fictifs et des flags dynamiques
17. Notifications & messages système
18. Responsive & accessibilité
19. Performance & bonnes pratiques
20. Checklist de développement
21. Changelog

---

## 1. Philosophie de design & identité visuelle

### 1.1 Nom de la plateforme

L'interface porte par défaut le nom **CTF-AirGapped**. Ce nom est récupéré dynamiquement depuis le backend afin qu'il puisse être modifié sans redéploiement du frontend. Deux sources sont prévues : la réponse de `GET /health` et la réponse de `GET /admin/settings`, avec un champ complémentaire à prévoir côté API. En l'absence de ces champs, le frontend retombe sur la valeur par défaut. Le nom est stocké dans un contexte système et réutilisé partout : navbar, titre d'onglet navigateur, footer, pages d'authentification, page publique.

### 1.2 Identité visuelle

L'identité repose sur un contraste fort entre un fond très sombre et des accents vert néon rappelant le monde du hacking, des terminaux et de la cybersécurité. Le vert est la couleur signature : il symbolise le succès, la validation d'un flag, la connexion active et toute action positive.

Palette de couleurs :

- Fond principal : noir profond légèrement teinté de vert.
- Fond secondaire : gris très sombre légèrement bleuté, utilisé pour les cartes et panneaux.
- Fond tertiaire : gris plus clair, utilisé pour les inputs, blocs de code et zones inactives.
- Vert néon primaire : couleur des boutons d'action, bordures actives et effets de glow.
- Vert néon secondaire : variante utilisée au survol et pour les états intermédiaires.
- Vert sombre : utilisé en fond d'accent pour badges et zones validées.
- Cyan : utilisé pour les informations neutres et les liens.
- Ambre : utilisé pour les avertissements.
- Rouge : utilisé pour les erreurs, les comptes bannis et les actions dangereuses.
- Texte primaire : blanc cassé légèrement teinté vert pour la lisibilité.
- Texte secondaire : gris vert désaturé pour les labels et métadonnées.

Polices :

- Titres et éléments techniques : police monospace de type JetBrains Mono.
- Corps de texte : police sans-serif moderne de type Inter.

### 1.3 Principes directeurs

- Thème sombre par défaut, sans option de thème clair, afin de conserver une identité forte.
- Le vert est réservé aux actions positives, aux succès et aux états actifs.
- Micro-animations présentes partout : survol, focus, transitions douces entre 150 et 250 millisecondes.
- Effet de glow discret sur les éléments actifs, jamais agressif.
- Coins légèrement arrondis pour évoquer une carte ou un terminal.
- Aucune surcharge visuelle : le contenu prime toujours sur l'effet.
- Toutes les icônes de l'interface sont fournies exclusivement par la bibliothèque React Icons. Aucun emoji, aucun caractère Unicode décoratif, aucune image externe pour les icônes.

---

## 2. Dépendances nécessaires

Le projet est basé sur Vite avec React. Les dépendances suivantes sont nécessaires.

Dépendances de production :

- `react` et `react-dom` : cœur de l'application.
- `react-router-dom` : routage côté client.
- `bootstrap` : feuille de style de base et utilitaires.
- `react-bootstrap` : composants Bootstrap réutilisables (Grid, Modal, Offcanvas, Dropdown, Tabs, Table, Form, Button, Badge, Alert, ProgressBar, Spinner, Tooltip, OverlayTrigger, Accordion, Nav).
- `react-icons` : source unique de toutes les icônes de l'interface. Les familles utilisées sont principalement : `Fi` (Feather) pour les icônes d'interface, `Fa` (Font Awesome) pour les icônes d'équipe, de trophée, de terminal, `Bi` (Boxicons) pour certaines icônes de fichiers, `Lu` (Lucide) pour les icônes de sécurité et de réseau. Cette liste est donnée à titre indicatif et peut être ajustée selon les besoins, mais toute icône doit provenir de `react-icons`.
- `axios` : client HTTP centralisé avec intercepteurs pour le JWT et le refresh token.
- `@xterm/xterm` : émulateur de terminal pour l'intégration WebSocket.
- `@xterm/addon-fit` : ajustement automatique de la taille du terminal.
- `@xterm/addon-web-links` : détection et clic sur les liens dans le terminal.
- `@xterm/addon-webgl` : rendu accéléré par WebGL pour le terminal (optionnel, fallback canvas natif).
- `recharts` : graphiques légers pour le tableau de bord administrateur.
- `date-fns` : manipulation et formatage des dates et durées.
- `zustand` : gestion d'état légère pour les contextes transverses (authentification, système, notifications). Alternative possible : Context API natif de React, au choix de l'équipe.
- `react-hook-form` : gestion des formulaires et validation.
- `yup` : schémas de validation associés aux formulaires.
- `dompurify` : assainissement du HTML brut affiché dans les aperçus de sites fictifs.
- `qrcode.react` : génération de QR codes pour les tokens WebSocket ou les codes de ralliement (optionnel).
- `react-use` : collection de hooks utilitaires (polling, debounce, souris, visibilité de page).

Dépendances de développement :

- `vite` : bundler et serveur de développement.
- `@vitejs/plugin-react` : plugin React pour Vite.
- `eslint` et `eslint-plugin-react` : analyse statique.
- `prettier` : formatage du code.
- `sass` : optionnel, uniquement si l'équipe souhaite utiliser des variables SCSS en complément des variables CSS. Sinon, le projet reste en CSS pur.

Aucune bibliothèque d'icônes autre que `react-icons` n'est autorisée. Aucun sprite SVG externe. Aucune police d'icônes. Toutes les icônes sont importées à la demande depuis `react-icons` pour bénéficier du tree-shaking.

---

## 3. Arborescence du projet

Le projet suit une structure modulaire pensée pour un hackathon. Chaque domaine fonctionnel possède son dossier. Les composants réutilisables sont isolés des pages. Les styles sont centralisés. Les appels API sont regroupés par domaine.

Organisation générale :

- Un dossier `public` contenant le favicon et le manifest.
- Un dossier `src` contenant tout le code source.
- Un dossier `api` regroupant l'instance HTTP et les modules d'appel par domaine : authentification, équipes, challenges, scoreboard, administration, système, sites fictifs, flags dynamiques.
- Un dossier `context` regroupant les contextes React ou les stores Zustand : authentification, thème, notifications, système.
- Un dossier `hooks` regroupant les hooks personnalisés : appel API, polling, debounce, WebSocket.
- Un dossier `components` subdivisé en sous-dossiers : layout, background, common, team, challenge, scoreboard, terminal, admin, sites.
- Un dossier `pages` subdivisé par domaine : public, auth, user, team, challenge, scoreboard, admin, sites.
- Un dossier `styles` contenant tous les fichiers CSS, subdivisé en thème global, base, overrides Bootstrap, animations, layout, composants et pages.
- Un dossier `utils` regroupant les formatteurs, validateurs, constantes et la table de correspondance des codes d'erreur API vers les messages utilisateur.
- Un dossier `assets` pour les images non iconographiques et le logo.

Règles strictes :

- Tout le routage est centralisé dans un unique fichier `App.jsx`. Aucune route n'est déclarée ailleurs.
- Chaque page est autonome et importe ses propres composants.
- Tous les styles sont centralisés dans `styles/`. Aucun CSS-in-JS, aucun module CSS.
- Bootstrap est utilisé via `@react-bootstrap` pour la structure. Le rendu visuel est entièrement surchargé via un fichier dédié.
- Toutes les icônes proviennent de `react-icons`.

---

## 4. Système de routage (App.jsx unique)

### 4.1 Principe

Toutes les routes de l'application sont déclarées dans un seul fichier `App.jsx`. Ce fichier enveloppe l'ensemble de l'application dans une série de providers : thème, authentification, système, notifications. Un composant de fond animé est monté globalement en position fixe, derrière tout le contenu. Un composant de layout applicatif fournit la navbar, la sidebar contextuelle et le footer, puis rend les routes via un point de sortie.

### 4.2 Liste des routes

Routes publiques, accessibles sans authentification :

- La racine de l'application correspond à la page publique principale.
- La page de connexion.
- La page d'inscription.
- La page scoreboard.

Routes utilisateur, protégées par authentification :

- La page de profil.
- La page des notifications.
- La page des soumissions.

Routes équipes :

- Liste des équipes.
- Création d'équipe.
- Détail d'une équipe.
- Gestion de son équipe (capitaine).
- Demandes d'adhésion reçues (capitaine).
- Invitations reçues (utilisateur).

Routes challenges :

- Liste des challenges.
- Détail d'un challenge.
- Page terminal plein écran.

Routes administration, protégées par rôle admin :

- Tableau de bord.
- Paramètres globaux.
- Gestion des challenges.
- Éditeur de challenge (création et modification).
- Gestion des utilisateurs.
- Gestion des équipes.
- Gestion des sites fictifs.
- Éditeur de site fictif.
- Gestion des templates de sites.
- Carte réseau.
- Sécurité.
- Audit.
- Conteneurs.
- Messages système.
- Gestion des flags dynamiques par challenge.

Une route attrape-tout redirige vers une page introuvable.

### 4.3 Gardes d'accès

Deux composants de garde entourent les routes sensibles :

- Une garde d'authentification qui redirige vers la page de connexion si aucun jeton d'accès n'est présent. Elle gère aussi le rafraîchissement silencieux du jeton en arrière-plan.
- Une garde d'administration qui vérifie le rôle de l'utilisateur et redirige vers la racine si l'utilisateur n'est pas administrateur.

Le nom de la plateforme est injecté dans toute l'application via le contexte système.

---

## 5. Système de thème & fichiers CSS

### 5.1 Principe

Tous les styles sont centralisés dans le dossier `styles`. Aucune valeur de couleur ni d'espacement n'est écrite en dur dans les composants. Tout passe par des variables CSS globales déclarées à la racine du document.

### 5.2 Organisation des fichiers CSS

- Un fichier de thème global déclarant toutes les variables de couleur, de typographie, de rayon et de transition.
- Un fichier de base pour le reset et la typographie globale.
- Un fichier de surcharge Bootstrap qui redéfinit le rendu des composants natifs : boutons, cartes, formulaires, modales, dropdowns, tableaux, barres de progression, badges, alertes.
- Un fichier d'animations contenant toutes les keyframes globales : pulsation, ligne de scan, apparition en fondu, secousse d'erreur.
- Un fichier de layout pour la navbar, la sidebar, le footer et la structure d'AppShell.
- Un sous-dossier de composants : navbar, cartes, boutons, terminal, scoreboard, formulaires, sites.
- Un sous-dossier de pages : page publique, pages d'authentification, pages d'administration, pages de sites.

### 5.3 Surcharge de Bootstrap

Les composants Bootstrap sont utilisés pour leur structure et leur logique, mais leur apparence est entièrement reprise :

- Les boutons primaires deviennent transparents avec bordure verte et texte vert, puis se remplissent de vert au survol.
- Les cartes deviennent des panneaux sombres avec bordure fine, dont la bordure s'illumine au survol.
- Les champs de formulaire adoptent un fond tertiaire, une bordure discrète, et une bordure verte avec glow au focus.
- Les modales, offcanvas et dropdowns adoptent le fond secondaire et les accents verts.
- Les tableaux sont redessinés avec des séparateurs discrets et des lignes survolables.

### 5.4 Ordre de chargement

L'ordre de chargement des styles dans le point d'entrée est strict : d'abord Bootstrap natif, puis le thème global, puis le reset, puis la surcharge Bootstrap, puis les animations, puis le layout, puis les styles de composants et de pages.

---

## 6. Animation d'arrière-plan (Canvas Matrix Hybride)

### 6.1 Objectif

Créer une ambiance cyber vivante, discrète, non intrusive, sans impact perceptible sur les performances, même sur mobile et sur machines modestes.

### 6.2 Architecture technique

Un composant dédié monte un canvas en position fixe derrière tout le contenu, couvrant l'intégralité de la fenêtre, sans capture d'événements souris.

Trois couches de particules cohabitent :

- Une couche de fond évoquant une pluie de caractères type Matrix, composée de katakana et de chiffres hexadécimaux, très peu opaque, descente lente.
- Une couche intermédiaire de nœuds de données disposés aléatoirement, reliés entre eux par des lignes lorsqu'ils sont proches, formant une constellation évoquant un réseau.
- Une couche d'avant-plan composée de petits paquets lumineux qui voyagent le long des lignes, évoquant des paquets réseau.

Un effet complémentaire de grille en perspective au sol, très subtil, peut renforcer l'ambiance sans surcharger.

### 6.3 Optimisation

Plusieurs techniques sont employées pour garantir la fluidité :

- Calcul des positions dans un Web Worker dédié, afin de libérer le thread principal.
- Utilisation d'OffscreenCanvas lorsque le navigateur le supporte, pour un rendu entièrement hors thread principal.
- Plafonnement du ratio de pixels à une valeur raisonnable pour éviter la surcharge sur écrans haute densité.
- Fréquence d'images adaptative : élevée sur desktop, réduite sur mobile ou sur machines à faible nombre de cœurs.
- Mise en pause automatique de l'animation lorsque l'onglet n'est plus visible.
- Désactivation ou forte réduction si l'utilisateur a activé la préférence système de réduction des animations.
- Nombre de particules calculé en fonction de la surface de l'écran, avec un plafond strict.

### 6.4 Comportements contextuels

L'animation s'adapte au contexte :

- Sur la page terminal, l'animation passe en opacité réduite pour ne pas gêner la lecture.
- Sur l'éditeur de sites côté administration, l'animation est désactivée pour préserver la lisibilité du code.
- Sur la page publique, l'animation est pleinement active et un léger voile radial assombrit le centre pour garantir la lisibilité du timer et du scoreboard.

---

## 7. Composants transverses

### 7.1 Navbar

La navbar est persistante sur toutes les pages authentifiées et sur la page publique. Elle contient le logo et le nom dynamique de la plateforme, les liens principaux vers les challenges, les équipes, le scoreboard et le terminal, une cloche de notifications avec compteur, un menu utilisateur avec avatar, et une entrée administrateur visible uniquement pour les admins. Un bandeau d'état global s'affiche sous la navbar si le CTF est en pause, terminé ou en maintenance. Sur mobile, la navbar se replie en un panneau latéral.

Icônes associées, toutes issues de `react-icons` : bouclier pour l'administration, cloche pour les notifications, terminal pour l'accès au terminal, liste pour les challenges, personnes pour les équipes, barre de progression pour le scoreboard, menu hamburger pour le repli mobile, croix pour la fermeture, chevron pour les menus déroulants.

### 7.2 Sidebar

La sidebar est contextuelle : elle affiche une navigation secondaire adaptée à la section courante. Sur les pages challenges et équipes, elle propose des filtres et des catégories. Sur les pages d'administration, elle propose un menu vertical complet listant toutes les sections d'administration. Elle est repliable et son état est mémorisé localement.

### 7.3 ConfirmDialog

Ce composant est utilisé pour toutes les actions sensibles : transfert de capitaine, exclusion d'un membre, dissolution d'équipe, approbation ou rejet d'une demande, déverrouillage d'un indice payant, régénération de flag, et toute action administrative. Il affiche une modale sombre dont le titre et la couleur varient selon la sévérité, et il exige soit le mot de passe du capitaine, soit la clé administrateur selon le contexte.

Icônes associées : triangle d'avertissement pour les actions sensibles, corbeille pour les suppressions, cadenas pour les confirmations par mot de passe.

### 7.4 Toasts et centre de notifications

Les toasts sont utilisés pour les retours rapides : succès en vert, information en cyan, avertissement en ambre, erreur en rouge. Ils disparaissent automatiquement après quelques secondes, sauf en cas d'erreur où le délai est prolongé. Le centre de notifications gère les messages système persistants, avec trois types d'affichage : toast, bandeau fixe non dismissible, ou modale bloquante pour les erreurs critiques.

Icônes associées : coche pour le succès, croix pour l'erreur, point d'exclamation pour l'avertissement, lettre d'information pour l'information neutre.

### 7.5 ErrorBanner

Ce composant affiche un bandeau d'erreur contextuel. Il s'appuie sur une table de correspondance qui transforme chaque code d'erreur API en titre lisible, message utilisateur et action suggérée.

---

## 8. Pages publiques

### 8.1 Page publique principale

C'est la page signature de la plateforme, accessible sans authentification. Elle est conçue pour être projetée sur grand écran pendant l'événement.

Structure sur grand écran :

- La navbar publique avec le nom de la plateforme et un bouton de connexion.
- Un timer événementiel occupant toute la largeur, en très grande taille, centré, en police monospace.
- En dessous, une zone divisée horizontalement : environ soixante-dix pour cent de la largeur pour la vue Montagne du scoreboard, et trente pour cent pour un classement compact des meilleures équipes.
- Un footer discret avec le statut système, la version et le nom de l'auteur.

Détails du timer :

- Il affiche soit le temps restant avant le début de l'événement, soit le temps restant avant la fin, soit un état terminé selon la situation.
- Il change de couleur selon le temps restant : vert normal, ambre sous un seuil, rouge sous un seuil plus critique.
- Un badge indique si le scoreboard est figé.
- Un indicateur visuel affiche l'état du CTF : en cours, en pause, terminé.

Détails de la vue Montagne :

- Une silhouette de montagne dessinée en SVG, avec des terrasses représentant les niveaux du challenge.
- Chaque équipe est représentée par un point lumineux positionné sur son niveau actuel.
- Les équipes d'un même niveau sont réparties sur la largeur de la terrasse.
- Au survol d'une équipe, une infobulle affiche son nom, ses points, son nombre de solves et son rang.
- Un clic sur une équipe redirige vers la page dédiée de cette équipe.

Détails du classement compact :

- Liste des dix premières équipes avec logo, nom, points et badge premier sang.
- Rafraîchissement automatique à intervalle régulier.
- Chaque ligne est cliquable vers la page de l'équipe.

Comportement responsive :

- Sur mobile, le timer est réduit mais reste lisible.
- La vue Montagne passe en pleine largeur.
- Le classement compact passe en dessous, défilable.

### 8.2 Page introuvable

Page sobre affichant un message d'erreur, une illustration discrète et un bouton de retour à l'accueil.

---

## 9. Pages d'authentification

### 9.1 Page de connexion

- Carte centrée, largeur limitée, fond secondaire, bordure verte au focus.
- Champs : nom d'utilisateur et mot de passe, avec bascule d'affichage du mot de passe.
- Bouton principal de connexion.
- Lien vers l'inscription.
- Gestion fine des erreurs : identifiants incorrects, compte verrouillé, limite de tentatives atteinte avec compte à rebours.
- Après connexion, redirection vers la liste des challenges.
- Si le mot de passe doit être changé, redirection forcée vers le profil avec modale explicative.

Icônes associées : utilisateur, cadenas, œil ouvert et œil barré pour la bascule du mot de passe.

### 9.2 Page d'inscription

- Champs : nom d'utilisateur, nom complet, email, mot de passe, confirmation.
- Indicateur de force du mot de passe sous forme de barre et de règles cochées en temps réel : longueur minimale, majuscule, minuscule, chiffre, caractère spécial.
- Validation de l'email par expression régulière.
- Gestion des erreurs : nom déjà pris, email déjà utilisé, mot de passe trop faible.
- Si les inscriptions sont fermées, le formulaire est désactivé et un message clair est affiché.

Icônes associées : utilisateur, enveloppe, cadenas, coche pour les règles satisfaites, croix pour les règles non satisfaites.

---

## 10. Pages utilisateur

### 10.1 Page de profil

- En-tête avec avatar, nom d'utilisateur, nom complet, badge de rôle, badge d'équipe.
- Cartes de statistiques : points totaux, nombre de solves, rang.
- Onglets : profil (nom complet, email, avatar), sécurité (changement de mot de passe), zone dangereuse (suppression du compte avec double confirmation).

Icônes associées : utilisateur, cadenas, corbeille, disquette pour la sauvegarde, appareil photo pour l'avatar.

### 10.2 Page des notifications

- Liste paginée des notifications.
- Chaque élément affiche une icône selon le type, un titre, un message et un horodatage relatif.
- Un clic marque la notification comme lue et redirige si nécessaire.
- Bouton de marquage global comme lu.
- Filtres : non lues, toutes.

Icônes associées : cloche, coche, croix, enveloppe, trophée, cadenas ouvert, information, triangle d'avertissement.

### 10.3 Page des soumissions

- Tableau listant les soumissions : challenge, date, statut, points, premier sang.
- Tri par date décroissante par défaut.
- Chaque ligne mène à la page du challenge correspondant.

---

## 11. Pages équipe

### 11.1 Liste des équipes

- Barre de recherche avec temporisation.
- Grille de cartes d'équipe : logo, nom, capitaine, nombre de membres sur maximum, badge indiquant si les demandes sont ouvertes.
- Bouton contextuel : rejoindre si l'utilisateur n'est pas dans une équipe, voir sinon.
- Filtres : demandes ouvertes, équipes non complètes.

Icônes associées : personnes, loupe, porte ouverte, œil.

### 11.2 Création d'équipe

- Formulaire multipart avec nom, code de ralliement, logo.
- Aperçu en direct de la carte équipe.
- Validation du nom unique.

### 11.3 Détail d'une équipe

- En-tête : logo, nom, capitaine, statistiques.
- Liste des membres avec rôle.
- Le code de ralliement n'est jamais affiché publiquement.
- Si l'utilisateur n'est pas dans une équipe, un bouton permet de demander à rejoindre, avec modale demandant le code et un message.
- Affichage des contraintes de composition si un challenge actif impose des règles.

Icônes associées : personnes, couronne pour le capitaine, porte ouverte pour rejoindre.

### 11.4 Gestion de son équipe (capitaine)

- Onglets : informations (nom, logo), code (affichage, régénération), membres (liste avec exclusion), transfert (sélection d'un nouveau capitaine avec confirmation par mot de passe), dissolution (confirmation par nom d'équipe et mot de passe).
- Le code de ralliement est masqué par défaut, avec bascule d'affichage et copie dans le presse-papiers.

Icônes associées : couronne, cadenas, corbeille, échange, œil, copie.

### 11.5 Demandes d'adhésion reçues (capitaine)

- Liste des demandes avec avatar, nom d'utilisateur, nom complet, points, message, temps restant avant expiration.
- Actions : approuver, rejeter avec raison, expirer immédiatement.
- Sélection multiple pour approbation en masse.
- Retour visuel en cas d'échec, notamment si l'équipe est complète.

Icônes associées : coche, croix, horloge, personnes.

### 11.6 Invitations reçues

- Liste des invitations avec équipe émettrice, capitaine, message, statut.
- Actions : accepter, rejeter avec raison.
- Bannière d'avertissement si l'utilisateur est déjà dans une équipe : accepter annulera ses autres demandes.

Icônes associées : enveloppe, coche, croix.

---

## 12. Pages challenges

### 12.1 Liste des challenges

- Filtres : catégorie, statut (verrouillé, déverrouillé, en cours, résolu), difficulté.
- Tri : points, niveau, ordre.
- Grille de cartes de challenge affichant titre, catégorie, points, niveau, statut, tentatives restantes, icônes indicatives.
- Aucun contenu sensible n'est affiché dans la liste, conformément au masquage conditionnel de l'API.

Icônes associées : cadenas pour verrouillé, cadenas ouvert pour déverrouillé, cible pour cible réseau, trombone pour pièces jointes, ampoule pour indices, drapeau pour flag.

### 12.2 Détail d'un challenge

Structure sur grand écran :

- Colonne principale : contexte, instructions, indices, fichiers joints, formulaire de soumission de flag, liste des solves.
- Colonne latérale : informations (points, niveau, tentatives, limite de débit), cible réseau avec bouton d'ouverture, contraintes d'équipe, bouton de démarrage.

Détails :

- Le contexte et les instructions sont masqués si le challenge est verrouillé, avec affichage des prérequis.
- La cible réseau affiche le domaine, l'IP et le port, avec un bouton pour ouvrir dans un nouvel onglet.
- Les contraintes d'équipe affichent les règles de composition et un bouton de démarrage si la composition est valide.
- Le formulaire de soumission affiche un retour immédiat en vert ou rouge, avec secousse en cas d'erreur, compte à rebours en cas de limite de débit, et animation spéciale pour le premier sang.
- Les indices non débloqués affichent un bouton de déverrouillage avec confirmation, puis une révélation progressive du texte.
- Les pièces jointes sont téléchargeables individuellement.
- Si un rendu de fichier est requis, une zone de dépôt permet l'envoi multipart avec affichage de l'empreinte et de la taille.
- La liste des solves affiche les équipes ayant résolu, avec mise en avant du premier sang.

Icônes associées : cible, ampoule, trombone, drapeau, horloge, personnes, cadenas, cadenas ouvert, téléchargement, téléversement, trophée.

### 12.3 Page terminal

Page plein écran, sans sidebar. Voir section 13.

---

## 13. Terminal WebSocket intégré

### 13.1 Intégration technique

Le terminal est basé sur `@xterm/xterm`, complété par les modules d'ajustement, de liens web et, en option, de rendu WebGL.

Flux de connexion :

- Le frontend appelle la route de configuration du terminal pour obtenir l'URL WebSocket, le jeton éphémère et la durée de vie.
- Il ouvre une connexion WebSocket en incluant le jeton.
- Le jeton expire au bout de cinq minutes, une reconnexion silencieuse est déclenchée automatiquement peu avant l'expiration.
- En cas de déconnexion, un bouton de reconnexion et un compte à rebours sont affichés.

### 13.2 Interface

- Barre d'outils en haut : statut de connexion sous forme de pastille, nom d'hôte, boutons copier, coller, plein écran, effacer.
- Zone de terminal occupant tout l'espace restant.
- Thème du terminal aligné sur la palette globale : fond principal, curseur vert, sélection vert sombre, couleurs ANSI mappées sur la palette de la plateforme.
- Apparition en fondu à l'ouverture, bordure qui s'illumine au focus, animation de fond en opacité réduite.
- Adaptation mobile avec barre d'outils compacte et clavier natif.

### 13.3 Sécurité

- Le jeton WebSocket n'est jamais exposé en clair dans les journaux du navigateur.
- En cas d'expiration, un nouveau jeton est demandé avant reconnexion.

Icônes associées : terminal, copie, presse-papiers, plein écran, réduction, effacement, actualisation.

---

## 14. Scoreboard (Mountain + Leaderboard)

### 14.1 Page scoreboard

- Onglets : Montagne et Classement.
- Bandeau de freeze si le scoreboard est figé.
- Horodatage de la dernière mise à jour.

### 14.2 Vue Montagne

La vue Montagne est réalisée entièrement en SVG pour garantir légèreté et fluidité.

Concept : une silhouette de montagne stylisée, découpée en terrasses horizontales représentant chacune un niveau de difficulté. Chaque équipe est un point lumineux placé sur la terrasse correspondant à son niveau actuel.

Positionnement :

- Chaque niveau dispose d'une plage horizontale sur laquelle les équipes sont réparties uniformément.
- La hauteur dépend du niveau, les niveaux élevés étant plus hauts.
- Un anti-collision décale verticalement les équipes lorsqu'elles sont trop nombreuses sur un même niveau.

Interactions :

- Survol d'une équipe : infobulle avec nom, points, nombre de solves et rang.
- Clic sur une équipe : redirection vers la page de l'équipe.

Performance :

- Rendu SVG pur, sans recalcul inutile, avec mémoïsation et clés stables.
- Rafraîchissement périodique via la route dédiée.
- Animation native SVG pour la pulsation des points, sans boucle JavaScript.

### 14.3 Classement

- Tableau paginé avec rang, équipe (logo et nom), membres, points, nombre de solves, nombre de premiers sangs, barre de progression.
- Chaque ligne mène à la page de l'équipe.
- Badge visuel pour les équipes ayant réalisé au moins un premier sang.

### 14.4 Carte détaillée d'une équipe

- Carte affichant rang, points et liste des solves triés par date.

Icônes associées : trophée, médaille, barre de progression, étoile, goutte pour le premier sang.

---

## 15. Pages administration

### 15.1 Tableau de bord

- Cartes d'indicateurs clés : utilisateurs, équipes, challenges, soumissions, demandes en attente.
- Statut des conteneurs : en cours d'exécution, arrêtés.
- Alertes de sécurité sur les dernières vingt-quatre heures.
- Top cinq des équipes.
- Graphique léger d'activité.

Icônes associées : tableau de bord, personnes, équipes, cible, drapeau, conteneur, bouclier, trophée.

### 15.2 Paramètres globaux

- Formulaire complet : état du CTF, gel du scoreboard, nombre maximum de membres par équipe, limite de débit, approbation requise pour les équipes, ouverture des inscriptions, dates de début et de fin, délai de gel avant la fin.
- Actions rapides : passage en maintenance, recalcul du scoreboard.

### 15.3 Gestion des challenges

- Tableau avec recherche et filtre par statut.
- Colonnes : titre, catégorie, points, niveau, statut, solves, indices, ordre.
- Actions en ligne : publier, dépublier, dupliquer, supprimer, réordonner par glisser-déposer.
- Bouton de création d'un nouveau challenge.

### 15.4 Éditeur de challenge

Éditeur complet organisé en onglets :

- Général : titre, catégorie, points, ordre, statut.
- Contenu : contexte, instructions sous forme de liste éditable.
- Cible : activation, domaine, IP, port.
- Contraintes d'équipe : obligation d'équipe, minimum et maximum de joueurs, autorisation d'adhésion tardive, verrouillage à la première soumission.
- Indices : liste éditable avec texte, gratuit ou payant, coût.
- Fichiers : téléversement de pièces jointes.
- Configuration du flag : type statique ou dynamique, valeur ou générateur, template, secret, régénération, validité.
- Prérequis : type ET ou OU, liste des challenges prérequis.
- Aperçu : prévisualisation HTML de la cible.

### 15.5 Gestion des utilisateurs

- Tableau paginé avec recherche.
- Colonnes : nom d'utilisateur, nom complet, email, rôle, équipe, date de création, dernière connexion, statut banni.
- Actions : bannir avec raison, débannir, réinitialiser le mot de passe avec changement forcé, déconnecter de force.

### 15.6 Gestion des équipes

- Tableau paginé.
- Colonnes : nom, capitaine, nombre de membres, maximum, date de dissolution, date de création.
- Actions : dissoudre, forcer l'ajout d'un membre.

### 15.7 Gestion des sites fictifs

- Liste des sites avec nom, mode (config ou upload), template, point d'entrée, déploiements par réseau.
- Actions : créer, modifier, supprimer, déployer, undéployer, prévisualiser.

### 15.8 Éditeur de site fictif

Deux modes :

- Mode config : formulaire avec titre, description, variables du template, robots.txt, JSON supplémentaire, README.
- Mode upload : dépôt d'une archive ZIP avec décompression, liste des fichiers, détection du point d'entrée, upload de fichiers individuels, suppression de fichiers.

### 15.9 Gestion des templates de sites

- Liste des templates avec nom, description, catégorie, statut système.
- Actions : créer, modifier, supprimer.
- Les templates système ne sont ni modifiables ni supprimables.
- Éditeur avec champs HTML, CSS, JavaScript et schéma de variables.

### 15.10 Gestion des flags dynamiques

Cette section est détaillée en section 16, car elle est étroitement liée au modèle des sites fictifs.

### 15.11 Carte réseau

- Tableau des machines avec IP, MAC, équipe, utilisateur, nom d'hôte, statut, dernière activité.
- Liste des MAC bannies avec raison, date et auteur.
- Actions : bannir une MAC avec raison, débannir.

### 15.12 Sécurité

- Liste des journaux de sécurité avec horodatage, type, sévérité, équipe, IP, MAC, message, statut résolu.
- Action : marquer comme résolu.

### 15.13 Audit

- Liste des entrées d'audit avec horodatage, acteur, action, type de cible, identifiant de cible, IP, détails.
- Filtres par acteur, action, période.

### 15.14 Conteneurs

- Tableau des conteneurs avec équipe, nom, statut, ports, CPU, mémoire.
- Action : réinitialiser le terminal d'une équipe.

### 15.15 Messages système

- Liste des messages avec titre, contenu, sévérité, type d'affichage, audience cible, date.
- Actions : créer, supprimer.
- Audience cible : tous, une équipe spécifique, un utilisateur spécifique.

Icônes associées dans toute la section administration : engrenage, bouclier, cible, personnes, équipes, conteneur, réseau, fichier, dossier, code, œil, corbeille, crayon, plus, moins, coche, croix, triangle d'avertissement, horloge, calendrier, téléchargement, téléversement.

---

## 16. Modèle des sites fictifs et des flags dynamiques

Cette section est le cœur de la v3.1 de l'API. Elle clarifie un point essentiel : les sites fictifs sont organisés **par réseau**, pas globalement pour tout le challenge. Cette section détaille ce modèle et les conséquences directes sur l'interface d'administration.

### 16.1 Principe fondamental : le site est un objet, le déploiement est l'action

Dans l'API, il faut distinguer deux concepts :

- Le **site fictif** est un objet persistant, identifié par un identifiant unique, qui contient le contenu (template ou fichiers uploadés), les variables, le point d'entrée et les métadonnées.
- Le **déploiement** est l'action qui consiste à rendre ce site accessible sur un ou plusieurs réseaux, avec un domaine et éventuellement une association à un challenge.

Autrement dit, un site n'est pas intrinsèquement lié à un réseau ni à un challenge. C'est le déploiement qui porte ces associations.

### 16.2 Structure d'un site

Un site est décrit par les informations suivantes :

- Son identifiant unique.
- Son nom.
- Son mode : soit `config`, soit `upload`.
- Le nom du template utilisé si le mode est `config`.
- Le point d'entrée, généralement `index.html`.
- La date de création.
- Une liste de déploiements.

Chaque déploiement contient :

- L'identifiant du réseau sur lequel le site est déployé.
- Le domaine utilisé sur ce réseau.
- Un booléen indiquant si le déploiement est actif.

Un même site peut donc apparaître sur plusieurs réseaux simultanément, chacun avec son propre domaine. L'exemple de la documentation montre un site `Portail RH` déployé sur `net-binome-01` et `net-binome-02`, tous deux avec le domaine `rh.lab`.

### 16.3 Les deux modes de création d'un site

Mode `config` :

- Le site est basé sur un template existant, choisi parmi les templates système ou personnalisés.
- Le contenu est généré dynamiquement à partir du template et des variables fournies.
- L'admin peut surcharger les variables du template : titre, action du formulaire, texte du bouton, etc.
- Il peut aussi fournir un `robots.txt`, un JSON supplémentaire et un README.
- Ce mode est léger et rapide à mettre en place.

Mode `upload` :

- Le site est fourni sous forme d'archive ZIP, qui est décompressée côté serveur.
- L'archive doit contenir un point d'entrée, généralement `index.html`.
- Des fichiers individuels peuvent ensuite être ajoutés, modifiés ou supprimés.
- Ce mode est adapté aux sites complexes, aux challenges web réalistes, aux applications multi-pages.
- La limite est de cinquante mégaoctets par archive, dix mégaoctets par fichier individuel, cent fichiers par site.

### 16.4 Le déploiement sur les réseaux

Le déploiement est une action explicite, déclenchée par l'admin. Elle prend en entrée :

- Une liste de réseaux cibles. La valeur `["all"]` cible tous les réseaux, une liste explicite cible des réseaux précis.
- Un domaine à utiliser sur ces réseaux.
- Une configuration optionnelle, dont un identifiant de challenge.
- Un mode d'application : soit `live_update` pour appliquer sans notifier, soit `restart_challenge` pour notifier les équipes concernées.

Le retrait se fait de la même manière, via une action d'undéploiement qui cible un ou plusieurs réseaux.

La limite de vingt sites par réseau est une contrainte d'organisation : un réseau ne peut pas héberger plus de vingt sites simultanément.

### 16.5 Association entre un site, un réseau et un challenge

L'association au challenge n'est pas portée par le site lui-même, mais par le déploiement, via le `configOverride`. Cela signifie que :

- Le même site peut être déployé sur plusieurs réseaux, chacun associé à un challenge différent.
- Le même site peut être déployé sur plusieurs réseaux, tous associés au même challenge.
- Le même site peut être déployé sans association à un challenge, par exemple pour une page informative.

Cette souplesse est essentielle dans un contexte de CTF où l'on peut vouloir réutiliser un même site pour plusieurs épreuves, ou au contraire le spécialiser par réseau.

### 16.6 Les flags dynamiques

Les flags dynamiques sont un mécanisme indépendant des sites, mais qui interagit avec eux. Un flag dynamique est généré par le backend selon des règles définies au niveau du challenge.

Types de flags :

- `static` : valeur fixe en base de données.
- `dynamic` : généré selon des règles.

Générateurs disponibles pour les flags dynamiques :

- `per_team` : un flag unique par équipe.
- `global` : le même flag pour toutes les équipes.
- `time_rotating` : un flag qui change à intervalles réguliers.

Variables de template disponibles :

- `%TEAM_SHORT%` : numéro court de l'équipe, par exemple `01`.
- `%LEVEL%` : niveau du challenge.
- `%HASH8%` : huit premiers caractères d'un hash SHA256.
- `%GEN%` : numéro de génération après régénération.
- `%PERIOD%` : période temporelle pour les flags rotatifs.

### 16.7 Accès d'une équipe à son flag

Une équipe accède à son flag via la route `GET /challenges/:id/flag`, en fournissant un jeton d'accès dans l'en-tête `X-CTF-Token`.

Ce jeton est injecté automatiquement dans le HTML du site fictif, par le biais d'une balise meta `ctf-token`. C'est le site fictif, déployé sur le réseau de l'équipe, qui expose ce jeton à l'équipe.

Cela signifie concrètement que :

- Le flag est bien lié au challenge et à l'équipe.
- Le site fictif est le véhicule qui permet à l'équipe de récupérer ce flag.
- Un même challenge peut avoir plusieurs sites fictifs associés, déployés sur différents réseaux, chacun exposant le flag de la bonne manière pour les équipes de ce réseau.

### 16.8 Régénération d'un flag

L'admin peut régénérer un flag dynamique via `POST /admin/challenges/:id/regenerate-flag`. Trois modes de ciblage sont possibles :

- `all` : toutes les équipes.
- `selected` : une sélection d'équipes.
- `single` : une seule équipe.

Deux modes d'application :

- `live_update` : le flag est régénéré sans notifier les équipes.
- `restart_challenge` : les équipes concernées sont notifiées.

L'admin peut aussi consulter la liste des flags générés pour un challenge via `GET /admin/challenges/:id/flags`, qui retourne pour chaque équipe son flag, sa génération, sa date de génération, sa date d'expiration et son statut.

### 16.9 Conséquences pour l'interface d'administration

L'interface d'administration doit refléter fidèlement ce modèle. Cela implique plusieurs écrans dédiés.

#### 16.9.1 Page de liste des sites

Cette page affiche la liste des sites avec, pour chaque site :

- Son nom.
- Son mode.
- Son template.
- Son point d'entrée.
- Ses déploiements, sous forme de liste compacte indiquant pour chaque réseau le domaine et le statut.

Chaque ligne est cliquable pour ouvrir la page d'édition du site.

#### 16.9.2 Page d'édition d'un site

Cette page propose plusieurs onglets :

- Onglet général : nom, mode, template, point d'entrée.
- Onglet contenu : selon le mode, formulaire de variables ou gestion des fichiers uploadés.
- Onglet déploiements : liste des déploiements actuels, avec possibilité d'ajouter un déploiement, de le modifier ou de le retirer.
- Onglet aperçu : rendu HTML du site, avec sélection du réseau de contexte pour tenir compte du `configOverride`.

La section déploiements est cruciale : elle doit permettre de choisir un ou plusieurs réseaux, de saisir le domaine, d'associer éventuellement un challenge, et de choisir le mode d'application.

#### 16.9.3 Page de gestion des templates

Cette page liste les templates avec leur nom, leur description, leur catégorie et leur statut système. Elle permet de créer, modifier ou supprimer des templates personnalisés. Les templates système sont en lecture seule.

#### 16.9.4 Page de gestion des flags dynamiques

Cette page, accessible depuis l'édition d'un challenge, liste les flags générés pour ce challenge. Elle affiche pour chaque équipe le flag, sa génération, sa date de génération, sa date d'expiration et son statut. Elle permet de régénérer un flag pour une équipe, une sélection d'équipes ou toutes les équipes.

#### 16.9.5 Page de carte réseau

Cette page affiche la liste des machines avec leur IP, MAC, équipe, utilisateur, nom d'hôte, statut et dernière activité. Elle affiche aussi la liste des MAC bannies. Elle permet de bannir ou débannir une MAC.

Une vue complémentaire peut afficher, pour chaque réseau, la liste des sites déployés et des conteneurs actifs. Cette vue est particulièrement utile pour diagnostiquer rapidement un problème de déploiement.

### 16.10 Résumé du modèle

- Un site fictif est un objet persistant avec un contenu et des métadonnées.
- Un déploiement associe un site à un ou plusieurs réseaux, avec un domaine et éventuellement une configuration spécifique.
- L'association à un challenge se fait au niveau du déploiement, via le `configOverride`.
- Un même site peut être déployé sur plusieurs réseaux, chacun avec sa propre configuration.
- Le flag dynamique est généré par le challenge et par équipe, mais exposé par le site fictif déployé sur le réseau de l'équipe.
- La limite de vingt sites par réseau confirme que le réseau est l'unité d'organisation des sites.

---

## 17. Notifications & messages système

### 17.1 Notifications personnelles

Les notifications personnelles sont listées sur une page dédiée et accessibles via la cloche de la navbar. Elles couvrent tous les types prévus par l'API : demande d'adhésion reçue, approuvée ou rejetée, invitation reçue, acceptée ou rejetée, challenge déverrouillé, indice déverrouillé, message système, équipe dissoute, membre exclu, transfert de capitaine, ajout forcé par admin, réinitialisation de challenge.

Chaque type dispose d'une icône dédiée issue de `react-icons` et d'une couleur cohérente avec sa sévérité.

### 17.2 Messages système

Les messages système sont affichés selon leur audience cible :

- Tous : visibles par l'ensemble des utilisateurs.
- Équipe spécifique : visibles uniquement par les membres de cette équipe.
- Utilisateur spécifique : visibles uniquement par cet utilisateur.

Trois modes d'affichage :

- Toast : apparition temporaire en bas ou en haut de l'écran.
- Bandeau : affichage fixe en haut de page, éventuellement non dismissible.
- Modale : affichage bloquant pour les erreurs critiques.

---

## 18. Responsive & accessibilité

### 18.1 Points de rupture

Le projet suit les points de rupture Bootstrap par défaut : mobile, tablette, desktop, grand écran. Les adaptations principales concernent la navbar, la sidebar, la vue Montagne, le timer et les tableaux.

### 18.2 Adaptations mobiles

- La navbar se replie en panneau latéral.
- La sidebar devient un tiroir.
- Les tableaux passent en cartes empilées.
- Le timer réduit sa taille mais reste lisible.
- La vue Montagne occupe toute la largeur.
- Le terminal adapte sa barre d'outils.
- L'éditeur de sites fictifs adapte ses onglets en accordéon.

### 18.3 Accessibilité

- Contraste élevé entre texte et fond.
- Focus visible sur tous les éléments interactifs.
- Navigation clavier complète.
- Attributs ARIA sur les composants complexes : modales, onglets, accordéons, menus.
- Respect de la préférence système de réduction des animations.
- Textes alternatifs sur toutes les images non décoratives.
- Libellés explicites sur tous les champs de formulaire.

---

## 19. Performance & bonnes pratiques

- Chargement différé des pages d'administration, du terminal et de l'éditeur de sites, qui ne sont pas nécessaires au premier rendu.
- Mémoïsation des composants lourds, notamment la vue Montagne et les tableaux.
- Utilisation de clés stables dans les listes.
- Polling raisonné, avec intervalles adaptés et arrêt lorsque l'onglet n'est pas visible.
- Compression des images et des logos.
- Utilisation de formats modernes pour les images.
- Éviter les re-rendus inutiles en isolant les contextes.
- Aucun accès réseau direct depuis les composants : tout passe par les modules du dossier `api`.
- Gestion centralisée des erreurs via un intercepteur HTTP.
- Rafraîchissement silencieux du jeton d'accès avant expiration.
- Nettoyage du HTML des aperçus de sites via DOMPurify avant affichage.
- Ne jamais afficher de secret, de clé ou de jeton dans l'interface, sauf dans les champs explicitement prévus à cet effet.

---

## 20. Checklist de développement

Avant de considérer une page comme terminée :

- La page est déclarée uniquement dans `App.jsx`.
- La page est protégée par la garde appropriée si nécessaire.
- Toutes les couleurs et espacements proviennent des variables CSS globales.
- Toutes les icônes proviennent de `react-icons`.
- Aucun emoji, aucun caractère Unicode décoratif.
- Le rendu est testé sur mobile, tablette et desktop.
- Les états de chargement, d'erreur et de vide sont gérés.
- Les actions sensibles passent par le composant de confirmation.
- Les erreurs API sont traduites via la table de correspondance.
- Les animations respectent la préférence système de réduction.
- Le composant est mémoïsé si son rendu est coûteux.
- Les aperçus HTML sont assainis via DOMPurify.
- Les données sensibles ne sont jamais affichées sans contrôle d'accès.

---

## 21. Changelog

Version 1.0 : version initiale du cahier de vue frontend, couvrant l'ensemble des pages publiques, utilisateur, équipe, challenges, terminal, scoreboard et administration, avec définition du design system, de l'arborescence, du système de routage, du système de thème, de l'animation d'arrière-plan, des dépendances, et des règles de performance et d'accessibilité.

Version 1.1 : ajout d'une section complète sur le modèle des sites fictifs et des flags dynamiques. Clarification du fait que les sites fictifs sont organisés par réseau, et non globalement pour tout le challenge. Détail des deux modes de création d'un site, du mécanisme de déploiement multi-réseaux, de l'association au challenge via le `configOverride`, du fonctionnement des flags dynamiques, et des conséquences directes sur les pages d'administration. Ajout des routes et des composants associés dans l'arborescence et dans la liste des routes. Renforcement des règles de sécurité concernant l'affichage des secrets et l'assainissement du HTML.

---

Fin du document.