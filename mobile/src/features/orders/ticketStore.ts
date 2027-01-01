import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { Order, Voucher } from '@/api';
import { ApiError } from '@/api/client';
import { ordersApi } from './api';
import { chunks, stillKept, ticketFor, type SavedTicket } from './savedTicket';

/**
 * y10: saved tickets in the OS keystore (expo-secure-store, like the session tokens), split into small parts. Written
 * each time a paid order of a coming trip is opened (so also right after the payment), read when the network fails,
 * removed at sign-out and 7 days after the trip. The web build keeps nothing (no keystore there).
 */
const INDEX = 'waylo_tickets_index';
const part = (id: string, i: number | 'n') => `waylo_ticket_${id.replace(/[^A-Za-z0-9_-]/g, '')}_${i}`;
const enabled = Platform.OS !== 'web';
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

export async function saveTicket(order: Order, vouchers: Voucher[] | null, nowMs = Date.now()): Promise<void> {
  if (!enabled) return;
  try {
    const prev = vouchers ?? latestVouchers.get(order.id) ?? (await readTicket(order.id, nowMs))?.vouchers ?? null;
    const t = ticketFor(order, prev, nowMs);
    if (!t) { await remove(order.id); return; }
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
