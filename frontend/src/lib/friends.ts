import { api } from './api';
type TFn = (text: string, values?: Readonly<Record<string, string | number>>) => string;
const trT: TFn = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (all, k: string) => (k in v ? String(v[k]) : all)) : s);

export interface Friend { userId: string; displayName: string }
export interface FriendRequest { id: string; displayName: string; createdAt: string }
export interface FriendRequests { incoming: FriendRequest[]; outgoing: FriendRequest[] }

/** Shown after every add attempt: the backend answers 202 identically, so the UI must not reveal whether the e-mail exists. */
export const friendRequestNeutralText = (t: TFn = trT) => t('Bu e-posta ile bir hesap varsa arkadaşlık isteği gönderildi.');
export const FRIEND_REQUEST_NEUTRAL_TEXT = friendRequestNeutralText();

const enc = encodeURIComponent;

export function isLikelyEmail(raw: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw.trim());
}

export const friendsApi = {
  list: () => api.get<Friend[]>('/api/friends'),
  requests: () => api.get<FriendRequests>('/api/friends/requests'),
  request: (email: string) => api.post<unknown>('/api/friends/requests', { email: email.trim() }),
  accept: (id: string) => api.post<unknown>(`/api/friends/requests/${enc(id)}/accept`, {}),
  decline: (id: string) => api.post<unknown>(`/api/friends/requests/${enc(id)}/decline`, {}),
  remove: (userId: string) => api.del(`/api/friends/${enc(userId)}`),
};