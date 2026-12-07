import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ChangePinInput,
  SignupInput,
  SpaceMeDto,
  SpaceTransactionDetailDto,
  SpaceTransactionListResponse,
  SpaceWalletsDto,
} from '../../domain';
import { firstValueFrom } from 'rxjs';

export interface SpaceTransactionsQuery {
  type?: string;
  currency?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

/** Appels de l'API des espaces web (/api/me/*, D43). */
@Injectable({ providedIn: 'root' })
export class SpaceApiService {
  private readonly http = inject(HttpClient);

  signup(input: SignupInput): Promise<void> {
    return firstValueFrom(this.http.post<void>('/api/me/auth/signup', input));
  }

  me(): Promise<SpaceMeDto> {
    return firstValueFrom(this.http.get<SpaceMeDto>('/api/me'));
  }

  changePin(input: ChangePinInput): Promise<void> {
    return firstValueFrom(this.http.put<void>('/api/me/pin', input));
  }

  wallets(): Promise<SpaceWalletsDto> {
    return firstValueFrom(this.http.get<SpaceWalletsDto>('/api/me/wallets'));
  }

  transactions(query: SpaceTransactionsQuery = {}): Promise<SpaceTransactionListResponse> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return firstValueFrom(
      this.http.get<SpaceTransactionListResponse>('/api/me/transactions', { params }),
    );
  }

  transaction(id: string): Promise<SpaceTransactionDetailDto> {
    return firstValueFrom(
      this.http.get<SpaceTransactionDetailDto>(`/api/me/transactions/${encodeURIComponent(id)}`),
    );
  }
}
