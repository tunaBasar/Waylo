import { Platform } from 'react-native';
import * as SecureStoreNative from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Order, Voucher } from '@/api';
import { ApiError } from '@/api/client';
import { ordersApi } from './api';
import { chunks, stillKept, ticketFor, tripEndMs, tripStartMs, type BusPlate, type SavedTicket } from './savedTicket';

/**
 * y10: saved tickets in the OS keystore (expo-secure-store, like the session tokens), split into small parts. Written
 * each time a paid order of a coming trip is opened (so also right after the payment), read when the network fails,
 * removed at sign-out and 7 days after the trip.
 * y10-3 (01.01.2027): the web build had no store at all (Platform web = nothing kept), so the ticket never opened offline
 * there; it now keeps them in the browser storage like the saved orders list. The native app keeps the OS keystore.
 *
 * Contract (hog 01.01.2027 13:10): saved from the orders list (confirmed orders of the next 30 days, with vouchers and
 * the plate once shown), opened offline from the list, a notification and, in the phone app, after a restart (the app
 * keeps the session in the keystore). The web build keeps the session in memory only: after a restart it asks for the
 * login first and the saved tickets stay until sign-out (accepted). Sign-out and account closing erase them all.
 */
const SecureStore = Platform.OS === 'web'
  ? {
      getItemAsync: (k: string) => AsyncStorage.getItem(k),
      setItemAsync: (k: string, v: string) => AsyncStorage.setItem(k, v),
      deleteItemAsync: (k: string) => AsyncStorage.removeItem(k),
    }
  : SecureStoreNative;
const INDEX = 'waylo_tickets_index';
const part = (id: string, i: number | 'n') => `waylo_ticket_${id.replace(/[^A-Za-z0-9_-]/g, '')}_${i}`;
const enabled = true;
/** Vouchers that arrived before their order was saved (the two requests run side by side). */
const latestVouchers = new Map<string, Voucher[]>();

async function readIndex(): Promise<string[]> {
  try { const v = JSON.parse((await SecureStore.getItemAsync(INDEX)) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string') : []; }
  catch { return []; }
}

async function remove(id: string): Promise<void> {
  const n = Number(await SecureStore.getItemAsync(part(id, 'n')).catch(() => null)) || 0;
  for (let i = 0; i < n; i++) await SecureStore.deleteItemAsync(part(id, i)).catch(() => {});
  await SecureStore.deleteItemAsync(part(id, 'n')).catch(() => {});
}

export async function readTicket(id: string, nowMs = Date.now()): Promise<SavedTicket | null> {
  if (!enabled) return null;
  try {
    const n = Number(await SecureStore.getItemAsync(part(id, 'n'))) || 0;
    if (!n) return null;
    let raw = '';
    for (let i = 0; i < n; i++) raw += (await SecureStore.getItemAsync(part(id, i))) ?? '';
    const t = JSON.parse(raw) as SavedTicket;
    if (!stillKept(t, nowMs)) { await remove(id); return null; }
    return t;
  } catch { return null; }
}

async function write(id: string, t: SavedTicket): Promise<void> {
  const parts = chunks(JSON.stringify(t));
  await remove(id);
  for (let i = 0; i < parts.length; i++) await SecureStore.setItemAsync(part(id, i), parts[i]);
  await SecureStore.setItemAsync(part(id, 'n'), String(parts.length));
}

export async function saveTicket(order: Order, vouchers: Voucher[] | null, nowMs = Date.now()): Promise<void> {
  if (!enabled) return;
  try {
    const old = await readTicket(order.id, nowMs);
    const prev = vouchers ?? latestVouchers.get(order.id) ?? old?.vouchers ?? null;
    const made = ticketFor(order, prev, nowMs);
    if (!made) { await remove(order.id); return; }
    const t = old?.plates ? { ...made, plates: old.plates } : made;
    const parts = chunks(JSON.stringify(t));
    await remove(order.id);
    for (let i = 0; i < parts.length; i++) await SecureStore.setItemAsync(part(order.id, i), parts[i]);
    await SecureStore.setItemAsync(part(order.id, 'n'), String(parts.length));
    const idx = await readIndex();
    if (!idx.includes(order.id)) await SecureStore.setItemAsync(INDEX, JSON.stringify([...idx, order.id]));
  } catch { /* the keystore is full or locked: the order still shows online */ }
}

/** Sign-out: every saved ticket goes. */
export async function clearTickets(): Promise<void> {
  if (!enabled) return;
  latestVouchers.clear();
  for (const id of await readIndex()) await remove(id);
  await SecureStore.deleteItemAsync(INDEX).catch(() => {});
}

/** Old tickets (trip ended more than 7 days ago) go; called when the orders list opens. */
export async function pruneTickets(nowMs = Date.now()): Promise<void> {
  if (!enabled) return;
  const idx = await readIndex();
  const keep: string[] = [];
  for (const id of idx) if (await readTicket(id, nowMs)) keep.push(id);
  if (keep.length !== idx.length) await SecureStore.setItemAsync(INDEX, JSON.stringify(keep)).catch(() => {});
}

/**
 * y10-3: every confirmed order of a coming trip (starts within 30 days, not ended) that the list shows is saved with its
 * vouchers, so it opens offline from the list, a notification or after a restart even if it was never opened before.
 */
export const SAVE_AHEAD_MS = 30 * 86_400_000;

export function toSaveFromList(orders: Order[], nowMs = Date.now()): Order[] {
  return orders.filter(o => {
    if (o.status !== 'CONFIRMED') return false;
    const end = tripEndMs(o);
    const start = tripStartMs(o);
    return end !== null && end >= nowMs && (start === null || start <= nowMs + SAVE_AHEAD_MS);
  });
}

export async function saveTicketsFromList(orders: Order[], nowMs = Date.now()): Promise<void> {
  for (const o of toSaveFromList(orders, nowMs)) {
    try {
      const v = await ordersApi.vouchers(o.id);
      latestVouchers.set(o.id, v);
      await saveTicket(o, v, nowMs);
      // y10-3 live check: the plate (from 24 h before the departure) is kept too, not only when the order was opened
      if ((o.items ?? []).some((i) => i.vertical === 'BUS')) await loadPlatesOrTicket(o.id);
    } catch { /* this one stays as it was; the next list load tries again */ }
  }
}

/**
 * y10-3: the plate of the bus (from 24 hours before the departure, read at display time). Online it is read and kept
 * with the saved ticket; offline the last one read is shown with its time.
 */
export async function loadPlatesOrTicket(id: string): Promise<{ plates: BusPlate[]; saved: boolean }> {
  try {
    const plates = await ordersApi.busPlates(id);
    const t = await readTicket(id);
    if (t) await write(id, { ...t, plates }).catch(() => {});
    return { plates, saved: false };
  } catch (e) {
    if (offline(e)) { const t = await readTicket(id); if (t?.plates) return { plates: t.plates, saved: true }; }
    return { plates: [], saved: false };
  }
}

const offline = (e: unknown) => e instanceof ApiError && e.isNetwork;

/** The order: from the server (and saved), or the saved ticket when there is no connection. `savedAt` marks a saved one. */
export async function loadOrderOrTicket(id: string): Promise<Order & { savedAt?: string }> {
  try {
    const o = await ordersApi.get(id);
    void saveTicket(o, null);
    return o;
  } catch (e) {
    if (offline(e)) { const t = await readTicket(id); if (t) return { ...t.order, savedAt: t.savedAt }; }
    throw e;
  }
}

export async function loadVouchersOrTicket(id: string): Promise<Voucher[]> {
  try {
    const v = await ordersApi.vouchers(id);
    latestVouchers.set(id, v);
    const t = await readTicket(id);
    if (t) void saveTicket(t.order, v);
    return v;
  } catch (e) {
    if (offline(e)) { const t = await readTicket(id); if (t?.vouchers) return t.vouchers; }
    throw e;
  }
}
