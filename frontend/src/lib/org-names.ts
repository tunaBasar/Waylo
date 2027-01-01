/** id -> name map from organization lists; the label falls back to a short id when the name is unknown. */
export function orgNameMap(lists: Array<Array<{ id: string; name: string }>>): Record<string, string> {
  const map: Record<string, string> = {};
  for (const list of lists) for (const o of list) map[o.id] = o.name;
  return map;
}

export function orgLabel(map: Record<string, string>, id: string): string {
  return map[id] ?? `${id.slice(0, 8)}...`;
}

/** D136 6 (Okan): once every list has loaded, an id with no name is a company that no longer exists; say so, not the id. */
export const MISSING_ORG_TEXT = 'Silinmiş işletme';
/** w2 (Okan): "Silinmiş işletme (#8f6ac119)", the short id so the rows of one deleted company can be told apart. */
export const deletedOrgText = (id: string) => `${MISSING_ORG_TEXT} (#${id.slice(0, 8)})`;
export function orgLabelLoaded(map: Record<string, string>, id: string, loaded: boolean): string {
  return map[id] ?? (loaded ? deletedOrgText(id) : 'Yükleniyor...');
}
