/** Bus passenger privacy notice (BUS-COMPLIANCE-CONTRACT.md section 3.2), same text as the web page. */
import { StyleSheet, Text } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { TermHelp } from '@/components/TermHelp';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { useT } from '@/i18n/LanguageContext';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'Hangi bilgiler alınır',
    body: 'Her yolcu için ad, soyad, cinsiyet, doğum tarihi, koltuk numarası, T.C. kimlik numarası (yabancı uyruklu yolcular için pasaport numarası ve uyruk) ve isteğe bağlı engelli yolcu bilgisi; kalkış günü 18 yaşından küçük yolcular için velinin adı soyadı ve telefonu; biletleme için iletişim telefonu ve e-posta adresi.',
  },
  {
    title: 'Neden ve kime aktarılır',
    body: 'Bilgiler biletin düzenlenmesi ve yolculuğun yapılması için seferi yapan otobüs firmasına aktarılır. Firma, Karayolu Taşıma Yönetmeliği gereği yolcu listesini Ulaştırma ve Altyapı Bakanlığı\'nın U-ETDS sistemine bildirmekle yükümlüdür. Bilgiler bu amaçlar dışında kullanılmaz ve pazarlama amacıyla paylaşılmaz.',
  },
  {
    title: 'Ne kadar saklanır',
    body: 'Bilgiler, taşımacının ve acentenin yasal saklama yükümlülüğü süresince saklanır, süre dolunca silinir veya anonim hale getirilir. Kimlik numaraları müşteri ve personel ekranlarında maskeli gösterilir; tam hali yalnız seferi yapan firmanın yolcu listesinde görünür.',
  },
  {
    title: 'Haklarınız',
    body: 'KVKK madde 11 kapsamında verilerinize erişme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme haklarına sahipsiniz. Taleplerinizi destek ekranından iletebilirsiniz.',
  },
];

export default function BusPrivacy() {
  const s = useStyles(makeStyles);
  const { lang } = useT();
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yolcu aydınlatma metni' }} />
      {/* DECISIONS-3112 9: the notice stays Turkish, English readers get this one line */}
      {lang === 'en' ? <Text style={s.body}>This notice is available in Turkish only. The Turkish text is binding.</Text> : null}
      <Text style={s.body}>
        Otobüs bileti satın alırken girdiğiniz yolcu bilgileri 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında aşağıdaki amaçlarla işlenir.
      </Text>
      {SECTIONS.map((x) => (
        <Text key={x.title} style={s.body}>
          <Text {...subHeading} style={s.title}>{`${x.title}\n`}</Text>
          {x.body}
        </Text>
      ))}
      <TermHelp term="U-ETDS" showWord />
    </Screen>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  title: { ...type.titleMd, color: color.onSurface },
  body: { ...type.bodyMd, color: color.onSurface, marginBottom: space.md },
});
