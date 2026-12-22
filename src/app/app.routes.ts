import type { Route, Routes } from '@angular/router';
import type { AccountType } from './domain';
import { adminAuthGuard, guestGuard, permissionGuard, sessionGuard } from './core/auth/auth.guards';
import { isSpaceHost, spaceGuard, spaceGuestGuard } from './core/space/space.guards';
import { SPACE_PATHS } from './core/space/space.store';
import { SPACE_LABELS } from './space/space-display';

/** Écrans propres à l'espace client : envoyer, recevoir, destinataires (D44), mobile money (D45). */
function clientRoutes(label: string): Route[] {
  return [
    {
      path: 'envoyer',
      title: `KinPay Cash · ${label} · Envoyer`,
      loadComponent: () => import('./space/client/space-send.page').then((m) => m.SpaceSendPage),
    },
    {
      path: 'recevoir',
      title: `KinPay Cash · ${label} · Recevoir`,
      loadComponent: () =>
        import('./space/client/space-receive.page').then((m) => m.SpaceReceivePage),
    },
    {
      path: 'destinataires',
      title: `KinPay Cash · ${label} · Mes destinataires`,
      loadComponent: () =>
        import('./space/client/space-recipients.page').then((m) => m.SpaceRecipientsPage),
    },
    {
      path: 'ajouter',
      title: `KinPay Cash · ${label} · Ajouter de l’argent`,
      data: { direction: 'DEPOSIT' },
      loadComponent: () =>
        import('./space/client/space-mobile-money.page').then((m) => m.SpaceMobileMoneyPage),
    },
    // Rubriques « Mobile money » et « Crypto money » : ajouter ou envoyer de l'argent
    {
      path: 'mobile-money',
      title: `KinPay Cash · ${label} · Mobile money`,
      data: { hub: 'MOBILE_MONEY' },
      loadComponent: () =>
        import('./space/client/space-money-hub.page').then((m) => m.SpaceMoneyHubPage),
    },
    {
      path: 'mobile-money/ajouter',
      title: `KinPay Cash · ${label} · Mobile money · Ajouter de l’argent`,
      data: { direction: 'DEPOSIT', method: 'MOBILE_MONEY' },
      loadComponent: () =>
        import('./space/client/space-mobile-money.page').then((m) => m.SpaceMobileMoneyPage),
    },
    {
      path: 'mobile-money/envoyer',
      title: `KinPay Cash · ${label} · Mobile money · Envoyer de l’argent`,
      data: { direction: 'WITHDRAWAL' },
      loadComponent: () =>
        import('./space/client/space-mobile-money.page').then((m) => m.SpaceMobileMoneyPage),
    },
    {
      path: 'cartes',
      title: `KinPay Cash · ${label} · Mes cartes`,
      loadComponent: () => import('./space/client/space-cards.page').then((m) => m.SpaceCardsPage),
    },
    {
      path: 'crypto',
      title: `KinPay Cash · ${label} · Crypto money`,
      loadComponent: () =>
        import('./space/client/space-crypto-hub.page').then((m) => m.SpaceCryptoHubPage),
    },
    {
      path: 'crypto/ajouter',
      title: `KinPay Cash · ${label} · Crypto money · Ajouter de l’argent`,
      data: { direction: 'DEPOSIT' },
      loadComponent: () =>
        import('./space/client/space-crypto.page').then((m) => m.SpaceCryptoPage),
    },
    {
      path: 'crypto/envoyer',
      title: `KinPay Cash · ${label} · Crypto money · Envoyer de l’argent`,
      data: { direction: 'WITHDRAWAL' },
      loadComponent: () =>
        import('./space/client/space-crypto.page').then((m) => m.SpaceCryptoPage),
    },
    // Une crypto choisie (D50) : l'opération, puis le formulaire limité à cette crypto
    {
      path: 'crypto/:asset',
      title: `KinPay Cash · ${label} · Crypto money`,
      loadComponent: () =>
        import('./space/client/space-crypto-hub.page').then((m) => m.SpaceCryptoHubPage),
    },
    {
      path: 'crypto/:asset/ajouter',
      title: `KinPay Cash · ${label} · Crypto money · Ajouter de l’argent`,
      data: { direction: 'DEPOSIT' },
      loadComponent: () =>
        import('./space/client/space-crypto.page').then((m) => m.SpaceCryptoPage),
    },
    {
      path: 'crypto/:asset/envoyer',
      title: `KinPay Cash · ${label} · Crypto money · Envoyer`,
      data: { direction: 'WITHDRAWAL' },
      loadComponent: () =>
        import('./space/client/space-crypto.page').then((m) => m.SpaceCryptoPage),
    },
  ];
}

/** Espace d'un type de compte (D43) : accueil, historique, profil ; envois pour un client (D44). */
function spaceRoute(type: AccountType): Route {
  const label = SPACE_LABELS[type];
  return {
    path: SPACE_PATHS[type].slice(1),
    canActivate: [spaceGuard(type)],
    loadComponent: () =>
      import('./space/layout/space-layout.component').then((m) => m.SpaceLayoutComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: `KinPay Cash · ${label}`,
        loadComponent: () => import('./space/space-home.page').then((m) => m.SpaceHomePage),
      },
      {
        path: 'historique',
        title: `KinPay Cash · ${label} · Historique`,
        loadComponent: () => import('./space/space-history.page').then((m) => m.SpaceHistoryPage),
      },
      {
        path: 'profil',
        title: `KinPay Cash · ${label} · Profil`,
        loadComponent: () => import('./space/space-profile.page').then((m) => m.SpaceProfilePage),
      },
      {
        path: 'identite',
        title: `KinPay Cash · ${label} · Vérifier mon identité`,
        loadComponent: () => import('./space/space-kyc.page').then((m) => m.SpaceKycPage),
      },
      ...(type === 'CLIENT' ? clientRoutes(label) : []),
    ],
  };
}

/**
 * Routes (design/DESIGN.md, « Correspondance écrans → routes »). Tous les écrans sont chargés à la demande.
 * Support et Contenu du site affichent pour l’instant « Bientôt disponible ».
 */
export const routes: Routes = [
  // Racine : connexion des titulaires sur app.kinpay.cd (D43), sinon connexion à la console.
  {
    path: '',
    pathMatch: 'full',
    redirectTo: () =>
      isSpaceHost(globalThis.location?.hostname ?? '') ? 'espace/connexion' : 'admin/connexion',
  },

  // ── Espaces web des titulaires (D43) ───────────────────────
  {
    path: 'espace/connexion',
    title: 'KinPay Cash · Connexion',
    canActivate: [spaceGuestGuard],
    loadComponent: () => import('./space/auth/space-login.page').then((m) => m.SpaceLoginPage),
  },
  {
    path: 'espace/inscription',
    title: 'KinPay Cash · Créer un compte',
    canActivate: [spaceGuestGuard],
    loadComponent: () => import('./space/auth/signup.page').then((m) => m.SignupPage),
  },
  {
    path: 'espace/activation',
    title: 'KinPay Cash · Activer mon espace',
    loadComponent: () => import('./space/auth/activation.page').then((m) => m.ActivationPage),
  },
  { path: 'espace', pathMatch: 'full', redirectTo: 'espace/connexion' },
  spaceRoute('CLIENT'),
  spaceRoute('AGENT'),
  spaceRoute('MERCHANT'),

  // ── Accès à la console ─────────────────────────────────────
  {
    path: 'admin/connexion',
    title: 'KinPay Cash Admin · Connexion',
    canActivate: [guestGuard],
    loadComponent: () => import('./admin/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'admin/mot-de-passe-oublie',
    title: 'KinPay Cash Admin · Mot de passe oublié',
    loadComponent: () =>
      import('./admin/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    path: 'admin/reinitialiser',
    title: 'KinPay Cash Admin · Nouveau mot de passe',
    loadComponent: () => import('./admin/auth/set-password.page').then((m) => m.SetPasswordPage),
  },
  {
    path: 'admin/mot-de-passe',
    title: 'KinPay Cash Admin · Changer votre mot de passe',
    canActivate: [sessionGuard],
    loadComponent: () =>
      import('./admin/auth/change-password.page').then((m) => m.ChangePasswordPage),
  },

  // ── Console (menu latéral + contenu) ───────────────────────
  {
    path: 'admin',
    canActivate: [adminAuthGuard],
    loadComponent: () =>
      import('./admin/layout/admin-layout.component').then((m) => m.AdminLayoutComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'KinPay Cash Admin · Tableau de bord',
        canActivate: [permissionGuard('DASHBOARD')],
        loadComponent: () =>
          import('./admin/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'comptes',
        title: 'KinPay Cash Admin · Comptes',
        canActivate: [permissionGuard('ACCOUNTS')],
        loadComponent: () => import('./admin/accounts/accounts.page').then((m) => m.AccountsPage),
      },
      {
        path: 'comptes/:id',
        title: 'KinPay Cash Admin · Fiche du compte',
        canActivate: [permissionGuard('ACCOUNTS')],
        loadComponent: () => import('./admin/accounts/account.page').then((m) => m.AccountPage),
      },
      {
        path: 'nfc',
        title: 'KinPay Cash Admin · Puces NFC',
        canActivate: [permissionGuard('NFC')],
        loadComponent: () => import('./admin/nfc/nfc.page').then((m) => m.NfcPage),
      },
      {
        path: 'transactions',
        title: 'KinPay Cash Admin · Transactions',
        canActivate: [permissionGuard('TRANSACTIONS')],
        loadComponent: () =>
          import('./admin/transactions/transactions.page').then((m) => m.TransactionsPage),
      },
      {
        path: 'cartes',
        title: 'KinPay Cash Admin · Cartes virtuelles',
        canActivate: [permissionGuard('TRANSACTIONS')],
        loadComponent: () =>
          import('./admin/cards/virtual-cards.page').then((m) => m.VirtualCardsPage),
      },
      {
        path: 'kyc',
        title: 'KinPay Cash Admin · Validation KYC',
        canActivate: [permissionGuard('KYC')],
        loadComponent: () => import('./admin/kyc/kyc.page').then((m) => m.KycPage),
      },
      {
        path: 'parametres',
        title: 'KinPay Cash Admin · Devises',
        canActivate: [permissionGuard('CURRENCIES')],
        loadComponent: () =>
          import('./admin/settings/currencies.page').then((m) => m.CurrenciesPage),
      },
      {
        path: 'administrateurs',
        title: 'KinPay Cash Admin · Administrateurs',
        canActivate: [permissionGuard('ADMINS')],
        loadComponent: () => import('./admin/admins/admins.page').then((m) => m.AdminsPage),
      },
      {
        path: 'roles',
        title: 'KinPay Cash Admin · Rôles et permissions',
        canActivate: [permissionGuard('ROLES')],
        loadComponent: () => import('./admin/roles/roles.page').then((m) => m.RolesPage),
      },
      {
        path: 'audit',
        title: "KinPay Cash Admin · Journal d'audit",
        canActivate: [permissionGuard('AUDIT')],
        loadComponent: () => import('./admin/audit/audit.page').then((m) => m.AuditPage),
      },
      {
        path: 'support',
        title: 'KinPay Cash Admin · Support',
        canActivate: [permissionGuard('SUPPORT')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: { title: 'Support', icon: 'headset' },
      },
      {
        path: 'contenu',
        title: 'KinPay Cash Admin · Contenu du site',
        canActivate: [permissionGuard('SITE_CONTENT')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: { title: 'Contenu du site', icon: 'file' },
      },
      {
        path: 'aucun-acces',
        title: 'KinPay Cash Admin',
        loadComponent: () => import('./admin/pending/no-access.page').then((m) => m.NoAccessPage),
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
