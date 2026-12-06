import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { routineStorageKey, routineStorageScopeFor } from '../src/storage/routineStorageKey.ts';

describe('routine storage ownership', () => {
  test('keeps guest and account routines in separate storage namespaces', () => {
    const guest = routineStorageScopeFor({ kind: 'guest' });
    const accountOne = routineStorageScopeFor({
      kind: 'account',
      token: 'token-one',
      expiresAt: '2027-01-01T00:00:00.000Z',
      user: { id: '1', name: 'Alex', email: 'alex@example.com' },
    });
    const accountTwo = routineStorageScopeFor({
      kind: 'account',
      token: 'token-two',
      expiresAt: '2027-01-01T00:00:00.000Z',
      user: { id: '2', name: 'Alex', email: 'alex@example.com' },
    });

    assert.notEqual(routineStorageKey(guest), routineStorageKey(accountOne));
    assert.notEqual(routineStorageKey(accountOne), routineStorageKey(accountTwo));
    assert.equal(routineStorageKey(accountOne), routineStorageKey(
      routineStorageScopeFor({
        kind: 'account',
        token: 'refreshed-token',
        expiresAt: '2027-02-01T00:00:00.000Z',
        user: { id: '1', name: 'Alex', email: 'alex@example.com' },
      }),
    ));
  });
});
