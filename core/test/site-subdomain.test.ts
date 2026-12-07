import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isAlreadyOnProject } from '../src/services/siteSubdomainPure.js';

test('isAlreadyOnProject accepts only "already on this project"', () => {
  assert.equal(isAlreadyOnProject(409, { error: { code: 'domain_already_exists', message: 'x' } }), true);
  assert.equal(isAlreadyOnProject(409, { error: { code: 'domain_already_in_use', message: 'Domain is already added to this project' } }), true);
  assert.equal(isAlreadyOnProject(409, { error: { code: 'domain_already_in_use', message: 'Domain is in use by another project' } }), false);
  assert.equal(isAlreadyOnProject(403, { error: { code: 'forbidden' } }), false);
  assert.equal(isAlreadyOnProject(500, null), false);
});
