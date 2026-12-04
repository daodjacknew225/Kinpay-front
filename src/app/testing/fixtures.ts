import type { AdminDto, MeResponse, PermissionKey, RoleDto } from '../domain';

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
    photoUrl: null,
    counters: { kycPending: null },
    ...overrides,
  };
}

/** Administrateur tel que renvoyé par GET /api/admin/admins. */
export function makeAdmin(overrides: Partial<AdminDto> = {}): AdminDto {
  return {
    id: '33333333-3333-4333-8333-333333333333',
    firstName: 'Mireille',
    lastName: 'Kabeya',
    shortName: 'M. Kabeya',
    email: 'm.kabeya@kinpay.cd',
    status: 'ACTIVE',
    role: { id: ROLE_IDS.support, name: 'Support' },
    lastLoginAt: '2026-11-30T08:00:00.000Z',
    lastActiveAt: '2026-11-30T08:00:00.000Z',
    createdAt: '2026-11-02T08:00:00.000Z',
    lockedUntil: null,
    invitationExpiresAt: null,
    canDelete: false,
    photoUrl: null,
    ...overrides,
  };
}

export const ROLE_IDS = {
  superAdmin: '22222222-2222-4222-8222-222222222222',
  support: '44444444-4444-4444-8444-444444444444',
} as const;

export function makeRoles(): RoleDto[] {
  return [
    {
      id: ROLE_IDS.superAdmin,
      key: 'SUPER_ADMIN',
      name: 'Super Admin',
      description: null,
      isSystem: true,
      adminCount: 1,
      permissions: [],
    },
    {
      id: ROLE_IDS.support,
      key: null,
      name: 'Support',
      description: null,
      isSystem: false,
      adminCount: 1,
      permissions: [],
    },
  ];
}
