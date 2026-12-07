import type {
  AdminDto,
  DashboardSignupDayDto,
  LedgerTransactionDto,
  MeResponse,
  NfcChipDto,
  PermissionKey,
  RoleDto,
} from '../domain';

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

/** Puce NFC de test (écran « Puces NFC » et ses fenêtres). */
export function makeChip(over: Partial<NfcChipDto> = {}): NfcChipDto {
  return {
    id: 'c1',
    uid: '04A23B1C5D6E80',
    label: 'Carte',
    status: 'ACTIVE',
    statusReason: null,
    statusChangedAt: null,
    createdAt: '2026-12-03T10:00:00.000Z',
    createdBy: 'D. Kalala',
    account: { id: 'a1', displayName: 'Doe John', phone: '+243908080848', status: 'ACTIVE' },
    replacedBy: null,
    ...over,
  };
}

/**
 * Inscriptions des 30 derniers jours (tableau de bord) : tous à 0 sauf les jours donnés, repérés
 * par leur rang (0 = il y a 29 jours, 29 = aujourd'hui). Dates fixes : du 05/11 au 04/12/2026.
 */
export function makeSignups(
  days: Record<number, Partial<Omit<DashboardSignupDayDto, 'date'>>> = {},
): DashboardSignupDayDto[] {
  const end = Date.UTC(2026, 11, 4);
  return Array.from({ length: 30 }, (_, i) => ({
    date: new Date(end - (29 - i) * 86_400_000).toISOString().slice(0, 10),
    clients: 0,
    agents: 0,
    merchants: 0,
    ...days[i],
  }));
}

/** Transaction du grand livre telle que renvoyée par GET /api/admin/transactions (D41). */
export function makeTransaction(over: Partial<LedgerTransactionDto> = {}): LedgerTransactionDto {
  return {
    id: 't1',
    reference: 'KP-20261206-000001',
    type: 'AGENT_FUNDING',
    currency: 'CDF',
    amount: '150000',
    fee: '0',
    commission: '0',
    direction: 'CREDIT',
    account: { id: 'a1', displayName: 'Mbala Joseph', type: 'AGENT' },
    channel: null,
    agent: null,
    recipient: null,
    operator: null,
    externalRef: 'BORD-001',
    reason: null,
    createdAt: '2026-12-06T09:30:00.000Z',
    createdBy: 'C. Kalume',
    reverses: null,
    reversedBy: null,
    ...over,
  };
}
