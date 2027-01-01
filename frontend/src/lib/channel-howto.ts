/**
 * "Nasıl bağlanır" of the channel page (feedback s6 item 9), from docs/CHANNEL-API.md: address, header, two examples,
 * limits. The test call is GET /hotels, which only reads the key's hotels.
 */
export const CHANNEL_BASE_PATH = '/api/channel/v1';

export function channelExamples(base: string): { title: string; command: string }[] {
  const b = `${base.replace(/\/$/, '')}${CHANNEL_BASE_PATH}`;
  return [
    { title: 'Otelleriniz ve oda tipleri', command: `curl -H "X-Api-Key: ANAHTARINIZ" "${b}/hotels"` },
    { title: 'Müsaitlik (en fazla 366 gün)', command: `curl -H "X-Api-Key: ANAHTARINIZ" "${b}/hotels/OTEL_ID/availability?from=2027-03-01&to=2027-03-31"` },
    { title: 'Fiyat yazma (en fazla 500 satır, hepsi ya da hiçbiri)', command: `curl -X PUT -H "X-Api-Key: ANAHTARINIZ" -H "Content-Type: application/json" "${b}/hotels/OTEL_ID/rates" -d '{"items":[{"roomTypeId":"ODA_TIPI_ID","ratePlanId":"FIYAT_PLANI_ID","date":"2027-03-01","occupancy":2,"amount":4000,"currency":"TRY"}]}'` },
  ];
}

export const CHANNEL_LIMITS = [
  'Anahtarı her istekte X-Api-Key başlığıyla gönderin. Anahtar yalnız oluşturulduğunda bir kez gösterilir.',
  'Anahtar yalnız kendi işletmenizin otellerine ve verilen izinlere erişir.',
  'Dakikada en fazla 120 istek; aşılırsa 429 ve Retry-After (saniye) döner.',
  'Rezervasyonlarda misafirin kişisel bilgisi gönderilmez.',
  // s1 item 10, s6 item 3: say what does not exist, so nobody searches for it
  'Takvim adresi (iCal) ve dosyayla (CSV) toplu yükleme şu an yok: müsaitlik ve fiyat bu anahtarla, toplu fiyat ve tarih aralığı kartıyla yazılır.',
];

/** Result line of "Bağlantıyı dene". */
export function testCallText(status: number, hotels: number | null, code: string | null): string {
  if (status === 200) return `Bağlantı çalışıyor: anahtar ${hotels ?? 0} otel görüyor.`;
  if (status === 401) return 'Anahtar geçersiz veya iptal edilmiş.';
  if (status === 403) return 'Anahtarın bu çağrı için izni yok.';
  if (status === 429) return 'Çok fazla istek, biraz sonra tekrar deneyin.';
  return `Bağlantı kurulamadı (${status}${code ? `, ${code}` : ''}).`;
}
