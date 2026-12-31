import { ariaOfState } from '@/components/Tap';

describe('ariaOfState (live run 5: the web build has to announce checked)', () => {
  it('maps the defined states to aria props and leaves the rest out', () => {
    expect(ariaOfState({ checked: true, expanded: false })).toEqual({ 'aria-checked': true, 'aria-expanded': false });
    expect(ariaOfState({ selected: true, busy: true, disabled: false })).toEqual({ 'aria-selected': true, 'aria-busy': true, 'aria-disabled': false });
    expect(ariaOfState(undefined)).toEqual({});
  });
});
