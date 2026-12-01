import type { Routes } from '@angular/router';
import { adminAuthGuard, guestGuard, permissionGuard, sessionGuard } from './core/auth/auth.guards';

/**
 * Routes (design/DESIGN.md, « Correspondance écrans → routes »). Tous les écrans sont chargés à la demande.
 * Les écrans des sprints 2 et 3 affichent pour l'instant un emplacement réservé.
 */
export const routes: Routes = [
  // Site public : sprint 3. En attendant, l'accueil mène à la connexion admin.
  { path: '', pathMatch: 'full', redirectTo: 'admin/connexion' },
  {
    path: 'agent',
    title: 'KinPay · Espace agent',
    loadComponent: () => import('./public/coming-soon.page').then((m) => m.ComingSoonPage),
    data: {
      space: 'Espace agent',
      text: 'Dépôts, retraits et commissions : l’espace agent arrive dans une prochaine phase.',
    },
  },
  {
    path: 'client',
    title: 'KinPay · Espace client',
    loadComponent: () => import('./public/coming-soon.page').then((m) => m.ComingSoonPage),
    data: {
      space: 'Espace client',
      text: 'Votre portefeuille KinPay sera bientôt accessible depuis le web. En attendant, l’application mobile arrive.',
    },
  },

  // ── Accès à la console ─────────────────────────────────────
  {
    path: 'admin/connexion',
    title: 'KinPay Admin · Connexion',
    canActivate: [guestGuard],
    loadComponent: () => import('./admin/auth/login.page').then((m) => m.LoginPage),
  },
  {
    path: 'admin/mot-de-passe-oublie',
    title: 'KinPay Admin · Mot de passe oublié',
    loadComponent: () =>
      import('./admin/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
  },
  {
    path: 'admin/reinitialiser',
    title: 'KinPay Admin · Nouveau mot de passe',
    data: { mode: 'reset' },
    loadComponent: () => import('./admin/auth/set-password.page').then((m) => m.SetPasswordPage),
  },
  {
    path: 'admin/invitation',
    title: 'KinPay Admin · Activer votre compte',
    data: { mode: 'invite' },
    loadComponent: () => import('./admin/auth/set-password.page').then((m) => m.SetPasswordPage),
  },
  {
    path: 'admin/mot-de-passe',
    title: 'KinPay Admin · Changer votre mot de passe',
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
        title: 'KinPay Admin · Tableau de bord',
        canActivate: [permissionGuard('DASHBOARD')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: {
          title: 'Tableau de bord',
          text: 'Les indicateurs et la file KYC arrivent au sprint 3.',
        },
      },
      {
        path: 'comptes',
        title: 'KinPay Admin · Comptes',
        canActivate: [permissionGuard('ACCOUNTS')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: {
          title: 'Comptes',
          subtitle: 'Clients, agents et marchands',
          text: 'La liste et la fiche des comptes arrivent au sprint 2.',
        },
      },
      {
        path: 'kyc',
        title: 'KinPay Admin · Validation KYC',
        canActivate: [permissionGuard('KYC')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: {
          title: 'Validation KYC',
          text: 'La file d’attente et l’examen des dossiers arrivent au sprint 2.',
        },
      },
      {
        path: 'parametres',
        title: 'KinPay Admin · Devises, taux et frais',
        canActivate: [permissionGuard('CURRENCIES', 'FEES', 'MODULES')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: {
          title: 'Devises, taux et frais',
          text: 'Devises, taux, frais, plafonds et modules arrivent au sprint 3.',
        },
      },
      {
        path: 'administrateurs',
        title: 'KinPay Admin · Administrateurs',
        canActivate: [permissionGuard('ADMINS')],
        loadComponent: () => import('./admin/admins/admins.page').then((m) => m.AdminsPage),
      },
      {
        path: 'roles',
        title: 'KinPay Admin · Rôles et permissions',
        canActivate: [permissionGuard('ROLES')],
        loadComponent: () => import('./admin/roles/roles.page').then((m) => m.RolesPage),
      },
      {
        path: 'audit',
        title: "KinPay Admin · Journal d'audit",
        canActivate: [permissionGuard('AUDIT')],
        loadComponent: () => import('./admin/audit/audit.page').then((m) => m.AuditPage),
      },
      {
        path: 'support',
        title: 'KinPay Admin · Support',
        canActivate: [permissionGuard('SUPPORT')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: { title: 'Support' },
      },
      {
        path: 'contenu',
        title: 'KinPay Admin · Contenu du site',
        canActivate: [permissionGuard('SITE_CONTENT')],
        loadComponent: () => import('./admin/pending/pending.page').then((m) => m.PendingPage),
        data: { title: 'Contenu du site' },
      },
      {
        path: 'aucun-acces',
        title: 'KinPay Admin',
        loadComponent: () => import('./admin/pending/no-access.page').then((m) => m.NoAccessPage),
      },
    ],
  },

  { path: '**', redirectTo: '' },
];
