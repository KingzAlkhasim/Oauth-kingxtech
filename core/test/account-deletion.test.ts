import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmationMatches } from '../src/services/accountDeletionPure';

test('confirmation must be the account email', () => {
  assert.equal(confirmationMatches('Me@Example.com ', 'me@example.com'), true);
  assert.equal(confirmationMatches('other@example.com', 'me@example.com'), false);
  assert.equal(confirmationMatches('', 'me@example.com'), false);
  assert.equal(confirmationMatches('me@example.com', undefined), false);
  assert.equal(confirmationMatches(undefined, 'me@example.com'), false);
});
