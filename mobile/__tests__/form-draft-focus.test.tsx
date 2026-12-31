import { render } from '@testing-library/react-native';
import { dropFormDraft, saveFormDraft } from '../src/features/formDraft';
import { useFormDraftRestore } from '../src/features/useFormDraftRestore';

// Live 31.12: the old offer screen under the login screen is still mounted when the user signs in. Only the focused one may take the draft.
let mockFocus: Record<string, boolean> = {};
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocus.current }));

type Form = { typed: string[]; seat: string | null; bags: number };
const typedForm: Form = { typed: ['Selin', 'Deneme', '10000000146'], seat: '3B', bags: 1 };

function Screen({ name, onRestore, userId }: { name: string; onRestore: (n: string, d: Form) => void; userId: string | null }) {
  useFormDraftRestore<Form>('flight:o1:1|', userId, (d) => onRestore(name, d));
  return null;
}

describe('useFormDraftRestore', () => {
  beforeEach(() => dropFormDraft());

  it('the unfocused screen does not consume the draft, the focused one restores it', async () => {
    saveFormDraft('flight:o1:1|', typedForm);
    const got: Array<[string, Form]> = [];
    const onRestore = (n: string, d: Form) => got.push([n, d]);
    mockFocus = { current: false };
    const view = await render(<Screen name="old" userId={null} onRestore={onRestore} />);
    await view.rerender(<Screen name="old" userId="u1" onRestore={onRestore} />);
    expect(got).toHaveLength(0);
    mockFocus = { current: true };
    await view.rerender(<Screen name="old" userId="u1" onRestore={onRestore} />);
    expect(got).toEqual([['old', typedForm]]);
  });

  it('two mounted instances: only the focused one gets names, identity, seat and bags', async () => {
    saveFormDraft('flight:o1:1|', typedForm);
    const got: Array<[string, Form]> = [];
    const onRestore = (n: string, d: Form) => got.push([n, d]);
    mockFocus = { current: false };
    await render(<Screen name="old" userId="u1" onRestore={onRestore} />);
    mockFocus = { current: true };
    await render(<Screen name="new" userId="u1" onRestore={onRestore} />);
    expect(got).toEqual([['new', typedForm]]);
  });
});
