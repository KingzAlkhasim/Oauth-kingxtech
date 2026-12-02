import assert from 'node:assert/strict';
import test from 'node:test';
import { transactionMatchesIntent, isValidReference } from '../src/services/paystackConfirmPure';

const intent = { expected_amount_minor: 3000000, currency: 'NGN' };

test('accepts a successful payment for the expected amount', () => {
  assert.equal(transactionMatchesIntent({ status: 'success', reference: 'T1', amount: 3000000, currency: 'NGN' }, intent, 'T1'), true);
});

test('rejects wrong status, amount, currency or reference', () => {
  assert.equal(transactionMatchesIntent({ status: 'failed', reference: 'T1', amount: 3000000, currency: 'NGN' }, intent, 'T1'), false);
  assert.equal(transactionMatchesIntent({ status: 'success', reference: 'T1', amount: 100, currency: 'NGN' }, intent, 'T1'), false);
  assert.equal(transactionMatchesIntent({ status: 'success', reference: 'T1', amount: 3000000, currency: 'USD' }, intent, 'T1'), false);
  assert.equal(transactionMatchesIntent({ status: 'success', reference: 'T2', amount: 3000000, currency: 'NGN' }, intent, 'T1'), false);
});

test('validates references', () => {
  assert.equal(isValidReference('T078913642018707'), true);
  assert.equal(isValidReference('../x'), false);
  assert.equal(isValidReference(5), false);
});
