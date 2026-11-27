# Inventaire fonctionnel — Jema V1

## Objectif

Jema est une plateforme de commerce en ligne pour la RDC. Elle réunit une marketplace ouverte, une boutique e-commerce Jema, des ventes confiées à Jema et la recherche de produits à la demande. Le schéma V1 doit permettre de lancer ces parcours sans figer les décisions commerciales encore en discussion.

## État d’implémentation

- **Comptes et accès :** première version de l’API en place — inscription, vérification, connexion, sessions, déconnexion, récupération du mot de passe, profil courant et carnet d’adresses privé avec adresse par défaut.
- **Catalogue et espace vendeur :** consultation publique avec pages de détail, catégories initiales, création/correction d’espace vendeur, annonces, photos, variantes, stock manuel et file de révision réservée aux modérateurs/administrateurs. Le dépôt de justificatifs reste à implémenter.
- **Livraison SMS/e-mail :** pas encore connectée. Les codes sont retournés uniquement en développement local; un adaptateur fournisseur est requis avant la mise en production.
- **Autres modules métier :** panier, messagerie directe, révision des vendeurs/annonces et notifications dans l’application (nouveaux messages, décisions de révision, lecture/non-lu) sont amorcés ou disponibles; commandes et services de paiement restent à construire.

## Modules fonctionnels

1. **Comptes et accès** — inscription, connexion, récupération du mot de passe, vérification du téléphone ou de l’adresse e-mail, sessions, rôles et permissions; carnet d’adresses de livraison privé avec choix d’une adresse par défaut.
2. **Profils vendeurs** — création de la boutique, demande de vérification et examen manuel par l’équipe en place; coordonnées détaillées, justificatifs et destinations Mobile Money vérifiées à construire.
3. **Catalogue et annonces** — catégories initiales, consultation publique, détail et boutique vendeur, création/édition, révision avec publication contrôlée, photos et variantes en place.
4. **Recherche** — recherche textuelle, filtres par catégorie, vendeur, disponibilité en stock, type, zone, devise et prix, tri et pagination en place.
5. **Stock** — quantités globales ou par variante et journal des ajustements manuels en place; réservations temporaires au checkout, mouvements automatiques de commande et expiration des réservations restent à construire.
6. **Modèles de vente** — annonce libre par un vendeur, vente confiée à Jema, produit appartenant à Jema, recherche de produits pour un client.
7. **Mandats de vente confiée** — vendeur mandant, produits confiés, quantités, prix plancher, conditions et commissions convenues.
8. **Panier et e-commerce** — panier multi-vendeur à devise unique, sélection de variantes, quantités et sous-total courant en place; recalcul final, checkout, commande client et sous-commandes restent à construire.
9. **Commandes et exécution** — instantané des prix et conditions acceptés, états d’avancement, livraison par sous-commande, suivi et créneaux de services.
10. **Marchandage** — offres structurées liées à une annonce ou une demande, contre-offres, acceptation, refus, expiration et historique.
11. **Recherche à la demande** — demandes multi-produits, caractéristiques, budget, zone et délai ; devis détaillés de Jema, négociation et conversion en commande.
12. **Mobile Money** — tentatives de paiement M-Pesa, Airtel Money et Orange Money, événements opérateur dédupliqués, rapprochement et historique.
13. **Commissions et reversements** — règles configurables par modèle/catégorie, calcul figé par commande, suivi des sommes dues, paiements vendeurs, échecs et rapprochement.
14. **Remboursements et retours** — demandes de retour, remboursements partiels ou complets, décision, motif, statut et référence opérateur.
15. **Monnaies et taux** — USD et CDF, historique des taux, règle commerciale initiale de Jema de 1 USD = 2 300 CDF et taux figé dans chaque devis/commande.
16. **Messagerie** — conversations directes acheteur-vendeur avec messages texte depuis les annonces publiées et notifications de nouveaux messages en place; conversations liées à une commande ou demande, support, pièces jointes privées et signalements de messages restent à construire.
17. **Groupes d’échange** — groupes publics ou privés, adhésions, rôles de modération, règles, signalements, blocage et départ.
18. **Notifications** — notifications dans l’application pour les nouveaux messages et les décisions de révision vendeur/annonce, cloche avec compteur, centre de notifications, marquage comme lu et préférences par type en place. Le paramétrage des autres canaux et l’envoi SMS, e-mail ou push restent à construire.
19. **Avis et confiance** — signalement des annonces, suivi par l’utilisateur, prise en charge par un modérateur, classement sans suite ou mise en pause de l’annonce en place; avis après commande terminée et signalements d’utilisateurs, messages ou groupes restent à construire.
20. **Support et litiges** — dossiers reliés à un compte, une commande ou une recherche ; assignation à un agent, preuves et suivi de résolution.
21. **Administration** — gestion des rôles, catégories, annonces, zones, règles de commission, taux de change, mandats, paiements, reversements et politiques.
22. **Journalisation financière et audit** — événements de paiement, traces d’approbation, grand livre à débits/crédits équilibrés et journal des actions d’administration.

## Règles métier traduites dans le modèle

- Les annonces des vendeurs sont gratuites ; la publication ne stocke aucun frais d’annonce.
- Le panier peut contenir plusieurs vendeurs. Le checkout crée une commande parent et des sous-commandes financières/logistiques distinctes.
- Le prix, la devise, le taux de change, les frais et l’offre acceptée sont enregistrés comme instantanés ; un changement ultérieur ne réécrit pas une ancienne commande.
- Pour une vente confiée, Jema agit comme vendeur visible et le propriétaire du stock reste identifié séparément. Le prix plancher et le mandat sont conservés.
- Les produits propres de Jema ne génèrent pas de commission vendeur. Les commissions applicables sont calculées par règle configurable ; aucun pourcentage n’est inventé ni activé par défaut.
- Un statut « payé » ne sera posé qu’après confirmation vérifiée de l’opérateur ou rapprochement serveur.
- Les paiements et reversements sont des transactions distinctes. Le modèle de données ne crée pas de portefeuille client retirable.
- Les messages de chat ne changent pas le prix. Seule une offre structurée acceptée peut être reprise dans une commande.
- Les informations sensibles des opérateurs ne sont pas conservées en clair. Les secrets d’API restent côté serveur ; les destinations de paiement doivent être chiffrées par l’application.
- Les contenus privés (documents de vérification, pièces de litige et messages) sont stockés comme fichiers privés avec des métadonnées et des droits d’accès.

## Décisions commerciales à compléter

Les taux de commission, les éventuels frais acheteur, l’arrondi CDF, les frais des opérateurs, le mode de reversement, son déclencheur, les règles d’annulation/retour et la politique de modération des groupes restent configurables ou à trancher avant la mise en production.
