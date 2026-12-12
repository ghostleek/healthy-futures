import type { Metadata } from "next";
import Link from "next/link";
import { stripeTestKey } from "./stripe-demo/stripe";
import "./globals.css";
import "./room-money.css";

const origin = process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

const description = "Set a health goal and let friends take a side in simulated Singapore dollars. No payments or cash value.";

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: {
    default: "Health Futures",
    template: "%s · Health Futures",
  },
  description,
  icons: { icon: "/health-futures-icon.svg" },
  openGraph: {
    type: "website",
    title: "Health Futures",
    description,
    images: [{
      url: "/share/health-futures-sgd.png",
      width: 1200,
      height: 630,
      alt: "Health Futures. Put your goal on the line. Simulated Singapore dollars.",
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Health Futures",
    description,
    images: ["/share/health-futures-sgd.png"],
  },
  other: {
    "page-type": "software",
    "site-kind": "software",
  },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-type="software">
      <body>
        <a className="skip-link" href="#main-content">Skip to content</a>
        <div className="site-wrap">
          <header className="site-header">
            <Link className="wordmark" href="/">
              <span className="wordmark-dot" aria-hidden="true" />
              Health Futures
            </Link>
            <div className="site-nav">
              <span className="site-label">Simulated S$</span>
              <Link className="text-link account-link" href="/account">Account</Link>
            </div>
          </header>
          {children}
          <footer className="site-footer">
            <span>Adults only · No payments or cash value · Not medical advice</span>
            {stripeTestKey() && <Link className="text-link" href="/stripe-demo">Stripe test checkout</Link>}
          </footer>
        </div>
      </body>
    </html>
  );
}
