import { emailChangeGap, loginGap, registerGap } from '@/features/auth/formGate';
import { firstPassengerProblem } from '@/features/flights/passengerGate';
import { passengersValid } from '@/features/flights/passengers';

/** hog 01.01: for every field empty or wrong, the gate returns a text (ready false implies a text). */
const opts = (xs: string[]) => xs;
function* product<T extends Record<string, string[]>>(v: T): Generator<{ [K in keyof T]: string }> {
  const keys = Object.keys(v) as (keyof T)[];
  const rec = function* (i: number, acc: Partial<{ [K in keyof T]: string }>): Generator<{ [K in keyof T]: string }> {
    if (i === keys.length) { yield acc as { [K in keyof T]: string }; return; }
    for (const x of v[keys[i]]) yield* rec(i + 1, { ...acc, [keys[i]]: x });
  };
  yield* rec(0, {});
}

describe('gates are never silent', () => {
  it('login', () => {
    for (const f of product({ email: opts(['', 'a@b.co']), password: opts(['', 'x']) })) {
      const ready = !!f.email && !!f.password;
      expect(loginGap(f) === null).toBe(ready);
    }
  });
  it('register', () => {
    for (const f of product({ firstName: opts(['', 'Ayşe']), lastName: opts(['', 'Y']), email: opts(['', 'a@b.co']), password: opts(['', 'x']) })) {
      const ready = !!f.firstName && !!f.lastName && !!f.email && !!f.password;
      expect(registerGap(f) === null).toBe(ready);
    }
  });
  it('e-mail change', () => {
    for (const f of product({ newEmail: opts(['', '  ', 'a@b.co']), password: opts(['', 'x']) })) {
      const ready = !!f.newEmail.trim() && !!f.password;
      expect(emailChangeGap(f) === null).toBe(ready);
    }
  });
  it('flight passengers: not valid implies a text', () => {
    for (const f of product({ firstName: opts(['', 'Ayşe']), lastName: opts(['', 'Y']), identityNumber: opts(['', '123', '10000000146']) })) {
      const list = [{ ...f, identityType: 'TCKN' as const, nationality: '' }];
      expect(firstPassengerProblem(list) === null).toBe(passengersValid(list));
    }
    const twice = [{ firstName: 'A', lastName: 'B', identityType: 'TCKN' as const, identityNumber: '10000000146', nationality: '' }];
    expect(firstPassengerProblem([...twice, ...twice])).not.toBeNull();
  });
});
