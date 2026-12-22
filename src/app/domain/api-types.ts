/**
 * Types des données échangées avec l'API, tirés du contrat OpenAPI (dépôt Kinpay-api, docs/openapi.yaml).
 * Après une évolution de l'API : `npm run api:types` régénère core/api/api-schema.ts.
 */
import type { components } from '../core/api/api-schema';
import type { PermissionKey } from './permissions';

type Schemas = components['schemas'];

/** Les clés de permission arrivent en chaîne : on les type plus finement côté front. */
export type MeResponse = Omit<Schemas['Me'], 'permissions'> & { permissions: PermissionKey[] };
export type LoginResponse = Omit<Schemas['LoginResponse'], 'me'> & { me: MeResponse };
export type RoleDto = Omit<Schemas['Role'], 'permissions'> & { permissions: PermissionKey[] };
export type AdminDto = Schemas['Admin'];
/** Invitation, renvoi ou lien de mot de passe : emailSent = false si l'e-mail n'est pas parti (D37). */
export type AdminMailResultDto = Schemas['AdminMailResult'];
export type AuditLogDto = Schemas['AuditLog'];
export type AuditListResponse = Schemas['AuditList'];

export type CreateRoleInput = Schemas['CreateRoleInput'];
export type InviteAdminInput = Schemas['InviteAdminInput'];
export type UpdateAdminInput = Schemas['UpdateAdminInput'];

// Paramètres : devises, taux, frais, plafonds KYC, modules
export type SettingsResponse = Schemas['Settings'];
export type CurrencyDto = Schemas['Currency'];
export type ExchangeRateDto = Schemas['ExchangeRate'];
export type FeeDto = Schemas['Fee'];
export type FeeTierDto = Schemas['FeeTier'];
export type KycLimitDto = Schemas['KycLimit'];
export type ModuleDto = Schemas['Module'];
export type CurrencyDetailDto = Schemas['CurrencyDetail'];
export type MarketRateDto = Schemas['MarketRate'];
export type CreateExchangeRateInput = Schemas['CreateExchangeRateInput'];
export type CreateCurrencyInput = Schemas['CreateCurrencyInput'];
export type UpdateCurrencyInput = Schemas['UpdateCurrencyInput'];
export type UpdateFeesInput = Schemas['UpdateFeesInput'];
export type UpdateLimitsInput = Schemas['UpdateLimitsInput'];

// Comptes : clients, agents, marchands
export type AccountListItemDto = Schemas['AccountListItem'];
export type AccountListResponse = Schemas['AccountList'];
export type AccountDetailDto = Schemas['AccountDetail'];
export type AccountKycSubmissionDto = Schemas['AccountKycSubmission'];
export type AccountLimitDto = Schemas['AccountLimit'];
export type AccountHistoryEntryDto = Schemas['AccountHistoryEntry'];
export type InternalNoteDto = Schemas['InternalNote'];
export type CreateAccountInput = Schemas['CreateAccountInput'];

// Puces NFC (D34)
export type NfcChipDto = Schemas['NfcChip'];
export type NfcChipListResponse = Schemas['NfcChipList'];
export type NfcChipDetailDto = Schemas['NfcChipDetail'];
export type NfcTransactionDto = Schemas['NfcTransaction'];
export type NfcTransactionListResponse = Schemas['NfcTransactionList'];
export type RegisterNfcChipInput = Schemas['RegisterNfcChipInput'];
export type ChangeNfcUidInput = Schemas['ChangeNfcUidInput'];
export type ReplaceNfcChipInput = Schemas['ReplaceNfcChipInput'];
export type NfcChipStatusInput = Schemas['NfcChipStatusInput'];

// Validation KYC (D36)
export type KycQueueItemDto = Schemas['KycQueueItem'];
export type KycQueueResponse = Schemas['KycQueue'];
export type KycSubmissionDto = Schemas['KycSubmission'];
export type KycDocumentDto = Schemas['KycDocument'];
export type SubmitKycInput = Schemas['SubmitKycInput'];
export type SpaceSubmitKycInput = Schemas['SpaceSubmitKycInput'];
export type SpaceKycDto = Schemas['SpaceKyc'];
export type SpaceKycSubmissionDto = Schemas['SpaceKycSubmission'];

// Tableau de bord (D38)
export type DashboardDto = Schemas['Dashboard'];
export type DashboardKycItemDto = Schemas['DashboardKycItem'];
export type DashboardSignupDayDto = Schemas['DashboardSignupDay'];
export type DashboardNfcDto = Schemas['DashboardNfc'];

// Portefeuilles et grand livre (D41)
export type LedgerTransactionDto = Schemas['LedgerTransaction'];
export type LedgerTransactionListResponse = Schemas['LedgerTransactionList'];
export type LedgerTransactionDetailDto = Schemas['LedgerTransactionDetail'];
export type LedgerEntryDto = Schemas['LedgerEntry'];
export type WalletDto = Schemas['Wallet'];
export type AccountWalletsDto = Schemas['AccountWallets'];
export type LedgerCheckDto = Schemas['LedgerCheck'];
export type LedgerOperationResultDto = Schemas['LedgerOperationResult'];
export type AgentFundingInput = Schemas['AgentFundingInput'];
export type AdjustmentInput = Schemas['AdjustmentInput'];
export type ReversalInput = Schemas['ReversalInput'];
// Dépôts et retraits (D42)
export type CashOperationInput = Schemas['CashOperationInput'];
export type FeeQuoteDto = Schemas['FeeQuote'];
// Espaces web des titulaires (D43)
export type ActivationCodeDto = Schemas['ActivationCode'];
export type SignupInput = Schemas['SignupInput'];
export type ActivateInput = Schemas['ActivateInput'];
export type SpaceLoginInput = Schemas['SpaceLoginInput'];
export type ChangePinInput = Schemas['ChangePinInput'];
export type SpaceMeDto = Schemas['SpaceMe'];
export type SpaceLoginResponse = Schemas['SpaceLoginResponse'];
export type SpaceTransactionDto = Schemas['SpaceTransaction'];
export type SpaceTransactionDetailDto = Schemas['SpaceTransactionDetail'];
export type SpaceTransactionListResponse = Schemas['SpaceTransactionList'];
export type SpaceWalletsDto = Schemas['SpaceWallets'];
// Espace client : envoyer et recevoir (D44)
export type SpaceMonthTotalsDto = SpaceWalletsDto['month'][number];
export type TransferPreviewInput = Schemas['TransferPreviewInput'];
export type TransferInput = Schemas['TransferInput'];
export type TransferPreviewDto = Schemas['TransferPreview'];
export type SavedRecipientInput = Schemas['SavedRecipientInput'];
export type SavedRecipientDto = Schemas['SavedRecipient'];

// Mobile money par le partenaire de paiement SasPay (D45)
export type MobileMoneyAvailabilityDto = Schemas['MobileMoneyAvailability'];
export type MobileMoneyOperationDto = Schemas['MobileMoneyOperation'];
export type AdminMobileMoneyOperationDto = Schemas['AdminMobileMoneyOperation'];
export type MobileMoneyOperationListResponse = Schemas['MobileMoneyOperationList'];
export type SpaceMobileMoneyDepositInput = Schemas['SpaceMobileMoneyDepositInput'];
export type SpaceHostedDepositInput = Schemas['SpaceHostedDepositInput'];
export type SpaceMobileMoneyWithdrawalInput = Schemas['SpaceMobileMoneyWithdrawalInput'];
export type AdminMobileMoneyInput = Schemas['AdminMobileMoneyInput'];

// Mobile money dans les autres pays SasPay (D47)
export type MobileMoneyCountryDto = Schemas['MobileMoneyCountry'];
export type MobileMoneyNetworkDto = Schemas['MobileMoneyNetwork'];
export type MobileMoneyQuoteDto = Schemas['MobileMoneyQuote'];
export type PartnerCountryDto = Schemas['PartnerCountry'];
export type PartnerCountryFeeDto = Schemas['PartnerCountryFee'];
export type UpdatePartnerCountryInput = Schemas['UpdatePartnerCountryInput'];
export type PartnerCountryFeesInput = Schemas['PartnerCountryFeesInput'];
export type PartnerCurrencyRateInput = Schemas['PartnerCurrencyRateInput'];

// Cours automatiques (D48)
export type RateAutomationDto = Schemas['RateAutomation'];
export type RateAutomationInput = Schemas['RateAutomationInput'];

// Crypto money par Fondeka (D50)
export type CryptoOfferDto = Schemas['CryptoOffer'];
export type CryptoAvailabilityDto = Schemas['CryptoAvailability'];
export type CryptoDepositCurrencyDto = Schemas['CryptoDepositCurrency'];
export type CryptoQuoteDto = Schemas['CryptoQuote'];
export type CryptoPriceDto = Schemas['CryptoPrice'];
export type CryptoPricesDto = Schemas['CryptoPrices'];
export type CryptoChartDto = Schemas['CryptoChart'];
export type CryptoDetailsDto = Schemas['CryptoDetails'];
export type CryptoOffersSettingsDto = Schemas['CryptoOffersSettings'];
export type CryptoOffersInput = Schemas['CryptoOffersInput'];
export type SpaceCryptoDepositInput = Schemas['SpaceCryptoDepositInput'];
export type SpaceCryptoWithdrawalInput = Schemas['SpaceCryptoWithdrawalInput'];

// Cartes virtuelles par ZiiroPay (D51)
export type VirtualCardDto = Schemas['VirtualCard'];
export type VirtualCardOperationDto = Schemas['VirtualCardOperation'];
export type CardHolderDto = Schemas['CardHolder'];
export type CardHolderInput = Schemas['CardHolderInput'];
export type SpaceCardsDto = Schemas['SpaceCards'];
export type SpaceCardRequestInput = Schemas['SpaceCardRequestInput'];
export type SpaceCardMoveInput = Schemas['SpaceCardMoveInput'];
export type CardQuoteDto = Schemas['CardQuote'];
export type CardRevealDto = Schemas['CardReveal'];
export type CardTransactionDto = Schemas['CardTransaction'];
export type AdminVirtualCardDto = Schemas['AdminVirtualCard'];
export type AdminVirtualCardOperationDto = Schemas['AdminVirtualCardOperation'];
export type VirtualCardListResponse = Schemas['VirtualCardList'];
export type AdminCardActionInput = Schemas['AdminCardActionInput'];
export type ResolveCardOperationInput = Schemas['ResolveCardOperationInput'];
export type CardSettingsDto = Schemas['CardSettings'];
export type CardSettingsInput = Schemas['CardSettingsInput'];
