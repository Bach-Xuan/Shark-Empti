import 'server-only';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import type { BudgetScope } from './request-budget';

type Scope = BudgetScope | 'account-receipt' | 'ai-status' | 'ai-claim' | 'ai-finalize' | 'ai-cancel';

/** Measure the complete SDK call, including retries. Never log identifiers or payloads. */
export async function runAdmissionTransaction<T>(db: Firestore, scope: Scope, operation: (transaction: Transaction) => Promise<T>): Promise<T> {
  if (process.env.ADMISSION_METRICS_ENABLED !== 'true') return db.runTransaction(operation);
  const started = performance.now();
  let attempts = 0;
  let outcome = 'ok';
  try {
    return await db.runTransaction(transaction => {
      attempts++;
      return operation(transaction);
    });
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    outcome = code === 10 || code === 'aborted' || code === 'ABORTED' ? 'aborted' : 'error';
    throw error;
  } finally {
    console.info(JSON.stringify({ event: 'admission-transaction', scope, outcome, attempts,
      retries: Math.max(0, attempts - 1), durationMs: Math.round(performance.now() - started) }));
  }
}
