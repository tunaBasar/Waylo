import { clsx } from 'clsx';

export function cn(...inputs: (string | undefined | null | false)[]) {
  return clsx(inputs);
}

export function formatDate(iso: string | null): string {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul',
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function formatCurrency(amount: number | null, currency = 'TRY', locale = 'tr-TR'): string {
  if (amount == null) return '-';
  return new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).format(amount);
}

export const statusColors: Record<string, string> = {
  SCHEDULED: 'bg-secondary-container text-on-secondary-container',
  CANCELLED: 'bg-error-container text-on-error-container',
  AVAILABLE: 'bg-success-container text-on-success-container',
  RESERVED: 'bg-warning-container text-on-warning-container',
  OCCUPIED: 'bg-tertiary-container text-on-tertiary-container',
  RENTED: 'bg-primary-fixed text-on-primary-fixed-variant',
  MAINTENANCE: 'bg-surface-container-high text-on-surface-variant',
  PENDING: 'bg-warning-container text-on-warning-container',
  CONFIRMED: 'bg-success-container text-on-success-container',
  COMPLETED: 'bg-success-container text-on-success-container',
  FAILED: 'bg-error-container text-on-error-container',
  REFUNDED: 'bg-tertiary-container text-on-tertiary-container',
  SENT: 'bg-success-container text-on-success-container',
  CHECKED_IN: 'bg-secondary-container text-on-secondary-container',
  BOARDING_PASS_ISSUED: 'bg-tertiary-fixed text-on-tertiary-fixed-variant',
  BRONZE: 'bg-warning-container text-on-warning-container',
  SILVER: 'bg-surface-container-high text-on-surface-variant',
  GOLD: 'bg-primary-fixed text-on-primary-fixed-variant',
  PLATINUM: 'bg-secondary-container text-on-secondary-container',
};
