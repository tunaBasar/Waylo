/** y8: the 1.500 TL example as short lines; the full sentence and how it is computed behind "Nasıl hesaplanır?". */
import { hotelMoneySentence, hotelNightExampleText, hotelNightShortLines } from '@/lib/business-money';

export function HotelMoneyLines({ rate, payoutBusinessDays, className }: { rate: number | null | undefined; payoutBusinessDays: number | null | undefined; className?: string }) {
  return (
    <div className={className}>
      {rate != null && (
        <ul className="space-y-0.5" data-testid="money-example">
          {hotelNightShortLines(rate).map(l => <li key={l}>{l}</li>)}
        </ul>
      )}
      <details className="mt-1">
        <summary className="cursor-pointer font-medium text-primary">Nasıl hesaplanır?</summary>
        <p className="mt-1">{hotelMoneySentence(payoutBusinessDays)}</p>
        {rate != null && <p className="mt-1">{hotelNightExampleText(rate)}</p>}
        <p className="mt-1">iyzico: Waylo&apos;nun ödeme kuruluşu. Çekilebilir bakiye: size ait olup henüz bankanıza gönderilmemiş para.</p>
      </details>
    </div>
  );
}
