import { api } from './api';
import { dedupeActions, type AfterOrder, type Traveller, type TravellerInput } from './travellers';

const BASE = '/api/customers/me/travellers';

/** Saved travellers of the signed-in customer (crm-service). Never log the bodies: they carry identity numbers. */
export const travellersApi = {
  list: async (): Promise<Traveller[]> => {
    const res = await api.get<Traveller[]>(BASE);
    return Array.isArray(res?.data) ? res.data : [];
  },
  create: async (i: TravellerInput): Promise<Traveller> => (await api.post<Traveller>(BASE, i)).data,
  update: async (id: string, i: TravellerInput): Promise<Traveller> => (await api.put<Traveller>(`${BASE}/${encodeURIComponent(id)}`, i)).data,
  remove: (id: string) => api.del(`${BASE}/${encodeURIComponent(id)}`),
  used: (id: string) => api.post<void>(`${BASE}/${encodeURIComponent(id)}/used`, {}),
};

/**
 * Runs the after-order actions (save ticked cards, update changed chip travellers, mark chip travellers used).
 * Never throws: false when any call failed, so the caller shows the quiet "Yolcu kaydedilemedi." line.
 */
export async function runAfterOrder(actions: AfterOrder[]): Promise<boolean> {
  const todo = actions.filter(a => a.kind !== 'none');
  if (todo.length === 0) return true;
  let saved: Traveller[] = [];
  if (todo.some(a => a.kind === 'save')) saved = await travellersApi.list().catch(() => []);
  const results = await Promise.allSettled(dedupeActions(todo, saved).map(a => {
    if (a.kind === 'save') return travellersApi.create(a.input);
    if (a.kind === 'update') return travellersApi.update(a.id, a.input).then(() => travellersApi.used(a.id));
    if (a.kind === 'used') return travellersApi.used(a.id);
    return Promise.resolve();
  }));
  return results.every(r => r.status === 'fulfilled');
}
