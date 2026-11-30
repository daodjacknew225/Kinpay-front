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
export type AuditLogDto = Schemas['AuditLog'];
export type AuditListResponse = Schemas['AuditList'];

export type CreateRoleInput = Schemas['CreateRoleInput'];
export type InviteAdminInput = Schemas['InviteAdminInput'];
export type UpdateAdminInput = Schemas['UpdateAdminInput'];
