# Maquettes KinPay — mode d'emploi pour l'agent de code

Ce dossier contient les maquettes validées de KinPay (site public + console d'administration phase 1).
Chaque fichier `.dc.html` est **la référence visuelle exacte** d'un écran : structure, textes, couleurs, espacements, tailles de police et rayons sont dans les attributs `style="…"`.

## Comment lire un fichier `.dc.html`

- Le contenu visible est entre `<x-dc>` et `</x-dc>`. Ignore `<script src="./support.js">` (moteur de la maquette, à ne pas reprendre).
- `<helmet>` contient la police (Inter via Google Fonts) et les styles de base.
- `<sc-for list="{{ items }}" as="x">…</sc-for>` = une boucle Angular `@for (x of items)`. Les données d'exemple sont dans le `<script type="text/x-dc">` en bas du fichier (`renderVals()`).
- `<sc-if value="{{ open }}">…</sc-if>` = un `@if (open)`.
- `{{ x.name }}` = une interpolation Angular.
- `onClick="{{ toggle }}"` = `(click)="toggle()"`.
- `href="Main.dc.html"` = un lien vers un autre écran : utilise la route Angular correspondante (tableau ci-dessous).
- Les données affichées (noms, chiffres, dates) sont **fictives** : elles doivent venir de l'API.
- Les blocs en **bordure pointillée** (« branché sur le grand livre en phase 2 ») sont des emplacements réservés : garde-les tels quels.

## Correspondance écrans → routes

| Fichier | Écran | Route Angular |
| --- | --- | --- |
| `Site.dc.html` | Site web public (menu « Connexion » : Admin, Agent, Client) | `/` |
| `Login.dc.html` | Connexion admin (sans double authentification) | `/admin/connexion` |
| `Main.dc.html` | Tableau de bord | `/admin` |
| `Comptes.dc.html` | Liste des comptes | `/admin/comptes` |
| `FicheCompte.dc.html` | Fiche d'un compte | `/admin/comptes/:id` |
| `KYC.dc.html` | Validation KYC | `/admin/kyc` |
| `Roles.dc.html` | Rôles et permissions | `/admin/roles` |
| `Frais.dc.html` | Devises, taux, frais et modules | `/admin/parametres` |
| `Audit.dc.html` | Journal d'audit | `/admin/audit` |

## Éléments communs à extraire en composants

- **Menu latéral admin** (identique sur les 7 écrans admin, seul l'élément actif change) → `AdminSidebarComponent`, avec en bas le bloc utilisateur connecté (initiales, nom complet, rôle, « Se déconnecter ») alimenté par `GET /api/admin/me`.
- **En-tête de page** (titre, sous-titre, actions) → `PageHeaderComponent`.
- **Badges** de statut (vert, orange, rouge, gris, bleu) → `BadgeComponent` avec une entrée `variant`.
- **Cartes**, **boutons** (principal bleu, secondaire bordé, danger bordé rouge, succès vert), **champs** avec `<label>`, **tableaux** dans un cadre qui défile horizontalement.

## Jetons de design (à mettre dans `styles/_tokens.scss` en variables CSS)

| Jeton | Valeur |
| --- | --- |
| `--font` | Inter, system-ui, sans-serif |
| `--primary` / `--primary-hover` | `#1D5BD6` / `#1747A8` |
| `--primary-soft` | `#E8EFFD` |
| `--navy` | `#0B1F44` (bordures `#2E4677`, texte `#C9D3E6`, titres de groupe `#8FA3C7`) |
| `--bg` | `#F5F7FB` |
| `--surface` / `--border` / `--divider` | `#FFFFFF` / `#E3E8F0` / `#EEF1F6` |
| `--input-border` | `#CBD3E1` |
| `--text` / `--text-muted` | `#0F172A` / `#5B6474` |
| `--success-text` / `--success-bg` / `--success-btn` | `#0F6B41` / `#E6F4EC` / `#0F7B4B` |
| `--warning-text` / `--warning-bg` / `--warning-dot` | `#7A4500` / `#FFF4E0` / `#F59E0B` |
| `--danger-text` / `--danger-bg` / `--danger-border` | `#A31F14` / `#FDECEA` / `#E8A39C` |
| `--radius-sm` / `--radius-md` / `--radius-pill` | `8px` / `12px` / `999px` |

Tailles de texte : titres de page 22 px / 700, titres de carte 16 px / 600, texte 14 px, petits libellés 12–13 px. Hauteur des boutons et champs : 40 à 46 px. Menu latéral : 240 px.
