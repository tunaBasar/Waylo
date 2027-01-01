'use client';

import { useEffect, useRef } from 'react';
import { fillCodeBoxes } from '@/lib/email-verification';
import { useT } from '@/lib/i18n-context';

/** D72: six boxes for the e-mailed code. Pasting all 6 digits fills every box; numeric keyboard on phones. */
export default function CodeInput({ value, onChange, disabled, label: labelProp, autoFocusFirst, invalid, errorId, clearOn }: {
  value: string[];
  onChange: (boxes: string[]) => void;
  disabled?: boolean;
  label?: string;
  /** Focus the first box when the page opens. */
  autoFocusFirst?: boolean;
  /** The last try failed: boxes are marked aria-invalid and tied to the error text with errorId. */
  invalid?: boolean;
  errorId?: string;
  /** D144 5: a new value (the failed try's error or a counter) empties the boxes and focuses the first one. */
  clearOn?: unknown;
}) {
  const { t } = useT();
  const label = labelProp ?? t('Doğrulama kodu');
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  useEffect(() => { if (autoFocusFirst) refs.current[0]?.focus(); }, [autoFocusFirst]);
  const changeRef = useRef(onChange);
  useEffect(() => { changeRef.current = onChange; });
  useEffect(() => {
    if (!clearOn) return;
    changeRef.current(Array.from({ length: 6 }, () => ''));
    refs.current[0]?.focus();
  }, [clearOn]);

  function put(index: number, raw: string) {
    // Typing over a filled box: keep only the new digit.
    const old = value[index] ?? '';
    const text = old && raw.length === 2 && raw.startsWith(old) ? raw.slice(1) : raw;
    const { boxes, focus } = fillCodeBoxes(value, index, text);
    onChange(boxes);
    refs.current[focus]?.focus();
  }

  return (
    <div role="group" aria-label={label} className="flex justify-center gap-2">
      {Array.from({ length: 6 }, (_, i) => (
        <input key={i}
          ref={el => { refs.current[i] = el; }}
          value={value[i] ?? ''}
          disabled={disabled}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={6}
          aria-label={t('{label}, {number}. hane', { label, number: i + 1 })}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={invalid && errorId ? errorId : undefined}
          onChange={e => put(i, e.target.value)}
          onPaste={e => { e.preventDefault(); put(i, e.clipboardData.getData('text')); }}
          onKeyDown={e => {
            if (e.key === 'Backspace' && !value[i] && i > 0) refs.current[i - 1]?.focus();
          }}
          className="w-11 h-12 text-center text-xl font-semibold bg-surface-container-low rounded-xl text-on-surface outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50" />
      ))}
    </div>
  );
}
