'use client';

/**
 * Single-choice filter chips for the admin lists (PHOTO-LED-DESIGN-CONTRACT 8.2 Toolbar). Each chip is a toggle
 * button with aria-pressed, 44 px tall, with hover, pressed and focus-visible states.
 */
import { focusRing } from '@/components/panel';
import { cn } from '@/lib/utils';

export const chipClass = (active: boolean) => cn(
  'inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full px-4 text-xs font-semibold transition-colors active:scale-[0.97] motion-reduce:active:scale-100',
  active ? 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-pressed'
    : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface active:bg-surface-container-highest',
  focusRing,
);

export function FilterChips<K extends string>({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<{ key: K; label: string }>;
  value: K;
  onChange: (key: K) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      {options.map(o => (
        <button key={o.key} type="button" aria-pressed={value === o.key} onClick={() => onChange(o.key)} className={chipClass(value === o.key)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
