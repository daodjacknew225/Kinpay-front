import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type {
  ChangePinInput,
  CryptoAvailabilityDto,
  CryptoChartDto,
  CryptoChartRange,
  CryptoPricesDto,
  CryptoQuoteDto,
  SpaceCryptoDepositInput,
  SpaceCryptoWithdrawalInput,
  MobileMoneyAvailabilityDto,
  MobileMoneyOperationDto,
  MobileMoneyQuoteDto,
  PartnerMethod,
  SavedRecipientDto,
  SavedRecipientInput,
  SignupInput,
  SpaceHostedDepositInput,
  SpaceMeDto,
  SpaceMobileMoneyDepositInput,
  SpaceMobileMoneyWithdrawalInput,
  SpaceTransactionDetailDto,
  SpaceTransactionListResponse,
  SpaceWalletsDto,
  TransferInput,
  TransferPreviewDto,
  TransferPreviewInput,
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

  // ── Espace client : envoyer et recevoir (D44) ──

  transferPreview(input: TransferPreviewInput): Promise<TransferPreviewDto> {
    return firstValueFrom(this.http.post<TransferPreviewDto>('/api/me/transfers/preview', input));
  }

  transfer(input: TransferInput): Promise<SpaceTransactionDetailDto> {
    return firstValueFrom(this.http.post<SpaceTransactionDetailDto>('/api/me/transfers', input));
  }

  recipients(): Promise<SavedRecipientDto[]> {
    return firstValueFrom(this.http.get<SavedRecipientDto[]>('/api/me/recipients'));
  }

  addRecipient(input: SavedRecipientInput): Promise<SavedRecipientDto> {
    return firstValueFrom(this.http.post<SavedRecipientDto>('/api/me/recipients', input));
  }

  renameRecipient(id: string, nickname: string | null): Promise<SavedRecipientDto> {
    return firstValueFrom(
      this.http.put<SavedRecipientDto>(`/api/me/recipients/${encodeURIComponent(id)}`, {
        nickname,
      }),
    );
  }

  removeRecipient(id: string): Promise<void> {
    return firstValueFrom(this.http.delete<void>(`/api/me/recipients/${encodeURIComponent(id)}`));
  }

  // ── Espace client : mobile money par SasPay (D45) ──

  mobileMoneyAvailability(): Promise<MobileMoneyAvailabilityDto> {
    return firstValueFrom(
      this.http.get<MobileMoneyAvailabilityDto>('/api/me/mobile-money/availability'),
    );
  }

  mobileMoneyQuote(
    direction: 'DEPOSIT' | 'WITHDRAWAL',
    currency: string,
    amount: string,
    method: PartnerMethod = 'MOBILE_MONEY',
    country = 'CD',
  ): Promise<MobileMoneyQuoteDto> {
    // Montant dans la devise du pays (D47), frais et total dans celle du portefeuille
    const params = new HttpParams()
      .set('direction', direction)
      .set('method', method)
      .set('country', country)
      .set('currency', currency)
      .set('amount', amount);
    return firstValueFrom(
      this.http.get<MobileMoneyQuoteDto>('/api/me/mobile-money/quote', { params }),
    );
  }

  mobileMoneyDeposit(input: SpaceMobileMoneyDepositInput): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.post<MobileMoneyOperationDto>('/api/me/mobile-money/deposits', input),
    );
  }

  /** Carte bancaire ou crypto (D46) : renvoie la page de paiement du partenaire. */
  mobileMoneyHostedDeposit(input: SpaceHostedDepositInput): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.post<MobileMoneyOperationDto>('/api/me/mobile-money/hosted-deposits', input),
    );
  }

  mobileMoneyWithdrawal(input: SpaceMobileMoneyWithdrawalInput): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.post<MobileMoneyOperationDto>('/api/me/mobile-money/withdrawals', input),
    );
  }

  mobileMoneyOperation(id: string): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.get<MobileMoneyOperationDto>(
        `/api/me/mobile-money/operations/${encodeURIComponent(id)}`,
      ),
    );
  }

  // ── Crypto money par Fondeka (D50) ──

  cryptoAvailability(): Promise<CryptoAvailabilityDto> {
    return firstValueFrom(this.http.get<CryptoAvailabilityDto>('/api/me/crypto/availability'));
  }

  /** Prix indicatifs (dollars, variation 24 h) des cryptos proposées. */
  cryptoPrices(): Promise<CryptoPricesDto> {
    return firstValueFrom(this.http.get<CryptoPricesDto>('/api/me/crypto/prices'));
  }

  /** Courbe de prix d'une crypto sur la période. */
  cryptoChart(asset: string, range: CryptoChartRange): Promise<CryptoChartDto> {
    return firstValueFrom(
      this.http.get<CryptoChartDto>('/api/me/crypto/chart', { params: { asset, range } }),
    );
  }

  cryptoQuote(q: {
    direction: 'DEPOSIT' | 'WITHDRAWAL';
    asset: string;
    network: string;
    amount: string;
    /** Dépôt : portefeuille crédité (USD par défaut). */
    currency?: 'USD' | 'CDF';
  }): Promise<CryptoQuoteDto> {
    return firstValueFrom(
      this.http.get<CryptoQuoteDto>('/api/me/crypto/quote', {
        params: new HttpParams({ fromObject: q }),
      }),
    );
  }

  cryptoDeposit(input: SpaceCryptoDepositInput): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.post<MobileMoneyOperationDto>('/api/me/crypto/deposits', input),
    );
  }

  cryptoWithdrawal(input: SpaceCryptoWithdrawalInput): Promise<MobileMoneyOperationDto> {
    return firstValueFrom(
      this.http.post<MobileMoneyOperationDto>('/api/me/crypto/withdrawals', input),
    );
  }
}
