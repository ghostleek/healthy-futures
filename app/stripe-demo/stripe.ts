import "server-only";

const sessionsUrl = "https://api.stripe.com/v1/checkout/sessions";

type Session = {
  livemode?: boolean;
  url?: string;
  status?: string;
  payment_status?: string;
  amount_total?: number;
  currency?: string;
  metadata?: { source?: string };
};

export function stripeTestKey() {
  const key = process.env.STRIPE_TEST_SECRET_KEY;
  return key && /^sk_test_[a-zA-Z0-9]+$/.test(key) ? key : null;
}

export async function stripeTestSession(key: string, path = "", options?: RequestInit) {
  const headers = new Headers(options?.headers);
  headers.set("Authorization", `Bearer ${key}`);
  const response = await fetch(`${sessionsUrl}${path}`, {
    ...options,
    headers,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return null;
  const session = await response.json() as Session;
  return session.livemode === false ? session : null;
}
