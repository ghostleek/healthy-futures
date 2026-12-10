import { NextRequest, NextResponse } from "next/server";
import { stripeTestKey, stripeTestSession } from "../../stripe-demo/stripe";

export async function POST(request: NextRequest) {
  if (request.headers.get("sec-fetch-site") === "cross-site") {
    return new Response("Open the checkout from Health Futures.", { status: 403 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL
    || (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : request.nextUrl.origin);
  const back = new URL("/stripe-demo", origin);

  function returnWith(result: string) {
    back.searchParams.set("result", result);
    return NextResponse.redirect(back, 303);
  }

  const key = stripeTestKey();
  if (!key) return returnWith("unavailable");

  try {
    const fields = await request.formData();
    const intent = fields.get("intent");
    if (typeof intent !== "string" || !/^[a-f0-9-]{36}$/.test(intent)) return returnWith("unavailable");

    const body = new URLSearchParams({
      mode: "payment",
      "payment_method_types[0]": "card",
      "line_items[0][price_data][currency]": "sgd",
      "line_items[0][price_data][unit_amount]": "100",
      "line_items[0][price_data][product_data][name]": "Health Futures test checkout",
      "line_items[0][quantity]": "1",
      "metadata[source]": "health_futures_stripe_demo",
      success_url: `${back.href}?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${back.href}?result=cancelled`,
    });
    const session = await stripeTestSession(key, "", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Idempotency-Key": `health-futures-test-${intent}`,
      },
      body,
    });

    if (!session?.url) return returnWith("unavailable");
    const checkout = new URL(session.url);
    if (checkout.protocol !== "https:" || checkout.hostname !== "checkout.stripe.com") return returnWith("unavailable");
    return NextResponse.redirect(checkout, 303);
  } catch {
    return returnWith("unavailable");
  }
}
