import { ariaOfState } from '@/components/Tap';

describe('ariaOfState (the web build has to announce the state the right way per role)', () => {
  it('maps checked and the other states', () => {
    expect(ariaOfState({ checked: true, expanded: false }, 'checkbox')).toEqual({ 'aria-checked': true, 'aria-expanded': false });
    expect(ariaOfState({ busy: true, disabled: false })).toEqual({ 'aria-busy': true, 'aria-disabled': false });
    expect(ariaOfState(undefined)).toEqual({});
  });
  it('selected is checked on a radio, selected on a tab, pressed on a button (axe aria-allowed-attr)', () => {
    expect(ariaOfState({ selected: true }, 'radio')).toEqual({ 'aria-checked': true });
    expect(ariaOfState({ selected: false }, 'tab')).toEqual({ 'aria-selected': false });
    expect(ariaOfState({ selected: true }, 'button')).toEqual({ 'aria-pressed': true });
    expect(ariaOfState({ selected: true })).toEqual({ 'aria-pressed': true });
  });
});
