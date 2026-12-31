/** Room cards keep one order however the server lists them: name (Turkish collation), then creation, then id. */
export function sortRoomTypes<T extends { id: string; name: string; createdAt?: string | null }>(list: readonly T[]): T[] {
  return [...list].sort((a, b) =>
    a.name.localeCompare(b.name, 'tr') || (a.createdAt ?? '').localeCompare(b.createdAt ?? '') || a.id.localeCompare(b.id));
}
