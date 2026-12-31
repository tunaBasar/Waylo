/** Network calls of "Kanal bağlantısı" (D123 4.4). Pure helpers live in channel-keys.ts. */
import { api } from './api';
import type { ChannelKey, ChannelPermission, CreatedChannelKey } from './channel-keys';

const enc = encodeURIComponent;
const base = (orgId: string) => `/api/partner/organizations/${enc(orgId)}/channel-keys`;

export const channelKeysApi = {
  list: (orgId: string) => api.get<ChannelKey[]>(base(orgId)),
  create: (orgId: string, body: { name: string; permissions: ChannelPermission[] }) => api.post<CreatedChannelKey>(base(orgId), body),
  revoke: (orgId: string, keyId: string) => api.post<ChannelKey>(`${base(orgId)}/${enc(keyId)}/revoke`, {}),
};
