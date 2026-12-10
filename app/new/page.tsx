import type { Metadata } from "next";
import { HostForm } from "./host-form";

export const metadata: Metadata = { title: "Make a promise" };

export default function NewPromise() {
  return (
    <main id="main-content" className="host-page">
      <h1>Make a promise</h1>
      <p>Set an illustrative goal and a stake in play chips.</p>
      <HostForm />
    </main>
  );
}
