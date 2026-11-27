# API Jema

API REST modulaire en TypeScript avec NestJS 12, Node.js et PostgreSQL. L’accès aux données utilise le pilote `pg` et des requêtes SQL paramétrées.

## Démarrage local

1. Depuis la racine `C:\Pro_Jema`, copiez `backend/.env.example` vers `backend/.env`.
2. Dans `backend/.env`, remplacez `DATABASE_PASSWORD` par le mot de passe PostgreSQL local.
3. Générez un secret pour les jetons à usage unique et collez-le dans `AUTH_TOKEN_PEPPER` :

   ```powershell
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

4. Dans pgAdmin, vérifiez que PostgreSQL 18 et la base `jema_dev` sont accessibles.
5. Depuis la racine du projet, lancez `npm install`, puis `npm run dev:api`.
6. Consultez `http://127.0.0.1:3001/api/v1/health/live` et `http://127.0.0.1:3001/api/v1/health/ready`.

Le fichier `.env` est ignoré par Git. Utilisez `127.0.0.1` comme hôte pour le front-end et l’API en développement afin que les cookies de session restent sur le même site.

## Authentification et comptes

Les comptes commencent en état `pending`. L’inscription demande un e-mail ou un numéro au format E.164, un prénom, un mot de passe d’au moins 12 caractères et, facultativement, la langue `fr` ou `en`. Le compte est activé après vérification du code à usage unique; le rôle initial est `buyer`.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/auth/csrf` | Crée le cookie CSRF et retourne son jeton à envoyer dans `X-CSRF-Token`. |
| `POST` | `/api/v1/auth/register` | Crée un compte en attente et prépare la vérification. |
| `POST` | `/api/v1/auth/verify` | Vérifie le code et ouvre une session. |
| `POST` | `/api/v1/auth/verification/resend` | Prépare un nouveau code de vérification. |
| `POST` | `/api/v1/auth/login` | Ouvre une session pour un compte vérifié. |
| `POST` | `/api/v1/auth/logout` | Révoque la session courante. |
| `POST` | `/api/v1/auth/password/forgot` | Prépare la récupération sans confirmer si le compte existe. |
| `POST` | `/api/v1/auth/password/reset` | Remplace le mot de passe et révoque toutes les sessions. |
| `GET` | `/api/v1/users/me` | Retourne le profil de la session authentifiée. |
| `PATCH` | `/api/v1/users/me` | Modifie le prénom, le nom ou la langue préférée. |

Les requêtes du navigateur doivent utiliser `credentials: 'include'`. Chaque requête qui modifie des données doit inclure le jeton retourné par `/auth/csrf` dans l’en-tête `X-CSRF-Token`. En production, servir le front-end et l’API sur le même site (par exemple deux sous-domaines de Jema) pour que les cookies `SameSite=Strict` fonctionnent.

Corps des principales requêtes :

```json
POST /api/v1/auth/register
{
  "firstName": "Amina",
  "email": "amina@example.cd",
  "password": "une phrase secrète longue",
  "preferredLanguageCode": "fr"
}
```

Un compte peut aussi utiliser `phoneE164: "+243…"` à la place de l’e-mail. Le code est vérifié avec `POST /api/v1/auth/verify` et `{ "identifier": "amina@example.cd", "code": "123456" }`. La connexion utilise `POST /api/v1/auth/login` avec `{ "identifier": "…", "password": "…" }`.

Les mots de passe sont hachés avec Argon2id. Le navigateur reçoit une session opaque dans un cookie `HttpOnly`, `SameSite=Strict`; seul le hash du jeton de session est stocké en base. Les cookies sont `Secure` et préfixés `__Host-` en production. Les codes et jetons de vérification sont stockés sous forme de HMAC avec `AUTH_TOKEN_PEPPER`, limités dans le temps et à cinq essais pour une vérification de compte.

### Livraison des codes

Les fournisseurs SMS et e-mail ne sont pas encore intégrés. En local, `AUTH_EXPOSE_DEV_CODES=true` retourne le code de vérification ou de récupération dans la réponse API pour permettre le développement; cette option est acceptée uniquement avec `NODE_ENV=development` et un hôte loopback. En production, l’API refuse les parcours qui nécessitent l’envoi d’un code tant qu’un adaptateur de livraison n’est pas configuré. Ne pas activer l’exposition des codes sur un serveur accessible au public.

Les routes `/api/v1/auth/*` sont limitées à 20 requêtes par adresse IP sur 15 minutes, en plus de la limite générale de l’API.

## Catalogue public

Le catalogue est accessible sans compte :

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/catalog/categories?language=fr&type=product` | Liste les catégories actives, avec traduction française ou anglaise. Le filtre `type` accepte `product` ou `service`. |
| `GET` | `/api/v1/catalog/sellers` | Liste les vendeurs actifs et vérifiés qui ont au moins une annonce publique. |
| `GET` | `/api/v1/catalog/sellers/:slug` | Présente une boutique publique et ses annonces, avec pagination. |
| `GET` | `/api/v1/catalog/listings` | Liste les annonces publiées par des vendeurs actifs et vérifiés, avec filtres et pagination. |
| `GET` | `/api/v1/catalog/listings/:slug` | Retourne le détail d’une annonce publiée par un vendeur actif et vérifié. |
| `GET` | `/api/v1/media/:assetId` | Sert une photo uniquement si elle appartient à une annonce publiée d’un vendeur actif et vérifié. |

Paramètres des annonces : `q`, `category` (slug), `seller` (slug), `availableOnly=true` (biens ayant une quantité en stock non réservée), `type`, `location` (slug), `currency` (`CDF` ou `USD`), `minPrice`, `maxPrice`, `sort` (`recent`, `price_asc`, `price_desc`), `page`, `limit` (1 à 48) et `language` (`fr` ou `en`). Les bornes de prix exigent une devise et les montants sont retournés sous forme de chaînes décimales exactes.

Les annonces en brouillon, en attente de revue, suspendues ou rattachées à un vendeur non vérifié ne sont pas visibles dans ce parcours public.

## Panier

Le panier est réservé aux comptes connectés. Il accepte les biens publiés des parcours marketplace et Jema, avec une devise par panier. Les variantes actives sont sélectionnées avant l’ajout; les prix affichés sont relus depuis l’annonce et les stocks suivis sont contrôlés. Un panier ne réserve pas le stock. Le checkout et la création de commandes attendent la configuration des règles de commission, de livraison et de paiement.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/cart` | Retourne les articles, leur prix courant, le sous-total disponible et les quantités. |
| `POST` | `/api/v1/cart/items` | Ajoute un bien (`listingId`, `variantId` facultatif, `quantity` facultative). |
| `PATCH` | `/api/v1/cart/items/:itemId` | Modifie la quantité d’un article du panier. |
| `DELETE` | `/api/v1/cart/items/:itemId` | Retire un article du panier. |

## Carnet d’adresses

Chaque compte peut enregistrer jusqu’à 20 adresses privées, désigner une adresse par défaut, modifier ou supprimer ses coordonnées. À la suppression de l’adresse par défaut, l’adresse restante la plus ancienne devient la nouvelle adresse par défaut. Les écritures exigent une session et la protection CSRF; une adresse ne peut être lue ou modifiée que par son propriétaire.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/users/me/addresses` | Liste les adresses du compte, avec l’adresse par défaut en premier. |
| `POST` | `/api/v1/users/me/addresses` | Ajoute une adresse avec son destinataire, son téléphone au format international et ses détails de localisation. La première adresse devient celle par défaut. |
| `PATCH` | `/api/v1/users/me/addresses/:addressId` | Modifie une adresse ou la désigne comme adresse par défaut. |
| `DELETE` | `/api/v1/users/me/addresses/:addressId` | Supprime une adresse appartenant au compte courant. |

## Messagerie directe

La messagerie exige une session et la protection CSRF pour ses écritures. Un acheteur peut initier un échange depuis une annonce publiée; les participants peuvent ensuite consulter l’historique et envoyer du texte. Les conversations directes sont limitées aux deux utilisateurs concernés, et les comptes qui se sont bloqués mutuellement ne peuvent pas échanger. Une limite de 20 messages par minute et par expéditeur est appliquée. Chaque nouveau message crée une notification dans l’application pour son destinataire, dans la même transaction. Les pièces jointes, notifications SMS/e-mail, conversations de commande et outils de signalement viendront dans des étapes ultérieures.

| Méthode | Route | Usage |
| --- | --- | --- |
| `POST` | `/api/v1/messaging/listings/:listingId` | Ouvre ou reprend la conversation avec le vendeur et envoie le premier message (`{ "body": "…" }`). |
| `GET` | `/api/v1/messaging/conversations` | Liste les conversations directes et le nombre de messages non lus. |
| `GET` | `/api/v1/messaging/conversations/:conversationId` | Marque la conversation comme lue et retourne ses 100 derniers messages. |
| `POST` | `/api/v1/messaging/conversations/:conversationId/messages` | Envoie un message texte de 1 à 4 000 caractères. |

## Notifications dans l’application

Toutes les routes nécessitent une session active; les écritures sont protégées par CSRF. Les notifications sont créées pour les nouveaux messages et les décisions de révision d’un vendeur ou d’une annonce. Une préférence `in_app` désactivée pour un type donné empêche sa création.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/notifications` | Retourne les 100 notifications récentes et le nombre de notifications non lues. |
| `GET` | `/api/v1/notifications/preferences` | Retourne les préférences d’alertes dans l’application pour les messages, vendeurs et annonces. |
| `PATCH` | `/api/v1/notifications/preferences` | Enregistre `{ "notificationType": "new_message", "isEnabled": false }` pour un type pris en charge. |
| `PATCH` | `/api/v1/notifications/:notificationId/read` | Marque une notification appartenant à l’utilisateur comme lue. |
| `POST` | `/api/v1/notifications/read-all` | Marque comme lues les notifications non lues de l’utilisateur courant. |

L’interface vendeur affiche une cloche avec compteur et un centre de notifications. Les canaux e-mail, SMS et push restent à intégrer.

## Signalement d’annonces

Un acheteur connecté peut signaler une annonce publiée depuis sa page de détail et suivre l’état de son dossier dans son espace. Le même compte ne peut pas signaler deux fois la même annonce pendant 30 jours et est limité à cinq signalements par période de 24 heures. L’auteur d’une annonce ne peut pas la signaler.

| Méthode | Route | Usage |
| --- | --- | --- |
| `POST` | `/api/v1/reports/listings/:listingId` | Enregistre `{ "reasonCode": "misleading", "details": "…" }`. Les motifs pris en charge sont `misleading`, `prohibited_goods`, `counterfeit`, `incorrect_category`, `duplicate`, `inappropriate` et `other`. |
| `GET` | `/api/v1/reports/mine` | Retourne les 100 signalements récents du compte courant et leur état. |

Les modérateurs et administrateurs peuvent consulter la file, prendre un dossier en charge ou le libérer. Pour fermer un dossier, ils fournissent une note de décision; ils peuvent classer le signalement sans suite ou mettre l’annonce en pause. Chaque décision est inscrite dans `moderation_actions`; l’auteur du signalement et le vendeur reçoivent une notification appropriée.

## Espace vendeur

Les routes vendeur exigent une session active et la protection CSRF. Chaque opération vérifie que l’espace vendeur ou l’annonce appartient à l’utilisateur courant.

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/seller/me` | Retourne l’espace vendeur, ses annonces récentes et les compteurs d’état. |
| `PATCH` | `/api/v1/seller/listings/:listingId/stock` | Avec `{ "quantity": 12 }`, définit le stock total d’un bien sans variantes (0 à 1 000 000), bloque toute baisse sous la quantité réservée et journalise les ajustements. |
| `GET` | `/api/v1/seller/listings/:listingId/variants` | Retourne les variantes actives et retirées, leurs prix et leurs quantités suivies. |
| `POST` | `/api/v1/seller/listings/:listingId/variants` | Crée une variante avec son libellé, son stock initial et un prix facultatif. Le contenu repasse en brouillon pour révision. |
| `PATCH` | `/api/v1/seller/listings/:listingId/variants/:variantId` | Modifie le libellé ou le prix d’une variante lorsque l’annonce est en brouillon, refusée ou en pause. |
| `PATCH` | `/api/v1/seller/listings/:listingId/variants/:variantId/stock` | Définit le stock d’une variante et journalise chaque ajustement. |
| `DELETE` | `/api/v1/seller/listings/:listingId/variants/:variantId` | Retire une variante sans effacer son historique; l’annonce repasse en brouillon. |
| `POST` | `/api/v1/seller/me` | Crée un espace vendeur et soumet sa vérification à Jema. |
| `PATCH` | `/api/v1/seller/me` | Corrige un espace vendeur refusé ou expiré. |
| `POST` | `/api/v1/seller/listings` | Crée un brouillon ou soumet une annonce (`submitForReview: true`). |
| `PATCH` | `/api/v1/seller/listings/:id` | Modifie une annonce en brouillon, refusée ou en pause; l’édition la remet en brouillon. |
| `POST` | `/api/v1/seller/listings/:id/submit` | Envoie un brouillon ou une annonce refusée en révision. |
| `POST` | `/api/v1/seller/listings/:id/withdraw` | Retire une annonce de la file de révision. |
| `POST` | `/api/v1/seller/listings/:id/pause` | Met en pause une annonce publiée. |
| `POST` | `/api/v1/seller/listings/:id/resume` | Soumet une annonce en pause à une nouvelle révision. |
| `POST` | `/api/v1/seller/listings/:id/archive` | Archive une annonce appartenant au vendeur. |
| `POST` | `/api/v1/seller/me/verification` | Renvoie une demande vendeur refusée ou expirée en vérification. |
| `POST` | `/api/v1/seller/listings/:id/media` | Ajoute une image JPEG, PNG ou WebP (5 Mo maximum; cinq images par annonce). Le champ multipart s’appelle `image`. |
| `PATCH` | `/api/v1/seller/listings/:id/media/order` | Réordonne les images avec `{ "assetIds": ["…"] }`; la première est la photo principale. |
| `DELETE` | `/api/v1/seller/listings/:id/media/:assetId` | Supprime une image de l’annonce. |
| `GET` | `/api/v1/seller/listings/:id/media/:assetId` | Affiche une image au propriétaire, y compris pour un brouillon. |

Les fichiers locaux sont enregistrés dans `backend/storage/` (modifiable via `MEDIA_STORAGE_PATH`) et ignorés par Git. Les images du catalogue sont servies par `GET /api/v1/media/:assetId` uniquement si l’annonce est publiée et que le vendeur est actif et vérifié. En production, configurez un stockage objet durable avant de déployer plusieurs instances.

Les montants restent des chaînes décimales exactes : CDF sans fraction, USD avec au plus deux décimales. Les annonces ne sont publiques qu’après validation de l’annonce et activation/vérification du vendeur par Jema.

### Révision Jema

| Méthode | Route | Usage |
| --- | --- | --- |
| `GET` | `/api/v1/seller/review/queue` | Liste les espaces vendeurs et annonces à examiner. |
| `GET` | `/api/v1/seller/review/reports` | Liste les signalements d’annonces ouverts ou en cours d’examen. |
| `POST` | `/api/v1/seller/review/reports/:reportId/claim` | Prend un signalement ouvert en charge pour le modérateur courant. |
| `POST` | `/api/v1/seller/review/reports/:reportId/release` | Remet en file un signalement pris en charge par le modérateur courant. |
| `POST` | `/api/v1/seller/review/reports/:reportId/dismiss` | Classe le signalement sans suite avec une note de décision. |
| `POST` | `/api/v1/seller/review/reports/:reportId/hide-listing` | Met l’annonce publiée en pause et clôt le signalement avec une note de décision. |
| `POST` | `/api/v1/seller/review/sellers/:id/approve` | Active et vérifie l’espace vendeur; trace la décision. |
| `POST` | `/api/v1/seller/review/sellers/:id/reject` | Refuse l’espace avec un motif; le vendeur peut représenter sa demande. |
| `POST` | `/api/v1/seller/review/listings/:id/approve` | Publie l’annonce si son vendeur est vérifié et actif. |
| `POST` | `/api/v1/seller/review/listings/:id/reject` | Refuse l’annonce avec un motif. |
| `GET` | `/api/v1/seller/review/listings/:id/media/:assetId` | Permet à la modération de consulter une image d’une annonce en attente. |

Ces routes sont réservées aux rôles `moderator` et `administrator`, en plus de l’authentification et de la protection CSRF. Pour un environnement local uniquement, après avoir créé et vérifié votre compte, remplacez `VOTRE_EMAIL` puis exécutez dans pgAdmin :

```sql
INSERT INTO user_roles (user_id, role_id)
SELECT u.id, r.id FROM users u CROSS JOIN roles r
WHERE lower(u.email) = lower('VOTRE_EMAIL') AND r.code = 'administrator'
ON CONFLICT (user_id, role_id) DO NOTHING;
```

La vérification actuelle repose sur les coordonnées déjà vérifiées du compte et les informations de la boutique. Le dépôt de justificatifs et le processus de vérification documentaire restent à construire.

## Structure

- `src/config` : validation des variables d’environnement.
- `src/database` : pool PostgreSQL, accès SQL paramétré et transactions.
- `src/auth` : inscription, vérification, sessions, connexion et récupération.
- `src/users` : lecture et modification du profil courant.
- `src/catalog` : catégories et consultation publique des annonces.
- `src/cart` : panier acheteur, quantités et contrôles de devise et de stock.
- `src/media` : stockage local, gestion des photos d’annonce et diffusion des images publiées.
- `src/messaging` : conversations directes entre acheteurs et vendeurs.
- `src/notifications` : notifications dans l’application et état de lecture.
- `src/seller` : espace vendeur, gestion des annonces et file de révision protégée.
- `src/common/security` : cookies, contrôle CSRF et garde de session.
- `src/health` : disponibilité HTTP et base de données.

Les intégrations SMS/e-mail sont requises avant l’ouverture des inscriptions en production. Les commandes, commissions, échanges et paiements viendront dans les prochains modules.
