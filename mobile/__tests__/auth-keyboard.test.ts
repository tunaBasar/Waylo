import { submitOnDone } from '@/features/auth/keyboard';

describe('12.7 done key on the last field', () => {
  it('submits when the button is enabled', () => {
    const submit = jest.fn();
    submitOnDone(true, submit)();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('does nothing while the button is disabled (busy or a field is empty)', () => {
    const submit = jest.fn();
    submitOnDone(false, submit)();
    expect(submit).not.toHaveBeenCalled();
  });
});
