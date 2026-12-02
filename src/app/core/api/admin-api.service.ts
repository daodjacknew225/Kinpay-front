import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  AdminDto,
  AdminStatus,
  AuditListResponse,
  AuditType,
  CreateCurrencyInput,
  CreateExchangeRateInput,
  CreateRoleInput,
  CurrencyCode,
  CurrencyDetailDto,
  MarketRateDto,
  InviteAdminInput,
  MeResponse,
  PermissionRef,
  RoleDto,
  SettingsResponse,
  UpdateAdminInput,
  UpdateCurrencyInput,
  UpdateFeesInput,
  UpdateLimitsInput,
} from '../../domain';
import { firstValueFrom } from 'rxjs';

export interface AdminFilters {
  roleId?: string;
  status?: AdminStatus;
  /** Recherche sur le prénom, le nom ou l'e-mail. */
  q?: string;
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
    return firstValueFrom(this.http.post<AdminDto>('/api/admin/admins/invite', input));
  }

  updateAdmin(id: string, input: UpdateAdminInput) {
    return firstValueFrom(this.http.patch<AdminDto>(`/api/admin/admins/${id}`, input));
  }

  resendInvite(id: string) {
    return firstValueFrom(this.http.post<AdminDto>(`/api/admin/admins/${id}/resend-invite`, null));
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
      this.http.post<AdminDto>(`/api/admin/admins/${id}/send-password-reset`, null),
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

  createExchangeRate(input: CreateExchangeRateInput) {
    return firstValueFrom(this.http.post<void>('/api/admin/settings/exchange-rates', input));
  }

  updateFees(input: UpdateFeesInput) {
    return firstValueFrom(this.http.put<{ changed: number }>('/api/admin/settings/fees', input));
  }

  updateLimits(input: UpdateLimitsInput) {
    return firstValueFrom(this.http.put<{ changed: number }>('/api/admin/settings/limits', input));
  }

  setModuleEnabled(key: string, enabled: boolean) {
    return firstValueFrom(
      this.http.put<void>(`/api/admin/settings/modules/${encodeURIComponent(key)}`, { enabled }),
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
