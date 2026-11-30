import { HttpErrorResponse } from '@angular/common/http';
import { ERROR_MESSAGES } from '../../domain';
import type { ApiErrorBody, ErrorCode } from '../../domain';

export interface ApiError {
  status: number;
  code: ErrorCode | 'NETWORK_ERROR';
  message: string;
  fields: Record<string, string>;
}

/** Convertit une erreur HTTP en message français affichable. */
export function toApiError(err: unknown): ApiError {
  if (err instanceof HttpErrorResponse) {
    const body = err.error as Partial<ApiErrorBody> | null;
    if (body?.error?.code) {
      return {
        status: err.status,
        code: body.error.code,
        message:
          body.error.message ?? ERROR_MESSAGES[body.error.code] ?? ERROR_MESSAGES.INTERNAL_ERROR,
        fields: body.error.fields ?? {},
      };
    }
    if (err.status === 0) {
      return {
        status: 0,
        code: 'NETWORK_ERROR',
        message: 'Impossible de joindre le serveur. Vérifiez votre connexion.',
        fields: {},
      };
    }
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: ERROR_MESSAGES.INTERNAL_ERROR,
    fields: {},
  };
}
