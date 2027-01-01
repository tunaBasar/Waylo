import { fireEvent, render, screen } from '@testing-library/react-native';
import { ErrorScreen } from '../src/features/ErrorScreen';

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace }) }));

// The app's ErrorBoundary (app/_layout.tsx): a screen that threw shows Turkish words and the ways back.
describe('ErrorScreen', () => {
  it('a thrown error: Turkish title, Tekrar dene calls retry, Ana sayfa and Seyahatlerim lead away, an error code', async () => {
    const retry = jest.fn(async () => undefined);
    await render(<ErrorScreen error={new Error('boom on purpose')} retry={retry} />);
    expect(screen.getByText('Bu ekran açılamadı.')).toBeTruthy();
    expect(screen.queryByText(/Something went wrong/)).toBeNull();
    fireEvent.press(screen.getByText('Tekrar dene'));
    expect(retry).toHaveBeenCalled();
    fireEvent.press(screen.getByText('Seyahatlerim'));
    expect(mockReplace).toHaveBeenCalledWith('/orders');
    fireEvent.press(screen.getByText('Ana sayfa'));
    expect(mockReplace).toHaveBeenCalledWith('/hotels');
    expect(screen.getByText(/^Hata kodu: W-[0-9A-F]{8}$/)).toBeTruthy();
  });
});
