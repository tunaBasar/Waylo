'use client';

import { fuelLabel } from '@/lib/car-return';

/** Fuel in eighths, one 44 px button per step (return screen and "Teslim bilgileri"). */
export function FuelSteps({ value, onChange, label, id }: { value: number | null; onChange: (n: number) => void; label: string; id: string }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-medium text-on-surface-variant" id={id}>{label}</legend>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-labelledby={id}>
        {Array.from({ length: 9 }, (_, i) => (
          <button key={i} type="button" role="radio" aria-checked={value === i} onClick={() => onChange(i)}
            className={`min-h-11 min-w-11 rounded-xl px-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary ${value === i
              ? 'bg-primary text-on-primary active:bg-primary-pressed'
              : 'border border-outline-variant text-on-surface hover:bg-surface-container-low active:bg-surface-container'}`}>
            {fuelLabel(i)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
