// o3 (Neslihan): the hotel offer screen names the seller and the taxes inside the total like the order screen does
// (seller: GET /api/hotels/{id}/operator; taxes: the pricing preview the order uses, members only, else left out).
// Web: the quote page (app/(customer)/quotes/[id]).
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { api } from '@/api';
import { defaultSellerFetchers } from '@/features/legal/sellerFacts';
import { sellerWithOperator } from '@/features/legal/sellerName';
import { taxLinesText } from '@/features/format';
import { useT } from '@/i18n/LanguageContext';
import { useTheme } from '@/theme/ThemeContext';

type TaxLine = { type: string; rate?: number; amount: number };

export function QuoteFacts({ hotelId, total, currency, checkIn }: { hotelId: string | null | undefined; total: number; currency: string; checkIn: string }) {
  const { t, locale } = useT();
  const { color, type } = useTheme();
  const [seller, setSeller] = useState<string | null>(null);
  const [taxes, setTaxes] = useState<TaxLine[] | null>(null);
  useEffect(() => {
    if (!hotelId) return;
    let live = true;
    void defaultSellerFetchers.hotel(hotelId).then((h) => { if (live) setSeller(sellerWithOperator(h.name, h.operatorName, t)); }).catch(() => {});
    void api.get<{ organizationId?: string | null }>(`/api/hotels/${encodeURIComponent(hotelId)}`)
      .then((h) => (h.organizationId ? api.post<{ taxLines?: TaxLine[] | null }>('/api/pricing/preview', { vertical: 'HOTEL', supplierOrganizationId: h.organizationId, grossAmount: total, currency, serviceDate: checkIn }) : null))
      .then((r) => { if (live && r?.taxLines?.length) setTaxes(r.taxLines); }).catch(() => {});
    return () => { live = false; };
  }, [hotelId, total, currency, checkIn, t]);
  const muted = [type.bodyMd, { color: color.onSurfaceVariant }];
  return (
    <View>
      {taxes ? <Text style={muted}>{`${t('Vergiler dahil')}: ${taxLinesText(taxes, currency, t, locale)}`}</Text> : null}
      {seller ? <Text style={muted}>{`${t('Satıcı')}: ${seller}`}</Text> : null}
    </View>
  );
}
