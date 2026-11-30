import type { MeResponse, PermissionKey } from '../domain';

/** Profil d'administrateur pour les tests de composants. */
export function makeMe(
  overrides: Partial<MeResponse> = {},
  permissions: PermissionKey[] = [],
): MeResponse {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    firstName: 'Chadrack',
    lastName: 'Kalume',
    fullName: 'Chadrack KALUME',
    initials: 'CK',
    email: 'c.kalume@kinpay.cd',
    role: { id: '22222222-2222-4222-8222-222222222222', name: 'Super Admin', key: 'SUPER_ADMIN' },
    permissions,
    mustChangePassword: false,
    counters: { kycPending: null },
    ...overrides,
  };
}
