'use client';

import { useT } from '@/lib/i18n-context';

import { KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { MAX_PLACE_ROWS, PLACE_DEBOUNCE_MS, pickExact } from '@/lib/places';
import type { PlaceFetcher, PlaceOption } from '@/lib/places';
import { SEARCH_FIELD, SEARCH_LABEL } from '@/components/search/SearchFold';

interface Props {
  label: string;
  text: string;
  onTextChange: (text: string) => void;
  /** Called with the chosen option, or null as soon as the text no longer matches a selection. */
  onSelect: (option: PlaceOption | null) => void;
  fetchOptions: PlaceFetcher;
  placeholder?: string;
  error?: string | null;
  inputClassName?: string;
  labelClassName?: string;
  /** i4-cift: shown on focus or click while the field is empty (last searches, popular cities); none: nothing opens. */
  suggestions?: PlaceOption[];
}

// one field look for every search form (components/search/SearchFold.tsx)
const DEFAULT_INPUT = SEARCH_FIELD;
const DEFAULT_LABEL = SEARCH_LABEL;

export function PlaceTypeahead({ label, text, onTextChange, onSelect, fetchOptions, placeholder, error, inputClassName, labelClassName, suggestions }: Props) {
  const { t } = useT();
  const uid = useId();
  const listId = `${uid}-list`;
  const [options, setOptions] = useState<PlaceOption[]>([]);
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error' | 'done'>('idle');
  const [active, setActive] = useState(-1);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const seq = useRef(0);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  function load(query: string) {
    const mine = ++seq.current;
    fetchOptions(query).then(list => {
      if (mine !== seq.current) return;
      const rows = list.slice(0, MAX_PLACE_ROWS);
      setOptions(rows);
      setActive(-1);
      setStatus('done');
      const exact = pickExact(query, list);
      if (exact) onSelect(exact);
    }).catch(() => {
      if (mine !== seq.current) return;
      setOptions([]);
      setStatus('error');
    });
  }

  function change(value: string) {
    onTextChange(value);
    onSelect(null);
    if (timer.current) clearTimeout(timer.current);
    if (!value.trim()) { seq.current++; setOpen(false); setStatus('idle'); setOptions([]); return; }
    setOpen(true);
    setStatus('loading');
    timer.current = setTimeout(() => load(value), PLACE_DEBOUNCE_MS);
  }

  function choose(option: PlaceOption) {
    if (timer.current) clearTimeout(timer.current);
    seq.current++;
    onTextChange(option.label);
    onSelect(option);
    setOpen(false);
    setStatus('idle');
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open && !text.trim()) { suggest(); return; }
      if (!open) { if (text.trim()) { setOpen(true); if (status === 'idle') { setStatus('loading'); load(text); } } return; }
      if (options.length) setActive(a => (a + 1) % options.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (open && options.length) setActive(a => (a <= 0 ? options.length - 1 : a - 1));
    } else if (e.key === 'Enter') {
      if (open && active >= 0 && options[active]) { e.preventDefault(); choose(options[active]); }
    } else if (e.key === 'Escape') {
      if (open) { e.preventDefault(); setOpen(false); }
    }
  }

  // i4-cift: an empty field shows the suggestions on focus, click or arrow down, a typed text the search results
  function suggest() {
    if (text.trim()) {
      // a filled box (from the last search) shows its matches on click too, not only after typing
      setOpen(true);
      if (status === 'idle') { setStatus('loading'); load(text); }
      return;
    }
    if (!suggestions?.length) return;
    seq.current++;
    setOptions(suggestions); // z5: the whole list (it scrolls), e.g. every place with a hotel on sale
    setActive(-1);
    setStatus('done');
    setOpen(true);
  }

  const inputId = `${uid}-input`;
  const showList = open && (text.trim().length > 0 || options.length > 0);
  return (
    <div className="relative">
      <label htmlFor={inputId} className={labelClassName ?? DEFAULT_LABEL}>{label}</label>
      <input
        id={inputId}
        type="text"
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={showList}
        aria-controls={listId}
        aria-activedescendant={showList && active >= 0 ? `${uid}-opt-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${uid}-err` : undefined}
        value={text}
        placeholder={placeholder}
        onChange={e => change(e.target.value)}
        onKeyDown={onKeyDown}
        onFocus={suggest}
        onClick={() => { if (!open) suggest(); }}
        onBlur={() => setOpen(false)}
        className={inputClassName ?? DEFAULT_INPUT}
      />
      <ul id={listId} role="listbox" aria-label={label} hidden={!showList}
        className="absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-auto rounded-lg bg-surface-container-lowest py-1 text-sm shadow-lg">
        {options.map((o, i) => (
          <li key={o.key} id={`${uid}-opt-${i}`} role="option" aria-selected={i === active}
            onMouseDown={e => e.preventDefault()} onClick={() => choose(o)} onMouseEnter={() => setActive(i)}
            className={`cursor-pointer px-3 py-2 text-on-surface ${i === active ? 'bg-surface-container-high' : ''}`}>
            {o.label}
          </li>
        ))}
        {status === 'loading' && <li role="presentation" className="px-3 py-2 text-on-surface-variant">{t('Aranıyor...')}</li>}
        {status === 'error' && <li role="presentation" className="px-3 py-2 text-error">{t('Liste yüklenemedi')}</li>}
        {status === 'done' && options.length === 0 && <li role="presentation" className="px-3 py-2 text-on-surface-variant">{t('Sonuç yok')}</li>}
      </ul>
      {error && <p id={`${uid}-err`} className="mt-1 text-xs text-error">{error}</p>}
    </div>
  );
}

/** Swap button placed between two place fields. */
export function SwapPlacesButton({ onClick }: { onClick: () => void }) {
  const { t } = useT();
  return (
    <button type="button" onClick={onClick} aria-label={t('Yerleri değiştir')} title={t('Yerleri değiştir')}
      className="flex h-11 w-11 items-center justify-center self-end rounded-lg bg-surface-container text-primary">
      <span className="material-symbols-outlined text-[20px]" aria-hidden="true">swap_horiz</span>
    </button>
  );
}