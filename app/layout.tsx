import type { Metadata } from "next";
import Link from "next/link";
import { stripeTestKey } from "./stripe-demo/stripe";
import "./globals.css";

const origin = process.env.NEXT_PUBLIC_SITE_URL
  || (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : "http://localhost:3000");

const description = "Make a health promise. Let friends back or doubt you with play chips.";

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
      url: "/share/health-futures-pink.png",
      width: 1200,
      height: 630,
      alt: "Health Futures. Will you win the bet on your health? Play chips only.",
    }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Health Futures",
    description,
    images: ["/share/health-futures-pink.png"],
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
              <span className="site-label">Play chips only</span>
              <Link className="text-link account-link" href="/account">Account</Link>
            </div>
          </header>
          {children}
          <footer className="site-footer">
            <span>Adults only · Play chips only · Not medical advice</span>
            {stripeTestKey() && <Link className="text-link" href="/stripe-demo">Stripe test checkout</Link>}
          </footer>
        </div>
      </body>
    </html>
  );
}
