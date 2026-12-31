import { fireEvent, render, screen } from '@testing-library/react-native';
import { OPTIONAL_DATE_EMPTY, OptionalDateField } from '@/components/OptionalDateField';

// PERSONA-FIXES 8.5: the licence dates start empty; a value exists only after the person confirmed it.
const mockPicker = jest.fn();
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: (p: unknown) => { mockPicker(p); return null; },
}));

type PickerProps = { value: Date; onChange: (e: { type: string }, d?: Date) => void };
const lastPicker = () => mockPicker.mock.calls[mockPicker.mock.calls.length - 1][0] as PickerProps;
const start = new Date(1997, 0, 7);

beforeEach(() => mockPicker.mockClear());

test('starts empty with "Seçin"', async () => {
  await render(<OptionalDateField label="Doğum tarihi" value={null} start={start} onChange={jest.fn()} />);
  expect(screen.getByText(OPTIONAL_DATE_EMPTY)).toBeTruthy();
  expect(mockPicker).not.toHaveBeenCalled();
});

test('the first tap opens the picker and writes nothing', async () => {
  const onChange = jest.fn();
  await render(<OptionalDateField label="Doğum tarihi" value={null} start={start} onChange={onChange} />);
  await fireEvent.press(screen.getByLabelText(`Doğum tarihi: ${OPTIONAL_DATE_EMPTY}`));
  expect(mockPicker).toHaveBeenCalled();
  expect(lastPicker().value).toEqual(start);
  expect(onChange).not.toHaveBeenCalled();
});

test('cancel leaves it empty, confirm writes the chosen day', async () => {
  const onChange = jest.fn();
  await render(<OptionalDateField label="Doğum tarihi" value={null} start={start} onChange={onChange} />);
  await fireEvent.press(screen.getByLabelText(`Doğum tarihi: ${OPTIONAL_DATE_EMPTY}`));
  lastPicker().onChange({ type: 'dismissed' });
  expect(onChange).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText(`Doğum tarihi: ${OPTIONAL_DATE_EMPTY}`));
  lastPicker().onChange({ type: 'set' }, new Date(1987, 4, 12, 15, 30));
  expect(onChange).toHaveBeenCalledWith(new Date(1987, 4, 12));
});
