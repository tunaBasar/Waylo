'use client';

/**
 * Shared building blocks of the partner, admin and işletme başvurusu panels (PHOTO-LED-DESIGN-CONTRACT 8.2).
 * Cards follow the WEB-D101 1.5 hairline: white on the page background, 1 px outline-variant, 12 px radius.
 * Every pressable has hover, pressed (active) and focus-visible states.
 */
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { useState as useBlockedState } from 'react';

export const focusRing =
  'outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface';

// ── Page header ───────────────────────────────────────────────────────────────

export function PageHeader({ title, subtitle, actions, back, level = 1 }: {
  title: string;
  /** a11y round 2 (F12): 2 for a second header on a page that already has its h1 */
  level?: 1 | 2;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** Back link for nested pages. */
  back?: { href: string; label: string };
}) {
  return (
    <div className="space-y-2">
      {back && (
        <Link href={back.href}
          className={cn('-ml-2 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm font-medium text-primary transition-colors hover:bg-primary-container/60 active:bg-primary-container', focusRing)}>
          <span aria-hidden="true" className="material-symbols-outlined text-[20px]">arrow_back</span>
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {level === 2
            ? <h2 className="font-display text-2xl font-bold tracking-tight text-on-surface lg:text-[28px]">{title}</h2>
            : <h1 className="font-display text-2xl font-bold tracking-tight text-on-surface lg:text-[28px]">{title}</h1>}
          {subtitle && <p className="mt-1 max-w-3xl text-sm text-on-surface-variant">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

// ── Cards and sections ────────────────────────────────────────────────────────

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-xl border border-outline-variant bg-surface-container-lowest', className)}>
      {children}
    </div>
  );
}

/** Hairline card with a title (h2) and optional actions. Renders a real <section> labelled by its title. */
export function Section({ title, description, actions, children, className, bodyClassName, id }: {
  title?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  id?: string;
}) {
  const headingId = id ? `${id}-title` : undefined;
  return (
    <section id={id} aria-labelledby={headingId}
      className={cn('rounded-xl border border-outline-variant bg-surface-container-lowest', className)}>
      {(title || actions) && (
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-outline-variant px-4 py-3 lg:px-5">
          <div className="min-w-0">
            {title && <h2 id={headingId} className="text-base font-semibold text-on-surface">{title}</h2>}
            {description && <p className="mt-0.5 text-sm text-on-surface-variant">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
      )}
      <div className={cn('p-4 lg:p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/** A number the page already loads. Tabular figures; no invented values. */
export function StatCard({ label, value, hint, icon, href }: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: string;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-on-surface-variant">{label}</span>
        {icon && <span aria-hidden="true" className="material-symbols-outlined text-[20px] text-primary">{icon}</span>}
      </div>
      <p className="mt-2 font-display text-2xl font-bold tabular-nums text-on-surface">{value}</p>
      {hint && <p className="mt-1 text-xs text-on-surface-variant">{hint}</p>}
    </>
  );
  const base = 'block rounded-xl border border-outline-variant bg-surface-container-lowest p-4 lg:p-5';
  if (href) {
    return (
      <Link href={href} className={cn(base, 'transition-colors hover:border-primary/60 hover:bg-surface-container-low active:bg-surface-container', focusRing)}>
        {body}
      </Link>
    );
  }
  return <div className={base}>{body}</div>;
}

// ── Buttons and fields ────────────────────────────────────────────────────────

export function Button({ children, variant = 'primary', icon, className, blocked, ...rest }:
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    icon?: string;
    /**
     * s3-otobus-firmasi-3 (1): instead of a silent disabled button. While set the button stays clickable; a click names the
     * first missing or wrong field (message) and moves the focus to it (field = element id). Use disabled only while saving.
     */
    blocked?: { message: string; field?: string } | null;
  }) {
  if (blocked) return <BlockedButton blocked={blocked} variant={variant} icon={icon} className={className} {...rest}>{children}</BlockedButton>;
  const styles = {
    primary: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed',
    secondary: 'border border-outline-variant bg-surface-container-lowest text-primary hover:bg-surface-container-low active:bg-surface-container',
    ghost: 'bg-transparent text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface active:bg-surface-container',
    danger: 'bg-error text-on-error hover:bg-error/90 active:bg-error/80',
  }[variant];
  return (
    <button
      {...rest}
      className={cn(
        'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold transition-colors active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50',
        styles,
        focusRing,
        className,
      )}>
      {icon && <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>}
      {children}
    </button>
  );
}

function BlockedButton({ blocked, children, onClick, type, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  blocked: { message: string; field?: string }; variant?: 'primary' | 'secondary' | 'ghost' | 'danger'; icon?: string;
}) {
  const [shown, setShown] = useBlockedState(false);
  void onClick; void type;
  return (
    <span className="inline-flex flex-col items-end gap-1">
      <Button {...rest} type="button" aria-describedby={shown ? 'blocked-reason' : undefined}
        onClick={() => { setShown(true); if (blocked.field) document.getElementById(blocked.field)?.focus(); }}>
        {children}
      </Button>
      {shown && <span id="blocked-reason" role="alert" className="max-w-prose text-right text-sm text-error" data-testid="blocked-reason">{blocked.message}</span>}
    </span>
  );
}

export function Field({ label, hint, error, children }: {
  label: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-on-surface-variant">{label}</span>
      {children}
      {error ? <span className="block text-xs text-error">{error}</span>
        : hint ? <span className="block text-xs text-on-surface-variant">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  'w-full min-h-11 bg-surface-container-lowest text-on-surface placeholder:text-outline px-3 py-2 rounded-[10px] text-sm outline-none border border-outline-variant hover:border-outline focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30 transition-colors disabled:opacity-60';

/** Search and filters in one row; wraps on phones. */
export function Toolbar({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="toolbar" aria-orientation="horizontal"
      className={cn('flex flex-wrap items-end gap-3 rounded-xl border border-outline-variant bg-surface-container-lowest p-3 [&>*]:min-w-[10rem] [&>*]:flex-1 sm:[&>*]:flex-none', className)}>
      {children}
    </div>
  );
}

// ── Status ────────────────────────────────────────────────────────────────────

export type Tone = 'success' | 'warning' | 'error' | 'neutral' | 'info';

const TONE_STYLE: Record<Tone, string> = {
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  error: 'bg-error-container text-on-error-container',
  neutral: 'bg-surface-container-high text-on-surface-variant',
  info: 'bg-primary-container text-on-primary-container',
};

const TONE_ICON: Record<Tone, string> = {
  success: 'check_circle',
  warning: 'schedule',
  error: 'cancel',
  neutral: 'radio_button_unchecked',
  info: 'info',
};

/** Status text with a tone; the icon and the text carry the meaning, never the colour alone. */
/** `wrap`: a long sentence in a chip (outlook lines) may break onto the next line instead of widening a 320 px page. */
export function StatusChip({ tone, children, icon, wrap }: { tone: Tone; children: React.ReactNode; icon?: string | false; wrap?: boolean }) {
  const glyph = icon === false ? null : (icon ?? TONE_ICON[tone]);
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold', wrap ? 'max-w-full whitespace-normal' : 'whitespace-nowrap', TONE_STYLE[tone])}>
      {glyph && <span aria-hidden="true" className="material-symbols-outlined text-[14px]">{glyph}</span>}
      {/* own element, so the text is findable on its own (the icon's ligature text sits next to it) */}
      <span>{children}</span>
    </span>
  );
}

/** Older name of StatusChip; partner pages keep working. */
export function StatusPill({ tone, children }: { tone: 'success' | 'warning' | 'error' | 'neutral'; children: React.ReactNode }) {
  return <StatusChip tone={tone}>{children}</StatusChip>;
}

// ── Empty and loading ─────────────────────────────────────────────────────────

export function EmptyState({ icon, title, description, action, bare }: {
  icon: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
  /** Without the card frame (inside a Section or DataTable). */
  bare?: boolean;
}) {
  const body = (
    <>
      <span aria-hidden="true" className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-primary-container text-on-primary-container">
        <span aria-hidden="true" className="material-symbols-outlined text-[24px]">{icon}</span>
      </span>
      <p className="font-medium text-on-surface">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-sm text-on-surface-variant">{description}</p>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </>
  );
  return bare ? <div className="px-6 py-10 text-center">{body}</div> : <Card className="px-6 py-12 text-center">{body}</Card>;
}

export function LoadingRows({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" role="status" aria-label="Yükleniyor">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-surface-container motion-reduce:animate-none" />
      ))}
    </div>
  );
}

// ── Data table ────────────────────────────────────────────────────────────────

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => React.ReactNode;
  /** Right-aligned, tabular figures (amounts, counts). */
  numeric?: boolean;
  /** Not repeated in the stacked phone card (e.g. the title column, shown as the card heading). */
  primary?: boolean;
  className?: string;
}

/**
 * A table from 768 px, stacked cards with the same fields below. Sticky header, empty slot,
 * row actions in their own column (buttons keep their 44 px height).
 */
export function DataTable<T>({ columns, rows, rowKey, actions, empty, loading, caption, actionsHeader = 'İşlemler' }: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  actions?: (row: T) => React.ReactNode;
  empty?: React.ReactNode;
  loading?: boolean;
  /** Screen-reader caption of the table. */
  caption?: string;
  actionsHeader?: string;
}) {
  if (loading) return <LoadingRows rows={4} />;
  if (rows.length === 0) {
    return <Card>{empty ?? <EmptyState bare icon="inbox" title="Kayıt yok" />}</Card>;
  }
  // One DOM for both layouts (texts appear once, so locators stay unique): a table from 768 px,
  // below it every row is a stacked card whose cells carry their column header as a label.
  return (
    <div className="rounded-xl md:border md:border-outline-variant md:bg-surface-container-lowest">
        <table className="block w-full text-left text-sm md:table">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="sr-only md:not-sr-only md:sticky md:top-16 md:z-10 md:table-header-group md:bg-surface-container-low">
            <tr>
              {columns.map(c => (
                <th key={c.key} scope="col"
                  className={cn('whitespace-nowrap border-b border-outline-variant px-4 py-3 text-xs font-semibold text-on-surface-variant', c.numeric && 'text-right', c.className)}>
                  {c.header}
                </th>
              ))}
              {actions && <th scope="col" className="border-b border-outline-variant px-4 py-3 text-right text-xs font-semibold text-on-surface-variant">{actionsHeader}</th>}
            </tr>
          </thead>
          <tbody className="block space-y-3 md:table-row-group md:space-y-0">
            {rows.map(row => (
              <tr key={rowKey(row)}
                className="block rounded-xl border border-outline-variant bg-surface-container-lowest p-4 transition-colors md:table-row md:rounded-none md:border-0 md:border-b md:bg-transparent md:p-0 md:last:border-b-0 md:hover:bg-surface-container-low/60">
                {columns.map(c => (
                  <td key={c.key}
                    className={cn(
                      'flex items-baseline justify-between gap-4 py-1 text-on-surface md:table-cell md:px-4 md:py-3 md:align-middle',
                      c.primary && 'mb-1 font-semibold md:font-normal',
                      c.numeric && 'tabular-nums md:text-right',
                      c.className,
                    )}>
                    {!c.primary && <span aria-hidden="true" className="shrink-0 text-on-surface-variant md:hidden">{c.header}</span>}
                    <span className={cn('min-w-0', !c.primary && 'text-right md:text-left', c.numeric && 'md:text-right')}>{c.cell(row)}</span>
                  </td>
                ))}
                {actions && (
                  <td className="mt-3 block border-t border-outline-variant pt-3 md:mt-0 md:table-cell md:border-t-0 md:px-4 md:py-2 md:text-right">
                    <div className="flex flex-wrap gap-2 md:justify-end">{actions(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
    </div>
  );
}

// ── Photo band (partner home hotel cards) ─────────────────────────────────────

/** A real approved cover with its credit on the scrim, or a plain teal band when there is none (no stock photo). */
export function CoverBand({ src, alt, credit, className }: {
  src?: string | null;
  alt: string;
  credit?: string | null;
  className?: string;
}) {
  if (!src) return <div aria-hidden="true" className={cn('h-28 bg-primary', className)} />;
  return (
    <div className={cn('relative h-36 overflow-hidden bg-surface-container', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element -- partner uploads come from the media service */}
      <img src={src} alt={alt} loading="lazy" className="h-full w-full object-cover" />
      {credit && (
        <span className="absolute bottom-0 right-0 max-w-full truncate rounded-tl-lg bg-photo-scrim px-2 py-0.5 text-[11px] text-on-photo">
          {credit}
        </span>
      )}
    </div>
  );
}
