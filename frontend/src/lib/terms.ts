/**
 * i3 (01.01.2027): short explanations for words a customer may not know. Shown by the TermHelp button at the first
 * place each word appears on a page. Twin of mobile/src/features/terms/terms.ts, keep both identical.
 */
export type TermKey = 'U-ETDS' | 'Taşıyıcı' | 'Yetki belgesi' | 'MERSİS' | 'PNR' | 'Hesabı bölüştür' | 'Konaklama vergisi';

export const TERM_TEXT: Record<TermKey, string> = {
  'U-ETDS': 'U-ETDS, Ulaştırma Bakanlığının yolcu listesi sistemidir. Otobüs firması yolcu adını ve kimlik numarasını yasa gereği buraya bildirir.',
  'Taşıyıcı': 'Taşıyıcı, yolculuğu yapan otobüs firmasıdır. Waylo bileti satar, yolculuğu firma yapar.',
  'Yetki belgesi': 'Yetki belgesi, firmaya yolcu taşıma izni veren resmî belgedir. D1 bu izin türünün adıdır.',
  'MERSİS': 'MERSİS numarası, şirketin resmî kayıt numarasıdır. Şirketi bu numarayla devlet kayıtlarında bulabilirsiniz.',
  'PNR': 'PNR, rezervasyon kodunuzdur. Firmaya veya havayoluna bu kodu söylemeniz yeterlidir.',
  'Hesabı bölüştür': 'Hesabı bölüştür, tutarı yol arkadaşlarınızla paylaşmanızı sağlar. Herkes kendi payını kendi kartıyla öder.',
  'Konaklama vergisi': 'Konaklama vergisi, otel gecelerinden alınan yasal vergidir. Fiyata dahildir, ayrıca ödemezsiniz.',
};
