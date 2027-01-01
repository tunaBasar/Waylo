'use client';

import { useState } from 'react';
import { api } from '@/lib/api';
import { lastNoteAuthor, noteAuthor, reconciliationNotePath, type ReconciliationNote } from '@/lib/reconciliation';

/** D136 4: notes of a finding and a way to close it with a note (who and when are stored). Never touches money. */
export function ReconciliationNoteBox({ id, notes, closed, onSaved, names = {} }: { id: string; notes: ReconciliationNote[]; closed: boolean; onSaved: () => void; names?: Record<string, string> }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [close, setClose] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const author = lastNoteAuthor(notes, names);

  async function save() {
    if (text.trim().length < 3) { setError('Not en az 3 karakter olmalı.'); return; }
    setBusy(true);
    setError('');
    try {
      await api.post(reconciliationNotePath(id), { note: text.trim(), close });
      setText('');
      setOpen(false);
      onSaved();
    } catch {
      setError('Not kaydedilemedi.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-2 space-y-1 text-xs" data-testid="reconciliation-notes">
      {closed && <p className="font-semibold text-on-surface">Kapatıldı{author ? ` · ${author}` : ''}</p>}
      {!closed && author && <p className="text-on-surface-variant">İlgilenen: {author}</p>}
      {notes.map(n => (
        <p key={n.id} className="text-on-surface-variant">
          {new Date(n.createdAt).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' })} · {noteAuthor(n, names)}: {n.note}{n.closes ? ' (kapattı)' : ''}
        </p>
      ))}
      {!open ? (
        <button type="button" onClick={() => setOpen(true)} className="min-h-11 font-medium text-primary underline">{closed ? 'Not ekle' : 'Not yaz ve kapat'}</button>
      ) : (
        <div className="space-y-1">
          <label className="block">
            <span className="sr-only">Not</span>
            <textarea value={text} onChange={e => setText(e.target.value)} maxLength={1000} rows={2}
              className="w-full rounded-lg bg-surface-container-low px-2 py-1 text-sm" placeholder="Ne kontrol ettiniz, ne karar verdiniz?" />
          </label>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={close} onChange={e => setClose(e.target.checked)} /> Bulguyu kapat
          </label>
          {error && <p role="alert" className="text-error">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void save()} className="min-h-11 rounded-lg bg-primary px-3 font-semibold text-on-primary disabled:opacity-50">{busy ? 'Kaydediliyor...' : 'Kaydet'}</button>
            <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-3 underline">Vazgeç</button>
          </div>
        </div>
      )}
    </div>
  );
}
