/**
 * Admin lists with pages on the server (hog 01.01.2027): GET <path>&page=&size= answers the rows of one page and the total
 * in X-Total-Count (the old callers without page keep the full list).
 */
import { api } from './api';

export const ADMIN_PAGE_SIZE = 50;

export async function adminPage<T>(path: string, page: number, size = ADMIN_PAGE_SIZE): Promise<{ items: T[]; total: number }> {
  const sep = path.includes('?') ? '&' : '?';
  const { body, total } = await api.getWithTotal<T>(`${path}${sep}page=${page}&size=${size}`);
  const items = body?.data ?? [];
  return { items, total: total ?? items.length };
}

/** "120 belgenin 50 tanesi gösteriliyor" or "12 belge"; more = a next page exists. */
export function pageCount(shown: number, total: number, noun: string): { text: string; more: boolean } {
  const GENITIVE: Record<string, string> = { sefer: 'seferin', bilet: 'biletin', belge: 'belgenin', 'işletme': 'işletmenin', kiralama: 'kiralamanın', bildirim: 'bildirimin', talep: 'talebin', 'vaka': 'vakanın' };
  const of = GENITIVE[noun] ?? `${noun}in`;
  return { text: shown < total ? `${total} ${of} ${shown} tanesi gösteriliyor` : `${total} ${noun}`, more: shown < total };
}
