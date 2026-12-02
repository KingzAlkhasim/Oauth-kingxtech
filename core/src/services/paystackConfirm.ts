import { env } from '../config/env';
import { usdToLocal } from '../lib/fx';
import { PRO_PLAN_PRICE_USD } from '../config/billing';
import { supabaseAdmin } from '../lib/supabaseAdmin';

import { transactionMatchesIntent, isValidReference, type IntentRow, type PaystackTx, type ConfirmStatus } from './paystackConfirmPure';
export { isValidReference };

const PAYSTACK_API = 'https://api.paystack.co';

async function fetchPaystackTransaction(reference: string): Promise<PaystackTx | null> {
  if (!env.PAYSTACK_SECRET_KEY) throw new Error('Paystack is not configured on the server yet.');
  const res = await fetch(`${PAYSTACK_API}/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${env.PAYSTACK_SECRET_KEY}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Paystack verification HTTP ${res.status}`);
  const payload: any = await res.json();
  return payload?.data ?? null;
}

/**
 * Confirms one of the signed-in user's own payments straight with Paystack, using the
 * same secret key that started the payment. This is the safety net for when the webhook
 * is rejected or delayed: it is idempotent with the webhook (same billing_events keys).
 */
export async function confirmPaystackPayment(userId: string, reference: string): Promise<ConfirmStatus> {
  const { data: intent, error } = await supabaseAdmin
    .from('payment_intents')
    .select('id, user_id, purpose, expected_amount_minor, currency, status')
    .eq('reference', reference)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  if (!intent) return 'unknown';
  if (intent.status === 'paid') return 'paid';
  if (intent.status !== 'pending') return 'failed';

  const tx = await fetchPaystackTransaction(reference);
  if (!tx) return 'pending';
  if (tx.status !== 'success') return tx.status === 'abandoned' || tx.status === 'failed' ? 'failed' : 'pending';
  if (!transactionMatchesIntent(tx, intent as IntentRow, reference)) return 'failed';

  if (intent.purpose === 'pro_plan') {
    const { error: applyError } = await supabaseAdmin.rpc('apply_plan_payment', {
      p_user_id: userId,
      p_reference: reference,
      p_plan: 'pro',
    });
    if (applyError) throw applyError;
    await supabaseAdmin
      .from('billing_events')
      .update({ amount_usd: PRO_PLAN_PRICE_USD, amount_minor: Number(tx.amount), currency: String(tx.currency), processed_at: new Date().toISOString() })
      .eq('gateway', 'paystack')
      .eq('reference', reference);
  } else if (intent.purpose === 'credit_topup') {
    const nairaPerUsd = await usdToLocal(1, 'NGN');
    const usd = Number(tx.amount) / 100 / nairaPerUsd;
    // Same key the webhook uses (the Paystack reference), so a payment can only ever be credited once.
    const { error: eventError } = await supabaseAdmin
      .from('billing_events')
      .insert({ id: reference, gateway: 'paystack', user_id: userId, amount_usd: usd, raw_type: 'charge.success' });
    if (eventError && (eventError as { code?: string }).code !== '23505') throw eventError;
    if (!eventError) {
      const { data: profile } = await supabaseAdmin.from('billing_profile').select('credit_balance').eq('user_id', userId).single();
      const { error: creditError } = await supabaseAdmin
        .from('billing_profile')
        .update({ credit_balance: Number(profile?.credit_balance ?? 0) + usd, payment_gateway_used: 'paystack', updated_at: new Date().toISOString() })
        .eq('user_id', userId);
      if (creditError) throw creditError;
    }
  } else {
    return 'failed';
  }

  await supabaseAdmin
    .from('payment_intents')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', intent.id)
    .eq('status', 'pending');
  return 'paid';
}

/** Confirms the user's recent still-pending payments (used after returning from Paystack). */
export async function confirmRecentPayments(userId: string): Promise<{ paid: number; pending: number }> {
  const since = new Date(Date.now() - 14 * 24 * 3600 * 1000).toISOString();
  const { data, error } = await supabaseAdmin
    .from('payment_intents')
    .select('reference')
    .eq('user_id', userId)
    .eq('status', 'pending')
    .gte('created_at', since)
    .order('created_at', { ascending: false })
    .limit(5);
  if (error) throw error;
  let paid = 0;
  let pending = 0;
  for (const row of data ?? []) {
    const result = await confirmPaystackPayment(userId, String(row.reference));
    if (result === 'paid') paid += 1;
    else if (result === 'pending') pending += 1;
  }
  return { paid, pending };
}
