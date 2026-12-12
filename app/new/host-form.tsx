"use client";

import { useCallback, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  cutoffLabel, ensureMarketSession, formatMoney, goalLabel, goalMetrics, goalSummary, hostBudget,
  marketClient, marketErrorMessage, marketIntentId, simulatedMoneyNotice, type GoalMetric,
} from "../market";
import styles from "./host.module.css";

const hostStakes = Array.from({ length: 10 }, (_, index) => hostBudget * (index + 1) / 10);
const weightChecks = [
  ["not-pregnant", "p_not_pregnant", "I’m not pregnant."],
  ["no-disorder", "p_no_disorder_history", "I have no history of an eating disorder."],
  ["no-contraindication", "p_no_contraindication", "I know of no medical reason to avoid this goal."],
] as const;
const invalidIndicator = "Enter a positive amount of change and a whole number of weeks.";

type Draft = ReturnType<typeof readForm> & { slug: string };

type Assessment = {
  eligible: boolean;
  reason: string | null;
  breaches: string[];
  max_loss_kg?: number;
  max_change?: number;
  min_weeks?: number;
  max_weeks?: number;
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

function assessmentError(result: Assessment, metric: GoalMetric) {
  const weight = metric === "weight";
  const ineligibleWeight = "This goal is outside the demo’s eligibility range.";
  if (weight && result.reason === "invalid") return "Check your measurements and enter a whole number of weeks.";

  const messages = [
    ["loss_limit", `For these inputs, the demo allows at most ${result.max_loss_kg} kg.`],
    ["change_limit", `The demo allows at most ${result.max_change} ${goalMetrics[metric].unit} for this indicator.`],
    ["pace_limit", `Choose at least ${result.min_weeks} weeks for that amount.`],
    ["duration_limit", `Choose ${result.max_weeks} weeks or fewer.`],
  ];
  const reasons = messages.filter(([code]) => result.breaches.includes(code)).map(([, message]) => message);
  return reasons.join(" ") || (weight ? ineligibleWeight : invalidIndicator);
}

function readGoal(metric: GoalMetric, values: FormData) {
  const weeks = Number(values.get("weeks"));
  const adult = values.get("adult") === "on";

  if (metric === "weight") {
    const checks = Object.fromEntries(weightChecks.map(([field, arg]) => [arg, values.get(field) === "on"]));
    if (!adult || Object.values(checks).includes(false)) {
      throw new Error("All four attestations are required. Speak to a clinician if you’re unsure.");
    }
    return {
      metric,
      checks,
      input: {
        p_height_cm: Number(values.get("height")),
        p_start_kg: Number(values.get("weight")),
        p_loss_kg: Number(values.get("loss")),
        p_weeks: weeks,
      },
    } as const;
  }

  const change = Number(values.get("change"));
  const clinicianGuided = values.get("clinician-guided") === "on";
  if (!adult) throw new Error("Confirm you are at least 18.");
  if (goalMetrics[metric].clinician && !clinicianGuided) {
    throw new Error("Confirm that you set this goal with a clinician before listing.");
  }
  if (!Number.isFinite(change) || change <= 0 || !Number.isInteger(weeks) || weeks <= 0) {
    throw new Error(invalidIndicator);
  }
  return {
    metric,
    checks: { p_clinician_guided: clinicianGuided },
    input: { p_goal_metric: metric, p_goal_change: change, p_weeks: weeks },
  } as const;
}

function readForm(metric: GoalMetric, values: FormData) {
  const name = String(values.get("name") ?? "").trim();
  const cutoff = new Date(`${values.get("cutoff")}:00+08:00`);
  if (!name || !Number.isFinite(cutoff.getTime())) {
    throw new Error("Enter a public alias and a valid Singapore cutoff.");
  }
  const stake = Number(values.get("stake"));
  if (!hostStakes.includes(stake)) throw new Error("Choose one of the available stake amounts.");

  return {
    name,
    cutoff: cutoff.toISOString(),
    stake,
    goal: readGoal(metric, values),
    charity: String(values.get("charity") ?? "").trim() || null,
  };
}

function PublicPreview({ draft, focusHeading }: { draft: Draft; focusHeading: (heading: HTMLHeadingElement | null) => void }) {
  const { goal, name, stake, cutoff } = draft;
  const weeks = goal.input.p_weeks;
  const change = goal.metric === "weight" ? goal.input.p_loss_kg : goal.input.p_goal_change;

  return (
    <section className={styles.preview} aria-labelledby="challenge-preview">
      <p className="eyebrow">Public challenge preview</p>
      <h2 ref={focusHeading} id="challenge-preview" tabIndex={-1}>Will {name} succeed?</h2>
      <p>{goalSummary(goal.metric, change, weeks)}</p>
      <dl className={styles.facts}>
        <div className={styles.previewStake}><dt>Host stake</dt><dd>{formatMoney(stake)}</dd></div>
        <div><dt>Take a side by</dt><dd>{cutoffLabel(cutoff)}</dd></div>
        <div><dt>Goal date</dt><dd>{goalLabel(targetDate(weeks))}</dd></div>
      </dl>
    </section>
  );
}

export function HostForm() {
  const router = useRouter();
  const [metric, setMetric] = useState<GoalMetric>("weight");
  const [weeksInput, setWeeksInput] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitGuard = useRef(false);
  const goalVersion = useRef(0);
  const previewButton = useRef<HTMLButtonElement>(null);
  const focusPreview = useCallback((heading: HTMLHeadingElement | null) => heading?.focus(), []);
  const client = marketClient();
  const guide = goalMetrics[metric];
  const weekCount = Number(weeksInput);
  const showGoalDate = Number.isInteger(weekCount) && weekCount > 0 && weekCount <= 520;

  function pickMetric(next: GoalMetric) {
    setMetric(next);
    setWeeksInput(String(goalMetrics[next].example?.weeks ?? ""));
    setError("");
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitGuard.current) return;
    if (!client) {
      setError("Goal setup is temporarily unavailable.");
      return;
    }
    const version = goalVersion.current;
    submitGuard.current = true;
    setPending(true);
    setError("");
    try {
      const form = readForm(metric, new FormData(event.currentTarget));
      const { goal } = form;
      const check = await client.rpc(goal.metric === "weight" ? "assess_goal" : "assess_indicator", goal.input);
      if (version !== goalVersion.current) return;
      if (check.error?.code === "PGRST202" && goal.metric !== "weight") {
        throw new Error("This indicator’s assessment is temporarily unavailable. Please try again later.");
      }
      if (check.error) throw check.error;
      const result = check.data as Assessment | null;
      if (!result) throw new Error("We couldn’t check your goal. Try again.");
      if (!result.eligible) throw new Error(assessmentError(result, goal.metric));

      const cutoff = Date.parse(form.cutoff);
      const deadline = Date.parse(`${targetDate(goal.input.p_weeks)}T00:00:00+08:00`);
      if (cutoff <= Date.now() || cutoff >= deadline) {
        throw new Error("Choose a cutoff after now and before the goal date.");
      }
      setDraft({ ...form, slug: `goal-${marketIntentId().slice(0, 12)}` });
      setConsent(false);
    } catch (cause) {
      if (version === goalVersion.current) setError(marketErrorMessage(cause, "We couldn’t check your goal. Try again."));
    } finally {
      submitGuard.current = false;
      setPending(false);
    }
  }

  async function open(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent || !draft || !client || submitGuard.current) return;
    submitGuard.current = true;
    setPending(true);
    setError("");
    try {
      await ensureMarketSession(client);
      const { goal } = draft;
      const rpc = goal.metric === "weight" ? "open_market" : "open_indicator_market";
      const opened = await client.rpc(rpc, {
        ...goal.input,
        ...goal.checks,
        p_slug: draft.slug,
        p_challenger_name: draft.name,
        p_stake_percent: draft.stake * 100 / hostBudget,
        p_cutoff_at: draft.cutoff,
        p_is_adult: true,
        p_public_consent: consent,
        p_charity: draft.charity,
      });
      if (opened.error) throw opened.error;
      if (!opened.data?.slug) throw new Error("We couldn’t confirm that your challenge opened. Try again.");
      router.push(`/c/${opened.data.slug}`);
    } catch (cause) {
      setError(marketErrorMessage(cause, "We couldn’t open your challenge. Try again."));
      submitGuard.current = false;
      setPending(false);
    }
  }

  return (
    <>
      <form
        className={styles.form}
        onSubmit={preview}
        // A verdict for inputs that have since changed is dropped rather than shown.
        onInput={() => { goalVersion.current += 1; }}
        hidden={Boolean(draft)}
      >
        <fieldset className={styles.fields}>
          <legend className={styles.sectionTitle}>What do you want to change?</legend>
          <div className="indicator-options">
            {(Object.keys(goalMetrics) as GoalMetric[]).map((value) => (
              <label key={value} className="indicator-option">
                <input
                  type="radio"
                  name="metric"
                  value={value}
                  checked={metric === value}
                  onChange={() => pickMetric(value)}
                />
                <span>
                  {goalMetrics[value].name}
                  <small>{goalMetrics[value].exampleLabel}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <div className={styles.inputs}>
          {metric === "weight" && (
            <>
              <label>Height (cm)<input name="height" type="number" min="0.01" step="any" required /></label>
              <label>Starting weight (kg)<input name="weight" type="number" min="0.01" step="any" required /></label>
            </>
          )}
          <label key={metric}>{guide.amountLabel}
            <input
              name={metric === "weight" ? "loss" : "change"}
              type="number"
              min={metric === "weight" ? "0.01" : "0"}
              max={guide.maxChange ?? undefined}
              step="any"
              defaultValue={guide.example?.change}
              required
            />
          </label>
          <label>Weeks
            <input
              name="weeks"
              type="number"
              min={guide.minWeeks}
              max={guide.maxWeeks ?? undefined}
              step="1"
              value={weeksInput}
              onChange={(event) => setWeeksInput(event.target.value)}
              required
            />
          </label>
        </div>
        <div className="goal-guide">
          <p>{guide.limits}</p>
          {showGoalDate && <p>Goal date · <strong>{goalLabel(targetDate(weekCount))}</strong></p>}
          {guide.notice && <p>{guide.notice}</p>}
          <p className="quiet">{metric === "weight"
            ? "Starting weight, height and attestations are private."
            : "Enter the planned change only. Keep individual readings and test results private."}</p>
          <details>
            <summary>Why these limits</summary>
            <ul>
              {guide.sources.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
                </li>
              ))}
            </ul>
          </details>
        </div>
        <fieldset className={styles.checks}>
          <legend className="eyebrow">Eligibility checks</legend>
          <label className="checkbox"><input type="checkbox" name="adult" />I’m 18 or older.</label>
          {metric === "weight" && weightChecks.map(([field, , label]) => (
            <label className="checkbox" key={field}><input type="checkbox" name={field} />{label}</label>
          ))}
          {guide.clinician && (
            <label className="checkbox" key={metric}>
              <input type="checkbox" name="clinician-guided" />I set this goal with a clinician.
            </label>
          )}
        </fieldset>
        <fieldset className={styles.fields}>
          <legend className={styles.sectionTitle}>Your stake and cutoff</legend>
          <label>
            Public alias
            <input name="name" maxLength={24} autoComplete="nickname" required />
          </label>
          <div className={styles.inputs}>
            <label>
              Host stake
              <select className={styles.moneyInput} name="stake" defaultValue={hostBudget}>
                {hostStakes.map((amount) => (
                  <option key={amount} value={amount}>{formatMoney(amount)}</option>
                ))}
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

      {draft && (
        <form className={styles.form} onSubmit={open}>
          <PublicPreview draft={draft} focusHeading={focusPreview} />
          {draft.charity && <p className="quiet">Private charity nomination · {draft.charity}</p>}
          <label className="checkbox">
            <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            I agree to publish the fields shown in the public preview.
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <p className="quiet">{simulatedMoneyNotice}</p>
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
