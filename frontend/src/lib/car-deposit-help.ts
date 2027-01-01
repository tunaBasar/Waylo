/**
 * i6, i2, s2 (01.01.2027): "Araçta hasar ve depozito" in short sentences. Only what CAR-RENTAL-CONTRACT 7 and D134 say and
 * the code does: the company takes the deposit at pickup, Waylo holds none and collects no extra amount, the company
 * records the return with photos and may deduct listed amounts, an objection goes to support and Waylo moves no money.
 * Twin of mobile/src/features/cars/depositHelp.ts, keep both identical below this comment.
 */
export const CAR_DEPOSIT_HELP_PATH = '/yardim/arac-hasar-depozito';
export const CAR_DEPOSIT_HELP_TITLE = 'Araçta hasar ve depozito';
export const CAR_DEPOSIT_HELP_LINK = 'Hasar ve depozito nasıl işler?';

export const CAR_DEPOSIT_HELP: { title: string; body: string[] }[] = [
  { title: 'Depozito nedir?', body: [
    'Depozito, aracı teslim alırken kiralama firmasına bıraktığınız güvence tutarıdır.',
    'Tutarı araç kartında ve siparişinizde görürsünüz.',
  ] },
  { title: 'Depozitoyu kim tutar?', body: [
    'Depozitoyu kiralama firması teslimde alır.',
    'Waylo depozitoyu tutmaz ve ek tutarları tahsil etmez.',
  ] },
  { title: 'Depozito ne zaman geri gelir?', body: [
    'Aracı geri verdiğinizde firma dönüşü kaydeder: kilometre, yakıt, saat ve fotoğraflar.',
    'Depozitoyu firma geri verir. Ne zaman ve nasıl geri verildiğini firma teslimde söyler.',
  ] },
  { title: 'Hasar veya ek tutar olursa', body: [
    'Firma ek kilometre, yakıt, geç teslim, hasar veya temizlik bedellerini depozitodan düşebilir.',
    'Bu tutarları dönüş kaydında ve e-postada kalem kalem görürsünüz.',
    'Teslimde ve dönüşte çekilen fotoğraflar siparişinizde durur.',
  ] },
  { title: 'Bir tutara itiraz etmek', body: [
    'Siparişinizin destek bölümünden "Araç iadesi ve hasar" konusuyla yazın.',
    'Waylo kaydı ve fotoğrafları inceler ve firmayla yazışır. Parayı Waylo hareket ettirmez.',
  ] },
];
