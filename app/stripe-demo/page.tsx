import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { stripeTestKey, stripeTestSession } from "./stripe";

export const metadata: Metadata = { title: "Stripe test checkout" };
export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{ result?: string; session_id?: string }>;
};

export default async function StripeDemo({ searchParams }: Props) {
  const { result, session_id: sessionId } = await searchParams;
  const key = stripeTestKey();
  const requestedSession = typeof sessionId === "string" && /^cs_test_[a-zA-Z0-9]{1,66}$/.test(sessionId);
  const session = key && requestedSession
    ? await stripeTestSession(key, `/${sessionId}`).catch(() => null)
    : null;
  const paid = session?.status === "complete"
    && session.payment_status === "paid"
    && session.amount_total === 100
    && session.currency === "sgd"
    && session.metadata?.source === "health_futures_stripe_demo";

  return (
    <main id="main-content" className="host-page">
      <h1>Stripe test checkout</h1>
      <p>Try a simulated S$1.00 checkout using Stripe test card data.</p>
      <p><Link className="text-link" href="/">Back to Health Futures</Link></p>
      {paid && <p className="receipt" role="status">Test checkout complete.</p>}
      {requestedSession && !paid && <p role="status">Stripe has yet to confirm this test checkout.</p>}
      {result === "cancelled" && <p role="status">Test checkout cancelled.</p>}
      {(!key || result === "unavailable") && <p role="status">Test checkout is temporarily unavailable.</p>}
      {key && !paid && (
        <form className="host-form" method="post" action="/api/stripe-demo">
          <input type="hidden" name="intent" value={randomUUID()} />
          <p>Test card <strong>4242 4242 4242 4242</strong>, any future expiry and any three-digit CVC.</p>
          <button type="submit" className="button button-primary">Open Stripe test checkout</button>
        </form>
      )}
    </main>
  );
}
