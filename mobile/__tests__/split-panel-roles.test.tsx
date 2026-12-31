import { render, screen } from '@testing-library/react-native';
import type { Order, SplitView } from '@/api';
import { SplitPanel } from '@/features/split/SplitPanel';
import { PAY_OTHER_SHARE_TEXT, SPLIT_OUTCOME_TEXT } from '@/features/split/rules';

// PERSONA-FIXES 8.7: the split panel per role.
jest.mock('expo-secure-store', () => ({}));
jest.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' } }) }));
jest.mock('@/features/network/NetworkContext', () => ({ useOnline: () => true }));
jest.mock('@/features/orders/HostedPay', () => ({ HostedPay: () => null }));

const order = { id: 'o1', status: 'PENDING', totalAmount: 300, currency: 'TRY', ownerDisplayName: 'Ayşe', items: [] } as unknown as Order;
const split = (myShareId: string): SplitView => ({
  orderId: 'o1', status: 'OPEN', ownerId: 'owner', ownerDisplayName: 'Ayşe', deadlineAt: new Date(Date.now() + 23 * 3600_000 + 59 * 60_000).toISOString(),
  myShareId, currency: 'TRY', totalAmount: 300,
  shares: [
    { shareId: 's-owner', participantId: 'owner', displayName: 'Ayşe', amount: 100, currency: 'TRY', status: 'ACCEPTED', paidByDisplayName: null, paidAt: null },
    { shareId: 's-me', participantId: 'me', displayName: 'Ahmet', amount: 100, currency: 'TRY', status: 'PAID', paidByDisplayName: 'Ahmet', paidAt: null },
    { shareId: 's-other', participantId: 'x', displayName: 'Zeynep', amount: 100, currency: 'TRY', status: 'ACCEPTED', paidByDisplayName: null, paidAt: null },
  ],
});

test('everyone sees what happens and the time in hours and minutes', async () => {
  await render(<SplitPanel order={order} split={split('s-me')} isOwner={false} onChanged={() => {}} />);
  expect(screen.getByText(SPLIT_OUTCOME_TEXT)).toBeTruthy();
  expect(screen.getByText(/^Kalan süre: 23 sa 5[89] dk$/)).toBeTruthy();
});

test('a participant has no cancel, "Başkasının payını öde" explains who pays', async () => {
  await render(<SplitPanel order={order} split={split('s-me')} isOwner={false} onChanged={() => {}} />);
  expect(screen.queryByText('Bölüşmeyi iptal et')).toBeNull();
  expect(screen.getAllByText('Başkasının payını öde').length).toBeGreaterThan(0);
  expect(screen.getAllByText(PAY_OTHER_SHARE_TEXT).length).toBeGreaterThan(0);
});

test('the owner can cancel', async () => {
  await render(<SplitPanel order={order} split={split('s-owner')} isOwner onChanged={() => {}} />);
  expect(screen.getByText('Bölüşmeyi iptal et')).toBeTruthy();
  expect(screen.getByText('İptal ederseniz sipariş iptal olur ve ödenen paylar iade edilir.')).toBeTruthy();
});
