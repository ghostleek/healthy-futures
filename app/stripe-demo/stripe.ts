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
  if (!response.ok) {
    const payload = await response.json().catch(() => null) as {
      error?: { type?: string; code?: string; param?: string };
    } | null;
    const safe = (value: string | null | undefined) =>
      value && /^[a-zA-Z0-9_.\[\]-]{1,80}$/.test(value) ? value : undefined;
    console.warn("Stripe test Checkout request rejected", {
      status: response.status,
      requestId: safe(response.headers.get("request-id")),
      type: safe(payload?.error?.type),
      code: safe(payload?.error?.code),
      param: safe(payload?.error?.param),
    });
    return null;
  }
  const session = await response.json() as Session;
  return session.livemode === false ? session : null;
}
