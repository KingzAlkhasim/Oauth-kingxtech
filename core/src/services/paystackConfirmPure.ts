export interface IntentRow {
  id: string;
  user_id: string;
  purpose: string;
  expected_amount_minor: number | string;
  currency: string;
  status: string;
}

export interface PaystackTx {
  status?: string;
  reference?: string;
  amount?: number | string;
  currency?: string;
}

export type ConfirmStatus = 'paid' | 'pending' | 'failed' | 'unknown';

/** A Paystack transaction only counts when it succeeded for at least the amount and currency we asked for. */
export function transactionMatchesIntent(tx: PaystackTx, intent: Pick<IntentRow, 'expected_amount_minor' | 'currency'>, reference: string): boolean {
  return tx.status === 'success'
    && tx.reference === reference
    && String(tx.currency) === intent.currency
    && Number(tx.amount) >= Number(intent.expected_amount_minor);
}

export function isValidReference(reference: unknown): reference is string {
  return typeof reference === 'string' && /^[A-Za-z0-9_.=-]{6,100}$/.test(reference);
}

