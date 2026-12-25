import type {
  SpaceLoginResponse,
  SpaceMeDto,
  SpaceTransactionDto,
  SpaceWalletsDto,
} from '../domain';

/** Titulaire connecté à son espace (D43). */
export function makeSpaceMe(over: Partial<SpaceMeDto> = {}): SpaceMeDto {
  return {
    id: 'acc-1',
    type: 'CLIENT',
    displayName: 'Grâce Mbuyi',
    firstName: 'Grâce',
    lastName: 'Mbuyi',
    businessName: null,
    phone: '+243812345678',
    email: null,
    kycLevel: 1,
    createdAt: '2026-11-02T08:00:00.000Z',
    lastLoginAt: '2026-12-07T09:00:00.000Z',
    photoUrl: null,
    ...over,
  };
}

export function makeSpaceLogin(over: Partial<SpaceMeDto> = {}): SpaceLoginResponse {
  return { accessToken: 'jeton-titulaire', expiresIn: 900, me: makeSpaceMe(over) };
}

export function makeSpaceTx(over: Partial<SpaceTransactionDto> = {}): SpaceTransactionDto {
  return {
    id: 'tx-1',
    reference: 'KP-20261207-000012',
    type: 'DEPOSIT',
    currency: 'CDF',
    amount: '20000',
    fee: '200',
    net: '19800',
    direction: 'CREDIT',
    channel: 'AGENT',
    operator: null,
    counterpart: 'Joseph Mbala',
    note: null,
    externalRef: null,
    createdAt: '2026-12-07T08:30:00.000Z',
    reversed: false,
    reverses: null,
    ...over,
  };
}

export function makeSpaceWallets(over: Partial<SpaceWalletsDto> = {}): SpaceWalletsDto {
  return {
    wallets: [
      { currency: 'CDF', symbol: 'FC', decimals: 2, balance: '19800', currencyActive: true },
      { currency: 'USD', symbol: '$', decimals: 2, balance: '0', currencyActive: true },
    ],
    recent: [makeSpaceTx()],
    month: [{ currency: 'CDF', received: '19800', sent: '0' }],
    ...over,
  };
}
