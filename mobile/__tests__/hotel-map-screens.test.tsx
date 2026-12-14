import { Linking } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { HotelLocation } from '../src/components/map/HotelLocation';
import { ResultsMap, type MapHotel } from '../src/components/map/ResultsMap';
import { ViewSwitch } from '../src/components/map/ViewSwitch';

// HOTEL-MAP-CONTRACT 3 and 4 with the react-native-maps stand-in of __mocks__.
const norm = (s: string) => s.replace(/\u00a0/g, ' ');

const hotels: MapHotel[] = [
  { id: 'h1', name: 'Deniz Otel', place: 'Antalya, Türkiye', cover: null, rating: null, nightly: { amount: 3151, currency: 'TRY' }, point: { latitude: 36.88, longitude: 30.7 } },
  { id: 'h2', name: 'Lara Otel', place: 'Antalya, Türkiye', cover: null, rating: null, nightly: null, point: { latitude: 36.85, longitude: 30.8 } },
];

describe('HotelLocation', () => {
  it('renders Konum, one labelled preview button and opens the maps app', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockImplementation(() => Promise.resolve());
    await render(<HotelLocation point={{ latitude: 36.88, longitude: 30.7 }} name="Deniz Otel" address="Lara Cd. 5" city="Antalya" />);
    expect(screen.getByText('Konum')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Otelin konumu: Lara Cd. 5, Antalya. Haritada açın'));
    expect(open).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByLabelText('Haritada açın'));
    expect(open).toHaveBeenCalledTimes(2);
    open.mockRestore();
  });
});

describe('ViewSwitch', () => {
  it('offers Liste and Harita and reports the choice', async () => {
    const onChange = jest.fn();
    await render(<ViewSwitch value="list" onChange={onChange} />);
    expect(screen.getByLabelText('Liste').props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    await fireEvent.press(screen.getByLabelText('Harita'));
    expect(onChange).toHaveBeenCalledWith('map');
  });
});

describe('ResultsMap', () => {
  it('labels price pins, shows the bottom card on a pin and hides it on close', async () => {
    const onOpen = jest.fn();
    const onList = jest.fn();
    await render(<ResultsMap hotels={hotels} onOpen={onOpen} onList={onList} />);
    const pins = screen.getAllByTestId(/^map-pin-/);
    expect(pins.map((p) => norm(p.props.accessibilityLabel))).toEqual(['Deniz Otel, gecelik ₺3.151', 'Lara Otel']);
    expect(screen.queryByTestId('map-card')).toBeNull();
    await fireEvent.press(screen.getByTestId('map-pin-h1'));
    expect(screen.getByTestId('map-card')).toBeTruthy();
    expect(screen.getByText(/Gecelik ₺3.151'den/)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Oteli görün'));
    expect(onOpen).toHaveBeenCalledWith('h1');
    await fireEvent.press(screen.getByLabelText('Kapat'));
    expect(screen.queryByTestId('map-card')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Liste'));
    expect(onList).toHaveBeenCalled();
  });
});
