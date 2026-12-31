import { dropFormDraft, formDraftKey, formDraftUserChanged, peekFormDraftKey, saveFormDraft, takeFormDraft } from '@/features/formDraft';
import { saveBusDraft, takeBusDraft } from '@/features/bus/draft';

// Live 31.12: a guest's booking form survives the sign-in, in memory only (twin of frontend/test/form-draft.test.mjs).
const assert = {
  equal: (a: unknown, b: unknown, _m?: string) => expect(a).toBe(b),
  deepEqual: (a: unknown, b: unknown) => expect(a).toEqual(b),
};

test('a guest draft goes back once to whoever signs in, only for its own key', () => {
  dropFormDraft();
  const key = formDraftKey('flight', 'off_1', '2|5|');
  saveFormDraft(key, { pax: ['Ali'] }, null);
  assert.equal(takeFormDraft(key, null), null, 'nothing while still a guest');
  assert.equal(takeFormDraft(formDraftKey('flight', 'off_2', '2|5|'), 'u1'), null, 'another offer never gets it');
  assert.equal(takeFormDraft(formDraftKey('flight', 'off_1', '1||'), 'u1'), null, 'another party never gets it');
  assert.deepEqual(takeFormDraft(key, 'u1'), { pax: ['Ali'] });
  assert.equal(takeFormDraft(key, 'u1'), null, 'restored once');
});

test('a user draft goes only back to that user, another user drops it (both directions)', () => {
  const key = formDraftKey('bus', 't1:1:3', '');
  saveFormDraft(key, 'A', 'userA');
  assert.equal(takeFormDraft(key, 'userB'), null);
  assert.equal(takeFormDraft(key, 'userA'), null, 'dropped once B signed in');
  saveFormDraft(key, 'B', 'userB');
  formDraftUserChanged('userA');
  assert.equal(peekFormDraftKey(), null);
  saveFormDraft(key, 'B', 'userB');
  formDraftUserChanged('userB');
  assert.equal(takeFormDraft(key, 'userB'), 'B');
});

test('logout and adding to the cart drop the draft', () => {
  const key = formDraftKey('flight', 'off_1', '1||');
  saveFormDraft(key, 1, null);
  formDraftUserChanged(null);
  assert.equal(peekFormDraftKey(), null, 'logout');
  saveFormDraft(key, 1, null);
  dropFormDraft(formDraftKey('flight', 'other', '1||'));
  assert.equal(peekFormDraftKey(), key, 'another key keeps it');
  dropFormDraft(key);
  assert.equal(peekFormDraftKey(), null, 'in the cart');
});

test('bus seats go back to the signed-in user only, never to a guest or after logout', () => {
  dropFormDraft();
  saveBusDraft('t1|1|3', [{ seatNo: 3, firstName: 'Ali', lastName: 'Veli', gender: 'MALE', disabled: false, identityType: 'TCKN', identityNumber: '10000000146', nationality: '' }]);
  expect(takeBusDraft('t1|1|3', null)).toBeNull();
  formDraftUserChanged(null);
  expect(takeBusDraft('t1|1|3', 'u1')).toBeNull();
});
