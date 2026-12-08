import { taxLinesText } from '@/features/format';

describe('order tax lines text', () => {
  it('lists the lines with Turkish money format', () => {
    expect(taxLinesText([{ type: 'KDV', amount: 1000 }, { type: 'KONAKLAMA_VERGISI', amount: 100 }])).toBe('KDV 1.000,00 TL · Konaklama vergisi 100,00 TL');
  });
  it('is empty without lines', () => {
    expect(taxLinesText([])).toBe('');
    expect(taxLinesText(null)).toBe('');
    expect(taxLinesText(undefined)).toBe('');
  });
});
