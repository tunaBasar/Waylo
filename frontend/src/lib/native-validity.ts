/**
 * z6 (Ece): customer forms use noValidate, so the browser never shows its own English bubble ("Please fill out this
 * field"). On submit, firstInvalid() finds the first field the browser would complain about, gives our own Turkish
 * message (translated by the caller's t) and focuses it. Pure apart from focus().
 */
export const FIELD_REQUIRED = 'Bu alanı doldurun.';
export const FIELD_EMAIL = 'Geçerli bir e-posta adresi yazın.';
export const FIELD_FORMAT = 'Bu alanın biçimi uygun değil.';
export const FIELD_TOO_SHORT = 'Bu alan daha uzun olmalı.';
export const FIELD_RANGE = 'Bu alandaki değer izin verilen aralıkta değil.';

type Validity = Pick<ValidityState, 'valid' | 'valueMissing' | 'typeMismatch' | 'patternMismatch' | 'tooShort' | 'rangeUnderflow' | 'rangeOverflow' | 'badInput'>;

/** The message for one field's validity (null when valid). */
export function validityMessage(v: Validity, type?: string): string | null {
  if (v.valid) return null;
  if (v.valueMissing) return FIELD_REQUIRED;
  if (v.typeMismatch && type === 'email') return FIELD_EMAIL;
  if (v.tooShort) return FIELD_TOO_SHORT;
  if (v.rangeUnderflow || v.rangeOverflow) return FIELD_RANGE;
  return FIELD_FORMAT;
}

type Field = { validity: Validity; type?: string; focus?: () => void; getAttribute?: (n: string) => string | null };

/** First invalid field of a form: its message and the field (focused). Null when the form is valid. */
export function firstInvalid(form: { elements: ArrayLike<unknown> } | null | undefined, t: (s: string) => string = s => s): string | null {
  if (!form) return null;
  for (const el of Array.from(form.elements) as Field[]) {
    if (!el || !el.validity || typeof el.validity.valid !== 'boolean') continue;
    const msg = validityMessage(el.validity, el.type);
    if (msg) {
      el.focus?.();
      return t(msg);
    }
  }
  return null;
}
