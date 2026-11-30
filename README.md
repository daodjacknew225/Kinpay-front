# KinPay — front (site public et console d'administration)

Application Angular 21 (composants standalone, signals, `@if` / `@for`, SCSS, lazy loading), sans rendu serveur.
L'API est dans un dépôt séparé : [Kinpay-api](https://github.com/daodjacknew225/Kinpay-api)
(cahier des charges, décisions, contrat OpenAPI et guide de déploiement dans son dossier `docs/`).

- Maquettes validées et correspondance écrans → routes : [design/DESIGN.md](design/DESIGN.md)

## Démarrer en local

Prérequis : Node.js ≥ 20.19 et l'API lancée sur http://localhost:3000 (voir le README de Kinpay-api).

```bash
npm install
npm start          # http://localhost:4200 — /api est relayé vers http://localhost:3000
```

Console : http://localhost:4200/admin/connexion.

## Commandes

| Commande            | Rôle                                                                               |
| ------------------- | ---------------------------------------------------------------------------------- |
| `npm start`         | Serveur de développement (proxy `/api` → API locale)                               |
| `npm run lint`      | ESLint (TypeScript + templates, règles d'accessibilité) et Prettier                |
| `npm test`          | Tests de composants (Vitest)                                                       |
| `npm run build`     | Build de production dans `dist/web/browser`                                        |
| `npm run api:types` | Régénère `src/app/core/api/api-schema.ts` depuis `../Kinpay-api/docs/openapi.yaml` |

Après toute évolution du contrat d'API, lancez `npm run api:types` et committez le fichier généré.

## Structure

```
design/            maquettes validées (*.dc.html) et DESIGN.md
src/styles/        jetons de design (_tokens.scss) et styles communs (boutons, champs, tableaux, cartes)
src/app/
  domain/          libellés français, permissions, formatage (heure de Kinshasa, montants fr-CD), types d'API
  core/            AuthStore (signals), intercepteur HTTP, guards, appels API, types générés
  shared/ui/       BadgeComponent, PageHeaderComponent
  admin/           gabarit (menu latéral), écrans d'accès, rôles, journal d'audit…
  public/          pages publiques
```

## Déploiement

| Branche   | Environnement                                            |
| --------- | -------------------------------------------------------- |
| `develop` | Recette — https://recette.kinpay.cd (automatique)        |
| `main`    | Production — https://admin.kinpay.cd (après approbation) |

GitHub Actions construit l'application puis publie `dist/web/browser` dans le dossier `web/` du site ISPConfig ; Apache le sert et relaie `/api` vers l'API.
Le guide complet est dans le dépôt API : `docs/DEPLOIEMENT.md`.
