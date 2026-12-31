/** Flight passenger privacy notice (DUFFEL-ADAPTER-CONTRACT.md section 5), same text as the web page /ucus/yolcu-aydinlatma. */
import { StyleSheet, Text } from 'react-native';
import { subHeading } from '@/components/a11y';
import { Stack } from 'expo-router';
import { Screen } from '@/components/ui';
import { space } from '@/theme/theme';
import type { Theme } from '@/theme/theme';
import { useStyles } from '@/theme/ThemeContext';
import { KVKK_TRANSFER_TEXT } from '@/features/flights/duffel';

const SECTIONS: { title: string; body: string }[] = [
  {
    title: 'Hangi bilgiler alınır',
    body: 'Her yolcu için ad ve soyad, doğum tarihi, cinsiyet (unvan), iletişim için e-posta adresi ve telefon numarası. Bilet yurt dışı uçuş için pasaport istiyorsa ayrıca pasaport numarası, pasaportu veren ülke ve son geçerlilik tarihi alınır.',
  },
  {
    title: 'Neden işlenir',
    body: 'Bilgiler yalnız biletin düzenlenmesi (biletleme) amacıyla işlenir. Pazarlama amacıyla kullanılmaz ve paylaşılmaz. İşleme, bir sözleşmenin kurulması veya ifasıyla doğrudan ilgili olması nedeniyle KVKK madde 5/2-c uyarınca yapılır.',
  },
  {
    title: 'Kime aktarılır',
    body: `${KVKK_TRANSFER_TEXT} Bu aktarım yurt dışına yapılan bir aktarımdır ve KVKK madde 9 hükümlerine uygun olarak gerçekleştirilir. Rezervasyonunuz havayolunun ücret kurallarına ve Taşıma Koşullarına tabidir, check-in işlemini havayolunun sitesinden yaparsınız.`,
  },
  {
    title: 'Haklarınız',
    body: 'KVKK madde 11 kapsamında verilerinize erişme, düzeltilmesini veya silinmesini isteme ve işlemeye itiraz etme haklarına sahipsiniz. Taleplerinizi destek ekranından iletebilirsiniz.',
  },
];

export default function FlightPrivacy() {
  const s = useStyles(makeStyles);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Yolcu aydınlatma metni' }} />
      <Text style={s.body}>
        Waylo üzerinden uçak bileti satın alırken girdiğiniz yolcu bilgileri, veri sorumlusu Waylo tarafından 6698 sayılı Kişisel Verilerin Korunması Kanunu (KVKK) kapsamında aşağıdaki amaçlarla işlenir.
      </Text>
      {SECTIONS.map((x) => (
        <Text key={x.title} style={s.body}>
          <Text {...subHeading} style={s.title}>{`${x.title}\n`}</Text>
          {x.body}
        </Text>
      ))}
    </Screen>
  );
}

const makeStyles = ({ color, type }: Theme) => StyleSheet.create({
  title: { ...type.titleMd, color: color.onSurface },
  body: { ...type.bodyMd, color: color.onSurface, marginBottom: space.md },
});
