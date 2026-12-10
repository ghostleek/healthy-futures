"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  cutoffLabel, formatMoney, goalLabel, goalMetrics, goalSummary, hostBudget, marketClient, marketIntentId,
  type GoalMetric,
} from "../market";
import styles from "./host.module.css";

const hostStakes = Array.from({ length: 10 }, (_, index) => hostBudget * (index + 1) / 10);

type Goal = {
  p_height_cm: number;
  p_start_kg: number;
  p_loss_kg: number;
  p_weeks: number;
};

type WeightChecks = {
  p_not_pregnant: boolean;
  p_no_disorder_history: boolean;
  p_no_contraindication: boolean;
};

type IndicatorGoal = {
  p_goal_metric: Exclude<GoalMetric, "weight">;
  p_goal_change: number;
  p_clinician_guided: boolean;
};

type Listing = {
  p_slug: string;
  p_challenger_name: string;
  p_cutoff_at: string;
  p_is_adult: boolean;
  p_weeks: number;
  p_charity: string | null;
} & ((Goal & WeightChecks) | IndicatorGoal);

type Preview = { listing: Listing; stake: number };

type Assessment = {
  eligible: boolean;
  reason: "invalid" | "below_threshold" | "loss_limit" | "pace_limit" | null;
  breaches: string[];
  max_loss_kg: number;
  min_weeks: number;
  example_loss_kg: number;
  example_weeks: number;
};

const singaporeDate = new Intl.DateTimeFormat("en-SG", {
  year: "numeric",
  month: "numeric",
  day: "numeric",
  timeZone: "Asia/Singapore",
});

function targetDate(weeks: number) {
  const parts = singaporeDate.formatToParts(new Date());
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  return new Date(Date.UTC(year, month - 1, day + 7 * weeks)).toISOString().slice(0, 10);
}

function eligibilityError(result: Assessment) {
  if (result.reason === "below_threshold") return "This goal is outside the demo’s eligibility range.";
  if (result.reason === "invalid") return "Check your measurements and enter a whole number of weeks.";

  const reasons: string[] = [];
  if (result.breaches.includes("loss_limit")) {
    reasons.push(`For these inputs, the demo allows at most ${result.max_loss_kg} kg.`);
  }
  if (result.breaches.includes("pace_limit")) {
    reasons.push(`Choose at least ${result.min_weeks} weeks for that amount.`);
  }
  return reasons.join(" ") || "This goal is outside the demo’s eligibility range.";
}

function readError(cause: unknown, fallback: string) {
  return cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
    ? cause.message
    : fallback;
}

export function HostForm() {
  const router = useRouter();
  const [metric, setMetric] = useState<GoalMetric>("weight");
  const [draft, setDraft] = useState<Preview | null>(null);
  const listing = draft?.listing;
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitGuard = useRef(false);
  const previewButton = useRef<HTMLButtonElement>(null);
  const focusPreview = useCallback((heading: HTMLHeadingElement | null) => heading?.focus(), []);
  const client = marketClient();
  const selectedMetric = goalMetrics[metric];

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    if (!client) {
      setError("Goal setup is temporarily unavailable.");
      return;
    }

    const values = new FormData(event.currentTarget);
    const name = String(values.get("name") ?? "").trim();
    const cutoff = new Date(`${String(values.get("cutoff"))}:00+08:00`);
    if (!name || !Number.isFinite(cutoff.getTime())) {
      setError("Enter a public alias and a valid Singapore cutoff.");
      return;
    }

    const weeks = Number(values.get("weeks"));
    const isAdult = values.get("adult") === "on";
    const stake = Number(values.get("stake"));
    if (!hostStakes.includes(stake)) {
      setError("Choose a stake from the available amounts.");
      return;
    }

    submitGuard.current = true;
    setPending(true);
    setError("");
    try {
      let goal: (Goal & WeightChecks) | IndicatorGoal;
      if (metric === "weight") {
        const checks = {
          p_not_pregnant: values.get("not-pregnant") === "on",
          p_no_disorder_history: values.get("no-disorder") === "on",
          p_no_contraindication: values.get("no-contraindication") === "on",
        };
        if (!isAdult || Object.values(checks).includes(false)) {
          setError("All four attestations are required. Speak to a clinician if you’re unsure.");
          return;
        }

        const weightGoal = {
          p_height_cm: Number(values.get("height")),
          p_start_kg: Number(values.get("weight")),
          p_loss_kg: Number(values.get("loss")),
          p_weeks: weeks,
        };
        const check = await client.rpc("assess_goal", weightGoal);
        if (check.error) throw check.error;
        const result = check.data as Assessment | null;
        if (!result?.eligible) {
          setError(result ? eligibilityError(result) : "We couldn’t check your goal. Try again.");
          return;
        }
        goal = { ...weightGoal, ...checks };
      } else {
        const change = Number(values.get("change"));
        const clinicianGuided = values.get("clinician-guided") === "on";
        if (!isAdult) {
          setError("Confirm you are at least 18.");
          return;
        }
        if (selectedMetric.clinician && !clinicianGuided) {
          setError("Confirm that you set this goal with a clinician before listing.");
          return;
        }
        if (!Number.isFinite(change) || change <= 0 || !Number.isInteger(weeks) || weeks <= 0) {
          setError("Enter a positive amount of change and a whole number of weeks.");
          return;
        }
        goal = { p_goal_metric: metric, p_goal_change: change, p_clinician_guided: clinicianGuided };
      }

      const deadline = Date.parse(`${targetDate(weeks)}T00:00:00+08:00`);
      if (cutoff.getTime() <= Date.now() || cutoff.getTime() >= deadline) {
        setError("Choose a cutoff after now and before the goal date.");
        return;
      }

      setDraft({
        stake,
        listing: {
          ...goal,
          p_slug: `goal-${marketIntentId().slice(0, 12)}`,
          p_challenger_name: name,
          p_cutoff_at: cutoff.toISOString(),
          p_is_adult: isAdult,
          p_weeks: weeks,
          p_charity: String(values.get("charity") ?? "").trim() || null,
        },
      });
      setConsent(false);
    } catch (cause) {
      setError(readError(cause, "We couldn’t check your goal. Try again."));
    } finally {
      submitGuard.current = false;
      setPending(false);
    }
  }

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || !draft || !listing || !client || submitGuard.current) return;
    submitGuard.current = true;
    setPending(true);
    setError("");

    try {
      const session = await client.auth.getSession();
      if (session.error) throw session.error;
      if (!session.data.session) {
        const signIn = await client.auth.signInAnonymously();
        if (signIn.error) throw signIn.error;
      }

      const rpc = "p_goal_metric" in listing ? "open_indicator_market" : "open_market";
      const opened = await client.rpc(rpc, {
        ...listing,
        p_stake_percent: draft.stake * 100 / hostBudget,
        p_public_consent: consent,
      });
      if (opened.error) throw opened.error;
      if (!opened.data?.slug) throw new Error("We couldn’t confirm that your challenge opened. Try again.");
      router.push(`/c/${opened.data.slug}`);
    } catch (cause) {
      setError(readError(cause, "We couldn’t open your challenge. Try again."));
      submitGuard.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <form className={styles.form} onSubmit={preview} hidden={Boolean(draft)}>
        <fieldset className={styles.fields}>
          <legend className={styles.sectionTitle}>Your health goal</legend>
          <div className={styles.inputs}>
            <label>
              Public alias
              <input name="name" maxLength={24} autoComplete="nickname" required />
            </label>
            <label>
              Health indicator
              <select value={metric} onChange={(event) => {
                setMetric(event.target.value as GoalMetric);
                setError("");
              }}>
                {Object.entries(goalMetrics).map(([value, option]) => (
                  <option key={value} value={value}>{option.name}</option>
                ))}
              </select>
            </label>
          </div>
          <p className="quiet">{metric === "weight"
            ? "Starting weight, height and attestations stay private."
            : "Enter the planned change only. Keep individual readings and test results private."}</p>
          <div className={styles.inputs}>
            {metric === "weight" && (
              <>
                <label>Height (cm)<input name="height" type="number" min="0.01" step="any" required /></label>
                <label>Starting weight (kg)<input name="weight" type="number" min="0.01" step="any" required /></label>
              </>
            )}
            <label key={metric}>{selectedMetric.amountLabel}
              <input name={metric === "weight" ? "loss" : "change"} type="number" min={metric === "weight" ? "0.01" : "0"} step="any" required />
            </label>
            <label>Weeks<input name="weeks" type="number" min="1" step="1" required /></label>
          </div>
        </fieldset>
        <fieldset className={styles.checks}>
          <legend className="eyebrow">Eligibility checks</legend>
          <label className="checkbox"><input type="checkbox" name="adult" />I’m 18 or older.</label>
          {metric === "weight" && (
            <>
              <label className="checkbox"><input type="checkbox" name="not-pregnant" />I’m not pregnant.</label>
              <label className="checkbox"><input type="checkbox" name="no-disorder" />I have no history of an eating disorder.</label>
              <label className="checkbox"><input type="checkbox" name="no-contraindication" />I know of no medical reason to avoid this goal.</label>
            </>
          )}
          {selectedMetric.clinician && (
            <label className="checkbox" key={metric}>
              <input type="checkbox" name="clinician-guided" />I set this goal with a clinician.
            </label>
          )}
        </fieldset>
        <fieldset className={styles.fields}>
          <legend className={styles.sectionTitle}>Your stake and cutoff</legend>
          <div className={styles.inputs}>
            <label>
              Host stake
              <select className={styles.moneyInput} name="stake" defaultValue={hostBudget}>
                {hostStakes.map((amount) => <option key={amount} value={amount}>{formatMoney(amount)}</option>)}
              </select>
            </label>
            <label>Entry cutoff (Singapore time)<input name="cutoff" type="datetime-local" required /></label>
          </div>
          <label>
            Private charity nomination (optional)
            <input name="charity" maxLength={100} aria-describedby="charity-hint" />
          </label>
          <p className="quiet" id="charity-hint">If you miss your goal, any stake left after Doubt payouts goes into a simulated charity total.</p>
        </fieldset>
        {error && !draft && <p className="form-error" role="alert">{error}</p>}
        <button ref={previewButton} className="button button-primary" type="submit" disabled={pending}>
          {pending ? "Checking goal…" : "Preview challenge"}
        </button>
      </form>

      {draft && listing && (
        <form className={styles.form} onSubmit={open}>
          <section className={styles.preview} aria-labelledby="challenge-preview">
            <p className="eyebrow">Public challenge preview</p>
            <h2 ref={focusPreview} id="challenge-preview" tabIndex={-1}>Will {listing.p_challenger_name} succeed?</h2>
            <p>{"p_goal_metric" in listing
              ? goalSummary(listing.p_goal_metric, listing.p_goal_change, listing.p_weeks)
              : goalSummary("weight", listing.p_loss_kg, listing.p_weeks)}</p>
            <dl className={styles.facts}>
              <div className={styles.previewStake}><dt>Host stake</dt><dd>{formatMoney(draft.stake)}</dd></div>
              <div><dt>Take a side by</dt><dd>{cutoffLabel(listing.p_cutoff_at)}</dd></div>
              <div><dt>Goal date</dt><dd>{goalLabel(targetDate(listing.p_weeks))}</dd></div>
            </dl>
          </section>
          {listing.p_charity && <p className="quiet">Private charity nomination · {listing.p_charity}</p>}
          <label className="checkbox">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            I agree to publish the fields shown in the public preview.
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={pending || !consent}>
              {pending ? "Opening challenge…" : "Open challenge"}
            </button>
            <button className="button" type="button" disabled={pending} onClick={() => {
              setDraft(null);
              setError("");
              requestAnimationFrame(() => previewButton.current?.focus());
            }}>Edit challenge</button>
          </div>
        </form>
      )}
    </>
  );
}
