import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminCardActionInput,
  AdminVirtualCardDto,
  CardSettingsDto,
  CardSettingsInput,
  CardTransactionDto,
  ResolveCardOperationInput,
  VirtualCardListResponse,
  VirtualCardStatus,
  AccountDetailDto,
  AccountListResponse,
  AccountStatus,
  AccountType,
  AccountWalletsDto,
  ActivationCodeDto,
  AdjustmentInput,
  AdminDto,
  AdminMailResultDto,
  AdminMobileMoneyInput,
  AdminMobileMoneyOperationDto,
  AdminStatus,
  AgentFundingInput,
  AuditListResponse,
  AuditType,
  CashOperationInput,
  ChangeNfcUidInput,
  CreateAccountInput,
  CreateCurrencyInput,
  CreateExchangeRateInput,
  CreateRoleInput,
  CryptoOffersInput,
  CryptoOffersSettingsDto,
  CurrencyCode,
  CurrencyDetailDto,
  CurrencyDto,
  DashboardDto,
  FeeQuoteDto,
  InternalNoteDto,
  InviteAdminInput,
  KycChecklistItem,
  KycProfile,
  KycQueueResponse,
  KycReason,
  KycStatus,
  KycSubmissionDto,
  LedgerChannel,
  LedgerCheckDto,
  LedgerOperationResultDto,
  LedgerTransactionDetailDto,
  LedgerTransactionListResponse,
  LedgerTransactionType,
  MarketRateDto,
  MeResponse,
  MobileMoneyAvailabilityDto,
  MobileMoneyOperationListResponse,
  NfcChipDetailDto,
  NfcChipDto,
  NfcChipListResponse,
  NfcChipStatus,
  NfcChipStatusInput,
  NfcTransactionListResponse,
  NfcTransactionStatus,
  PartnerCountryDto,
  PartnerCountryFeesInput,
  PartnerCurrencyRateInput,
  PermissionRef,
  RateAutomationDto,
  RateAutomationInput,
  RegisterNfcChipInput,
  ReplaceNfcChipInput,
  ReversalInput,
  RoleDto,
  SettingsResponse,
  SubmitKycInput,
  UpdateAdminInput,
  UpdateCurrencyInput,
  UpdateFeesInput,
  UpdateLimitsInput,
  UpdatePartnerCountryInput,
} from '../../domain';
import { firstValueFrom } from 'rxjs';

export interface AdminFilters {
  roleId?: string;
  status?: AdminStatus;
  /** Recherche sur le prénom, le nom ou l'e-mail. */
  q?: string;
}

export interface AccountFilters {
  type: AccountType;
  status?: AccountStatus;
  kycLevel?: number;
  /** Inscrits depuis 7 ou 30 jours. */
  since?: '7' | '30';
  /** Nom, raison sociale, téléphone ou e-mail. */
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface KycFilters {
  type?: KycProfile;
  status?: KycStatus;
  page?: number;
  pageSize?: number;
}

export interface NfcChipFilters {
  status?: NfcChipStatus;
  accountId?: string;
  /** Identifiant (même partiel), nom ou téléphone du client. */
  q?: string;
  page?: number;
  pageSize?: number;
}

export interface NfcTransactionFilters {
  status?: NfcTransactionStatus;
  chipId?: string;
  accountId?: string;
  /** Seulement les paiements avec frais prélevés. */
  withFees?: boolean;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface TransactionFilters {
  type?: LedgerTransactionType;
  currency?: CurrencyCode;
  accountId?: string;
  /** Référence, référence du versement, nom ou téléphone du compte. */
  q?: string;
  /** Jours de Kinshasa (AAAA-MM-JJ), bornes comprises. */
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

export interface AuditFilters {
  adminId?: string;
  type?: AuditType;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

function params(filters: object): HttpParams {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(filters)) {
    if (v !== undefined && v !== null && v !== '') p = p.set(k, String(v));
  }
  return p;
}

/** Appels à l'API d'administration (profil, rôles, administrateurs, audit). */
@Injectable({ providedIn: 'root' })
export class AdminApi {
  private readonly http = inject(HttpClient);

  /** Indicateurs du tableau de bord (D38) : un bloc vaut null sans la permission de son écran. */
  dashboard() {
    return firstValueFrom(this.http.get<DashboardDto>('/api/admin/dashboard'));
  }

  me() {
    return firstValueFrom(this.http.get<MeResponse>('/api/admin/me'));
  }

  changePassword(currentPassword: string, newPassword: string) {
    return firstValueFrom(
      this.http.post<MeResponse>('/api/admin/auth/change-password', {
        currentPassword,
        newPassword,
      }),
    );
  }

  forgotPassword(email: string) {
    return firstValueFrom(
      this.http.post<{ message: string }>('/api/admin/auth/forgot-password', { email }),
    );
  }

  resetPassword(token: string, password: string) {
    return firstValueFrom(
      this.http.post<void>('/api/admin/auth/reset-password', { token, password }),
    );
  }

  // ── Rôles ──
  roles() {
    return firstValueFrom(this.http.get<RoleDto[]>('/api/admin/roles'));
  }

  createRole(input: CreateRoleInput) {
    return firstValueFrom(this.http.post<RoleDto>('/api/admin/roles', input));
  }

  updateRolePermissions(roleId: string, permissions: PermissionRef[]) {
    return firstValueFrom(
      this.http.put<RoleDto>(`/api/admin/roles/${roleId}/permissions`, { permissions }),
    );
  }

  // ── Administrateurs ──
  admins(filters: AdminFilters = {}) {
    return firstValueFrom(
      this.http.get<AdminDto[]>('/api/admin/admins', { params: params(filters) }),
    );
  }

  inviteAdmin(input: InviteAdminInput) {
    return firstValueFrom(this.http.post<AdminMailResultDto>('/api/admin/admins/invite', input));
  }

  updateAdmin(id: string, input: UpdateAdminInput) {
    return firstValueFrom(this.http.patch<AdminDto>(`/api/admin/admins/${id}`, input));
  }

  /** Photo de profil d'un administrateur (D35) : JPEG, PNG ou WebP, 1 Mo au plus. */
  uploadAdminPhoto(id: string, photo: Blob) {
    return firstValueFrom(
      this.http.put<AdminDto>(`/api/admin/admins/${id}/photo`, photo, {
        headers: { 'Content-Type': photo.type },
      }),
    );
  }

  removeAdminPhoto(id: string) {
    return firstValueFrom(this.http.delete<void>(`/api/admin/admins/${id}/photo`));
  }

  /** Sa propre photo de profil (sans permission particulière). */
  uploadMyPhoto(photo: Blob) {
    return firstValueFrom(
      this.http.put<AdminDto>('/api/admin/me/photo', photo, {
        headers: { 'Content-Type': photo.type },
      }),
    );
  }

  removeMyPhoto() {
    return firstValueFrom(this.http.delete<void>('/api/admin/me/photo'));
  }

  resendInvite(id: string) {
    return firstValueFrom(
      this.http.post<AdminMailResultDto>(`/api/admin/admins/${id}/resend-invite`, null),
    );
  }

  /** Annule une invitation jamais acceptée (l'administrateur est supprimé). */
  cancelInvite(id: string) {
    return firstValueFrom(this.http.delete<void>(`/api/admin/admins/${id}`));
  }

  unlockAdmin(id: string) {
    return firstValueFrom(this.http.post<AdminDto>(`/api/admin/admins/${id}/unlock`, null));
  }

  sendPasswordReset(id: string) {
    return firstValueFrom(
      this.http.post<AdminMailResultDto>(`/api/admin/admins/${id}/send-password-reset`, null),
    );
  }

  // ── Paramètres ──
  settings() {
    return firstValueFrom(this.http.get<SettingsResponse>('/api/admin/settings'));
  }

  /** Une devise : taux vers CDF (et historique), frais, plafonds KYC (D28). */
  currencyDetail(code: CurrencyCode) {
    return firstValueFrom(
      this.http.get<CurrencyDetailDto>(
        `/api/admin/settings/currencies/${encodeURIComponent(code)}`,
      ),
    );
  }

  /** Taux du marché 1 code → CDF (ExchangeRate-API). */
  marketRate(code: CurrencyCode) {
    return firstValueFrom(
      this.http.get<MarketRateDto>(
        `/api/admin/settings/currencies/${encodeURIComponent(code)}/market-rate`,
      ),
    );
  }

  createCurrency(input: CreateCurrencyInput) {
    return firstValueFrom(this.http.post<void>('/api/admin/settings/currencies', input));
  }

  /** Nom, symbole ou état d'une devise ; le code ne change jamais (D25). */
  updateCurrency(code: CurrencyCode, input: UpdateCurrencyInput) {
    return firstValueFrom(
      this.http.patch<void>(`/api/admin/settings/currencies/${encodeURIComponent(code)}`, input),
    );
  }

  /** Logo de la devise (D31) : l'image est envoyée telle quelle (PNG, JPEG, WebP ou SVG, 200 Ko au plus). */
  uploadCurrencyLogo(code: CurrencyCode, file: Blob) {
    return firstValueFrom(
      this.http.put<CurrencyDto>(
        `/api/admin/settings/currencies/${encodeURIComponent(code)}/logo`,
        file,
        { headers: { 'Content-Type': file.type } },
      ),
    );
  }

  removeCurrencyLogo(code: CurrencyCode) {
    return firstValueFrom(
      this.http.delete<void>(`/api/admin/settings/currencies/${encodeURIComponent(code)}/logo`),
    );
  }

  createExchangeRate(input: CreateExchangeRateInput) {
    return firstValueFrom(this.http.post<void>('/api/admin/settings/exchange-rates', input));
  }

  updateFees(input: UpdateFeesInput) {
    return firstValueFrom(this.http.put<{ changed: number }>('/api/admin/settings/fees', input));
  }

  updateLimits(input: UpdateLimitsInput) {
    return firstValueFrom(this.http.put<{ changed: number }>('/api/admin/settings/limits', input));
  }

  // ── Cours automatiques (D48) ──
  rateAutomation() {
    return firstValueFrom(this.http.get<RateAutomationDto>('/api/admin/settings/rate-automation'));
  }

  updateRateAutomation(input: RateAutomationInput) {
    return firstValueFrom(
      this.http.put<RateAutomationDto>('/api/admin/settings/rate-automation', input),
    );
  }

  runRateAutomation() {
    return firstValueFrom(
      this.http.post<RateAutomationDto>('/api/admin/settings/rate-automation/run', {}),
    );
  }

  // ── Crypto money (D50) : paires crypto / réseau proposées ──
  cryptoOffers() {
    return firstValueFrom(
      this.http.get<CryptoOffersSettingsDto>('/api/admin/settings/crypto-offers'),
    );
  }

  /** Logo d'une crypto (commun à ses réseaux) : image envoyée telle quelle, 200 Ko au plus. */
  uploadCryptoLogo(asset: string, file: Blob) {
    return firstValueFrom(
      this.http.put<CryptoOffersSettingsDto>(
        `/api/admin/settings/crypto-offers/logos/${encodeURIComponent(asset)}`,
        file,
        { headers: { 'Content-Type': file.type } },
      ),
    );
  }

  removeCryptoLogo(asset: string) {
    return firstValueFrom(
      this.http.delete<CryptoOffersSettingsDto>(
        `/api/admin/settings/crypto-offers/logos/${encodeURIComponent(asset)}`,
      ),
    );
  }

  updateCryptoOffers(input: CryptoOffersInput) {
    return firstValueFrom(
      this.http.put<CryptoOffersSettingsDto>('/api/admin/settings/crypto-offers', input),
    );
  }

  // ── Pays du mobile money (D47) ──
  partnerCountries() {
    return firstValueFrom(
      this.http.get<PartnerCountryDto[]>('/api/admin/settings/partner-countries'),
    );
  }

  updatePartnerCountry(code: string, input: UpdatePartnerCountryInput) {
    return firstValueFrom(
      this.http.patch<void>(
        `/api/admin/settings/partner-countries/${encodeURIComponent(code)}`,
        input,
      ),
    );
  }

  updatePartnerCountryFees(code: string, input: PartnerCountryFeesInput) {
    return firstValueFrom(
      this.http.put<{ changed: number }>(
        `/api/admin/settings/partner-countries/${encodeURIComponent(code)}/fees`,
        input,
      ),
    );
  }

  setPartnerCurrencyRate(code: string, input: PartnerCurrencyRateInput) {
    return firstValueFrom(
      this.http.post<void>(
        `/api/admin/settings/partner-currencies/${encodeURIComponent(code)}/rate`,
        input,
      ),
    );
  }

  setModuleEnabled(key: string, enabled: boolean) {
    return firstValueFrom(
      this.http.put<void>(`/api/admin/settings/modules/${encodeURIComponent(key)}`, { enabled }),
    );
  }

  // ── Comptes : clients, agents, marchands ──
  accounts(filters: AccountFilters) {
    return firstValueFrom(
      this.http.get<AccountListResponse>('/api/admin/accounts', { params: params(filters) }),
    );
  }

  accountsCsv(filters: Omit<AccountFilters, 'page' | 'pageSize'>) {
    return firstValueFrom(
      this.http.get('/api/admin/accounts/export.csv', {
        params: params(filters),
        responseType: 'blob',
      }),
    );
  }

  createAccount(input: CreateAccountInput) {
    return firstValueFrom(this.http.post<{ id: string }>('/api/admin/accounts', input));
  }

  account(id: string) {
    return firstValueFrom(this.http.get<AccountDetailDto>(`/api/admin/accounts/${id}`));
  }

  blockAccount(id: string, reason: string) {
    return firstValueFrom(this.http.post<void>(`/api/admin/accounts/${id}/block`, { reason }));
  }

  unblockAccount(id: string, reason?: string) {
    return firstValueFrom(this.http.post<void>(`/api/admin/accounts/${id}/unblock`, { reason }));
  }

  resetAccountPin(id: string, reason?: string) {
    return firstValueFrom(this.http.post<void>(`/api/admin/accounts/${id}/reset-pin`, { reason }));
  }

  /** Code d'activation de l'espace web (D43), affiché une seule fois. */
  issueActivationCode(id: string) {
    return firstValueFrom(
      this.http.post<ActivationCodeDto>(`/api/admin/accounts/${id}/activation-code`, {}),
    );
  }

  /** Photo du compte (D33) : image envoyée telle quelle (JPEG, PNG ou WebP, 1 Mo au plus). */
  uploadAccountPhoto(id: string, photo: Blob) {
    return firstValueFrom(
      this.http.put<void>(`/api/admin/accounts/${id}/photo`, photo, {
        headers: { 'Content-Type': photo.type },
      }),
    );
  }

  removeAccountPhoto(id: string) {
    return firstValueFrom(this.http.delete<void>(`/api/admin/accounts/${id}/photo`));
  }

  addAccountNote(id: string, body: string) {
    return firstValueFrom(
      this.http.post<InternalNoteDto>(`/api/admin/accounts/${id}/notes`, { body }),
    );
  }

  // ── Validation KYC (D36) ──
  kycQueue(filters: KycFilters = {}) {
    return firstValueFrom(
      this.http.get<KycQueueResponse>('/api/admin/kyc', { params: params(filters) }),
    );
  }

  kycSubmission(id: string) {
    return firstValueFrom(this.http.get<KycSubmissionDto>(`/api/admin/kyc/${id}`));
  }

  approveKyc(id: string, checklist: Record<KycChecklistItem, boolean>) {
    return firstValueFrom(this.http.post<void>(`/api/admin/kyc/${id}/approve`, { checklist }));
  }

  rejectKyc(id: string, reason: KycReason, checklist: Record<KycChecklistItem, boolean>) {
    return firstValueFrom(
      this.http.post<void>(`/api/admin/kyc/${id}/reject`, { reason, checklist }),
    );
  }

  requestKycInfo(id: string, reason: KycReason, checklist: Record<KycChecklistItem, boolean>) {
    return firstValueFrom(
      this.http.post<void>(`/api/admin/kyc/${id}/request-info`, { reason, checklist }),
    );
  }

  /** Dépôt d'un dossier (ou de son complément) pour un compte : photos en base64. */
  submitKyc(accountId: string, input: SubmitKycInput) {
    return firstValueFrom(
      this.http.post<KycSubmissionDto>(`/api/admin/accounts/${accountId}/kyc`, input),
    );
  }

  // ── Puces NFC (D34) ──
  nfcChips(filters: NfcChipFilters = {}) {
    return firstValueFrom(
      this.http.get<NfcChipListResponse>('/api/admin/nfc/chips', { params: params(filters) }),
    );
  }

  nfcChip(id: string) {
    return firstValueFrom(this.http.get<NfcChipDetailDto>(`/api/admin/nfc/chips/${id}`));
  }

  registerNfcChip(input: RegisterNfcChipInput) {
    return firstValueFrom(this.http.post<NfcChipDto>('/api/admin/nfc/chips', input));
  }

  updateNfcChip(id: string, label: string) {
    return firstValueFrom(this.http.patch<void>(`/api/admin/nfc/chips/${id}`, { label }));
  }

  changeNfcUid(id: string, input: ChangeNfcUidInput) {
    return firstValueFrom(this.http.post<void>(`/api/admin/nfc/chips/${id}/uid`, input));
  }

  replaceNfcChip(id: string, input: ReplaceNfcChipInput) {
    return firstValueFrom(this.http.post<NfcChipDto>(`/api/admin/nfc/chips/${id}/replace`, input));
  }

  setNfcChipStatus(id: string, input: NfcChipStatusInput) {
    return firstValueFrom(this.http.post<void>(`/api/admin/nfc/chips/${id}/status`, input));
  }

  nfcTransactions(filters: NfcTransactionFilters = {}) {
    return firstValueFrom(
      this.http.get<NfcTransactionListResponse>('/api/admin/nfc/transactions', {
        params: params(filters),
      }),
    );
  }

  // ── Portefeuilles et grand livre (D41) ──
  transactions(filters: TransactionFilters = {}) {
    return firstValueFrom(
      this.http.get<LedgerTransactionListResponse>('/api/admin/transactions', {
        params: params(filters),
      }),
    );
  }

  transaction(id: string) {
    return firstValueFrom(
      this.http.get<LedgerTransactionDetailDto>(`/api/admin/transactions/${id}`),
    );
  }

  ledgerCheck() {
    return firstValueFrom(this.http.get<LedgerCheckDto>('/api/admin/transactions/ledger-check'));
  }

  accountWallets(accountId: string) {
    return firstValueFrom(
      this.http.get<AccountWalletsDto>(`/api/admin/accounts/${accountId}/wallets`),
    );
  }

  fundAgent(input: AgentFundingInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>('/api/admin/transactions/agent-funding', input),
    );
  }

  defundAgent(input: AgentFundingInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>('/api/admin/transactions/agent-defunding', input),
    );
  }

  deposit(input: CashOperationInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>('/api/admin/transactions/deposits', input),
    );
  }

  withdraw(input: CashOperationInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>('/api/admin/transactions/withdrawals', input),
    );
  }

  feeQuote(query: {
    type: 'DEPOSIT' | 'WITHDRAWAL';
    channel: LedgerChannel;
    currency: string;
    amount: string;
  }) {
    return firstValueFrom(
      this.http.get<FeeQuoteDto>('/api/admin/transactions/fee-quote', { params: query }),
    );
  }

  adjustWallet(input: AdjustmentInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>('/api/admin/transactions/adjustments', input),
    );
  }

  reverseTransaction(id: string, input: ReversalInput) {
    return firstValueFrom(
      this.http.post<LedgerOperationResultDto>(`/api/admin/transactions/${id}/reverse`, input),
    );
  }

  // ── Cartes virtuelles par ZiiroPay (D51) ──
  cardSettings() {
    return firstValueFrom(this.http.get<CardSettingsDto>('/api/admin/settings/virtual-cards'));
  }

  updateCardSettings(input: CardSettingsInput) {
    return firstValueFrom(
      this.http.put<CardSettingsDto>('/api/admin/settings/virtual-cards', input),
    );
  }

  virtualCards(
    filters: {
      status?: VirtualCardStatus;
      accountId?: string;
      pending?: boolean;
      page?: number;
      pageSize?: number;
    } = {},
  ) {
    return firstValueFrom(
      this.http.get<VirtualCardListResponse>('/api/admin/transactions/virtual-cards', {
        params: params(filters),
      }),
    );
  }

  virtualCard(id: string) {
    return firstValueFrom(
      this.http.get<AdminVirtualCardDto>(
        `/api/admin/transactions/virtual-cards/${encodeURIComponent(id)}`,
      ),
    );
  }

  virtualCardMovements(id: string) {
    return firstValueFrom(
      this.http.get<CardTransactionDto[]>(
        `/api/admin/transactions/virtual-cards/${encodeURIComponent(id)}/movements`,
      ),
    );
  }

  virtualCardAction(
    id: string,
    action: 'freeze' | 'unfreeze' | 'terminate',
    input: AdminCardActionInput,
  ) {
    return firstValueFrom(
      this.http.post<AdminVirtualCardDto>(
        `/api/admin/transactions/virtual-cards/${encodeURIComponent(id)}/${action}`,
        input,
      ),
    );
  }

  resolveCardOperation(id: string, input: ResolveCardOperationInput) {
    return firstValueFrom(
      this.http.post<AdminVirtualCardDto>(
        `/api/admin/transactions/virtual-card-operations/${encodeURIComponent(id)}/resolve`,
        input,
      ),
    );
  }

  // ── Mobile money par SasPay (D45) ──
  mobileMoneyAvailability() {
    return firstValueFrom(
      this.http.get<MobileMoneyAvailabilityDto>(
        '/api/admin/transactions/mobile-money/availability',
      ),
    );
  }

  mobileMoneyOperations(filters: { status?: string; page?: number; pageSize?: number } = {}) {
    return firstValueFrom(
      this.http.get<MobileMoneyOperationListResponse>('/api/admin/transactions/mobile-money', {
        params: params(filters),
      }),
    );
  }

  mobileMoneyOperation(id: string) {
    return firstValueFrom(
      this.http.get<AdminMobileMoneyOperationDto>(
        `/api/admin/transactions/mobile-money/${encodeURIComponent(id)}`,
      ),
    );
  }

  mobileMoneyDeposit(input: AdminMobileMoneyInput) {
    return firstValueFrom(
      this.http.post<AdminMobileMoneyOperationDto>(
        '/api/admin/transactions/mobile-money/deposits',
        input,
      ),
    );
  }

  mobileMoneyWithdrawal(input: AdminMobileMoneyInput) {
    return firstValueFrom(
      this.http.post<AdminMobileMoneyOperationDto>(
        '/api/admin/transactions/mobile-money/withdrawals',
        input,
      ),
    );
  }

  // ── Journal d'audit ──
  audit(filters: AuditFilters) {
    return firstValueFrom(
      this.http.get<AuditListResponse>('/api/admin/audit', { params: params(filters) }),
    );
  }

  auditCsv(filters: AuditFilters) {
    return firstValueFrom(
      this.http.get('/api/admin/audit/export.csv', {
        params: params(filters),
        responseType: 'blob',
      }),
    );
  }
}
