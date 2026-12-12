import type { Metadata } from "next";
import { formatMoney, hostBudget } from "../market";
import { HostForm } from "./host-form";
import styles from "./host.module.css";

export const metadata: Metadata = { title: "Start a challenge" };

export default function NewChallenge() {
  return (
    <main id="main-content" className={`host-page ${styles.page}`}>
      <header className={styles.header} data-enter>
        <div>
          <h1>Start a challenge</h1>
          <p>Set a health goal and put simulated Singapore dollars behind it. Then invite friends to Back or Doubt.</p>
        </div>
        <dl className={styles.budget}>
          <dt>Host budget</dt>
          <dd>{formatMoney(hostBudget)}</dd>
        </dl>
      </header>
      <HostForm />
    </main>
  );
}
