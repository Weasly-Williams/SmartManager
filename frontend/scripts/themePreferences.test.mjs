import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { themePreferenceKey } from '../src/storage/themePreferenceKey.ts';

describe('account appearance preferences', () => {
  test('uses separate preference storage for each account', () => {
    assert.notEqual(themePreferenceKey('account-1'), themePreferenceKey('account-2'));
    assert.equal(themePreferenceKey('account/1'), themePreferenceKey('account/1'));
    assert.match(themePreferenceKey('account-1'), /\/account:/);
  });
});
