import { useState } from 'react';
import { Text } from 'react-native';
import { ApiError } from '@/api';
import { reviewsApi, reviewErrorMessage, reviewWhenHint, validateReview, MAX_REVIEW_TEXT, type ReviewableItem } from '@/features/reviews/api';
import { useAsync } from '@/features/useAsync';
import { AsyncView, Button, ErrorBanner, Field } from '@/components/ui';
import { Hint, Section, StackScreen, useAccountStyles } from '@/features/account/AccountUi';
import { StarPicker } from '@/components/StarPicker';
import { useT } from '@/i18n/LanguageContext';

function ReviewForm({ item, onDone }: { item: ReviewableItem; onDone: () => void }) {
  const accountStyles = useAccountStyles();
  const { t } = useT();
  const [score, setScore] = useState(0);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit() {
    const err = validateReview(score, text, t);
    if (err) { setError(err); return; }
    setBusy(true); setError(null);
    try { await reviewsApi.create(item.orderItemId, score, text); onDone(); }
    catch (e) { setError(e instanceof ApiError ? reviewErrorMessage(e, t) : t('Yorum gönderilemedi')); }
    finally { setBusy(false); }
  }
  return (
    <Section>
      <Text style={accountStyles.strong}>{item.hotelName}</Text>
      <Hint>{item.description}</Hint>
      <StarPicker value={score} onChange={setScore} />
      <Field label={t('Yorumunuz (isteğe bağlı)')} value={text} onChangeText={setText} multiline maxLength={MAX_REVIEW_TEXT} autoCapitalize="sentences" />
      <ErrorBanner message={error} />
      <Button title={busy ? t('Gönderiliyor...') : t('Yorumu gönder')} disabled={busy} onPress={submit} />
    </Section>
  );
}

export default function Reviews() {
  const { t } = useT();
  const state = useAsync(() => reviewsApi.reviewable(), []);
  return (
    <StackScreen title={t('Yorumlar')}>
      <Hint>{reviewWhenHint(t)}</Hint>
      <AsyncView<ReviewableItem[]> state={state} isEmpty={(d) => d.length === 0} emptyText={t('Yorum yazılacak konaklama yok.')}>
        {(list) => list.map((i) => <ReviewForm key={i.orderItemId} item={i} onDone={state.reload} />)}
      </AsyncView>
    </StackScreen>
  );
}
