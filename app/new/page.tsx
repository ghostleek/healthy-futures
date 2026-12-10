import type { Metadata } from "next";
import { simulatedMoneyNotice } from "../market";
import { HostForm } from "./host-form";

export const metadata: Metadata = { title: "Make a promise" };

export default function NewPromise() {
  return (
    <main id="main-content" className="host-page">
      <h1>Make a promise</h1>
      <p>Set an illustrative goal and choose a stake. {simulatedMoneyNotice}</p>
      <HostForm />
    </main>
  );
}
