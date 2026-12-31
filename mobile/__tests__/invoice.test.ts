import { readFileSync } from 'fs';
import { join } from 'path';
import { INVOICE_EMPTY_COMPANY, invoiceErrorField, invoiceLines, isValidInvoiceTaxNumber, runInvoiceGate, validateInvoice } from '@/features/orders/invoice';
import { ensureInvoiceSaved, invoicePending, setInvoiceGate } from '@/features/orders/invoiceGate';

describe('company invoice (DECISIONS-3112 7.1)', () => {
  it('company 10 digits and sole trader 11 digits, both with checksum', () => {
    expect(isValidInvoiceTaxNumber('1234567890')).toBe(true);
    expect(isValidInvoiceTaxNumber('123 456 7890')).toBe(true);
    expect(isValidInvoiceTaxNumber('1234567891')).toBe(false);
    expect(isValidInvoiceTaxNumber('10000000146')).toBe(true);
    expect(isValidInvoiceTaxNumber('10000000147')).toBe(false);
    expect(isValidInvoiceTaxNumber('123456789')).toBe(false);
  });

  it('validates and normalizes the form', () => {
    const ok = validateInvoice({ title: ' Örnek  A.Ş. ', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda Cad. 1', email: 'A@B.co' });
    expect(ok.values).toEqual({ title: 'Örnek A.Ş.', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda Cad. 1', email: 'a@b.co' });
    const bad = validateInvoice({ title: '', taxOffice: '', taxNumber: '1', address: '', email: '' });
    expect(bad.values).toBeNull();
    expect(Object.keys(bad.errors).sort()).toEqual(['address', 'email', 'taxNumber', 'taxOffice', 'title']);
  });

  it('lines and server field mapping', () => {
    expect(invoiceLines({ orderId: 'o', kind: 'PERSONAL', title: null, taxOffice: null, taxNumber: null, address: null, email: null, locked: true })).toEqual([]);
    expect(invoiceErrorField({ field: 'email' })).toBe('email');
    expect(invoiceErrorField({})).toBeNull();
  });

  it('stays the twin of the web helper (same code below the header comment)', () => {
    const body = (p: string) => readFileSync(p, 'utf8').replace(/^\/\*\*[\s\S]*?\*\/\n/, '');
    const web = join(__dirname, '../../frontend/src/lib/invoice.ts');
    const app = join(__dirname, '../src/features/orders/invoice.ts');
    expect(body(app)).toBe(body(web));
  });
});

describe('pay gate (DECISIONS-3112 7.1)', () => {
  const VALID = { title: 'Örnek A.Ş.', taxOffice: 'Kadıköy', taxNumber: '1234567890', address: 'Moda Cad. 1', email: 'a@b.co' };
  const EMPTY = { title: '', taxOffice: '', taxNumber: '', address: '', email: '' };
  const noErr = () => ({ message: null, field: null });

  it('unsaved and valid: saves, then the payment may start', async () => {
    const put = jest.fn(async () => undefined);
    await expect(runInvoiceGate({ kind: 'COMPANY', storedKind: 'PERSONAL', saved: false, form: VALID, saveNext: true }, put, noErr)).resolves.toEqual({ ok: true });
    expect(put).toHaveBeenCalledWith(expect.objectContaining({ kind: 'COMPANY', taxNumber: '1234567890' }));
  });

  it('unsaved and wrong tax number: stops, field error, nothing sent', async () => {
    const put = jest.fn(async () => undefined);
    const out = await runInvoiceGate({ kind: 'COMPANY', storedKind: 'PERSONAL', saved: false, form: { ...VALID, taxNumber: '1234567891' }, saveNext: true }, put, noErr);
    expect(out.ok).toBe(false);
    expect(out.ok ? null : out.errors.taxNumber).toBeTruthy();
    expect(put).not.toHaveBeenCalled();
  });

  it('saved, Bireysel and empty Kurumsal', async () => {
    const put = jest.fn(async () => undefined);
    await expect(runInvoiceGate({ kind: 'COMPANY', storedKind: 'COMPANY', saved: true, form: VALID, saveNext: true }, put, noErr)).resolves.toEqual({ ok: true });
    await expect(runInvoiceGate({ kind: 'PERSONAL', storedKind: 'PERSONAL', saved: false, form: EMPTY, saveNext: true }, put, noErr)).resolves.toEqual({ ok: true });
    expect(put).not.toHaveBeenCalled();
    await expect(runInvoiceGate({ kind: 'COMPANY', storedKind: null, saved: false, form: EMPTY, saveNext: true }, put, noErr))
      .resolves.toEqual({ ok: false, message: INVOICE_EMPTY_COMPANY, errors: {} });
  });

  it('the gate store: no block passes, a failing block stops, pending is reported', async () => {
    expect(await ensureInvoiceSaved('o1')).toBe(true);
    setInvoiceGate('o1', { pending: true, run: async () => false });
    expect(invoicePending('o1')).toBe(true);
    expect(await ensureInvoiceSaved('o1')).toBe(false);
    setInvoiceGate('o1', null);
    expect(await ensureInvoiceSaved('o1')).toBe(true);
  });

  it('the gate store stays the twin of the web one', () => {
    const body = (p: string) => readFileSync(p, 'utf8').replace(/^'use client';\n\n/, '').replace(/\/\*\*[\s\S]*?\*\/\n/, '');
    expect(body(join(__dirname, '../src/features/orders/invoiceGate.ts'))).toBe(body(join(__dirname, '../../frontend/src/lib/invoice-gate.ts')));
  });
});
