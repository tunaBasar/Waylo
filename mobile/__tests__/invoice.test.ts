import { readFileSync } from 'fs';
import { join } from 'path';
import { invoiceErrorField, invoiceLines, isValidInvoiceTaxNumber, validateInvoice } from '@/features/orders/invoice';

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
