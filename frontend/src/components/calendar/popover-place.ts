/**
 * Where a calendar popover goes (i4-cift 01.01.2027: at 412 px the "Çıkış" calendar ran out of the window on the right and
 * Friday to Sunday could not be tapped). Pure: offsets relative to the field's top-left corner so the panel lies inside the
 * window, above the fixed bottom bar: shifted left or right, below the field, or above it when there is more room there.
 */
export interface Box { left: number; top: number; width: number; height: number }

export function placePopover(field: Box, panel: { width: number; height: number }, view: { width: number; height: number },
                             bottomInset = 0, margin = 8, gap = 8): { left: number; top: number; above: boolean } {
  const maxLeft = view.width - margin - panel.width;
  const abs = Math.max(margin, Math.min(field.left, maxLeft));
  const below = view.height - bottomInset - (field.top + field.height) - gap - margin;
  const aboveRoom = field.top - gap - margin;
  const above = below < panel.height && aboveRoom > below;
  return { left: Math.round(abs - field.left), top: above ? -(panel.height + gap) : field.height + gap, above };
}

/** Height of fixed bars at the bottom of the window (marked data-bottom-bar) that a popover must not go under. */
export function bottomBarInset(doc: Document, viewHeight: number): number {
  let inset = 0;
  doc.querySelectorAll<HTMLElement>('[data-bottom-bar]').forEach(el => {
    const r = el.getBoundingClientRect();
    if (r.height > 0 && r.bottom >= viewHeight - 1) inset = Math.max(inset, viewHeight - r.top);
  });
  return inset;
}
