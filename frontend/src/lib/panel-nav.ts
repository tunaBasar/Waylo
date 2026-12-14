/**
 * Panel rail grouping (PHOTO-LED-DESIGN-CONTRACT 8.1). Pure: no imports, so node:test can load it directly.
 *
 * Links without a group come first (the partner's product links), then the named groups in `order`,
 * then any group not named in `order` in the order it first appears. A group with no link is dropped.
 */
export interface GroupableNavItem {
  href: string;
  group?: string;
}

export interface NavGroup<T extends GroupableNavItem> {
  /** Null for the leading, unnamed group. */
  label: string | null;
  items: T[];
}

export function groupNav<T extends GroupableNavItem>(items: readonly T[], order: readonly string[] = []): NavGroup<T>[] {
  const ungrouped: T[] = [];
  const byLabel = new Map<string, T[]>();
  const seen: string[] = [];
  for (const item of items) {
    const label = item.group?.trim();
    if (!label) { ungrouped.push(item); continue; }
    if (!byLabel.has(label)) { byLabel.set(label, []); seen.push(label); }
    byLabel.get(label)!.push(item);
  }
  const labels = [...order.filter(l => byLabel.has(l)), ...seen.filter(l => !order.includes(l))];
  const groups: NavGroup<T>[] = [];
  if (ungrouped.length > 0) groups.push({ label: null, items: ungrouped });
  for (const label of labels) groups.push({ label, items: byLabel.get(label)! });
  return groups;
}

/** Active rule of the rail: exact items match only their own path, others also their sub-paths. */
export function isNavActive(pathname: string, item: { href: string; exact?: boolean }): boolean {
  return item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);
}
