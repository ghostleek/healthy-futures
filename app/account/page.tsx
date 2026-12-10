import type { Metadata } from "next";
import { AccountForm } from "./account-form";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <main id="main-content" className="host-page">
      <h1>Account</h1>
      <AccountForm />
    </main>
  );
}
