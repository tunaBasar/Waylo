'use client';

/**
 * Partner page building blocks. They moved to `components/panel` (PHOTO-LED-DESIGN-CONTRACT 8.2) so the admin and
 * işletme başvurusu pages share them; this module re-exports them so existing call sites keep working.
 */
import { EmptyState } from '@/components/panel';

export {
  Button,
  Card,
  DataTable,
  EmptyState,
  Field,
  LoadingRows,
  PageHeader,
  Section,
  StatCard,
  StatusChip,
  StatusPill,
  Toolbar,
  focusRing,
  inputClass,
} from '@/components/panel';
export type { Column, Tone } from '@/components/panel';

/** Shown by pages that need a selected hotel when the user has none yet. */
export function NeedsHotel() {
  return (
    <EmptyState
      icon="domain_add"
      title="Önce bir otel seçin"
      description="Bu sayfa seçili otel için çalışır. Üst kısımdan bir otel seçin veya İşletmeler sayfasından otel ekleyin."
    />
  );
}
