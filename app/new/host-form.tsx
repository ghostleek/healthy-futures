"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { chips, cutoffLabel, goalLabel, marketClient, marketIntentId } from "../market";

type Goal = {
  p_height_cm: number;
  p_start_kg: number;
  p_loss_kg: number;
  p_weeks: number;
};

type Listing = Goal & {
  p_slug: string;
  p_challenger_name: string;
  p_stake_percent: number;
  p_cutoff_at: string;
  p_is_adult: boolean;
  p_not_pregnant: boolean;
  p_no_disorder_history: boolean;
  p_no_contraindication: boolean;
  p_charity: string | null;
};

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
  const [listing, setListing] = useState<Listing | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const submitGuard = useRef(false);
  const client = marketClient();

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

    const goal: Goal = {
      p_height_cm: Number(values.get("height")),
      p_start_kg: Number(values.get("weight")),
      p_loss_kg: Number(values.get("loss")),
      p_weeks: Number(values.get("weeks")),
    };

    const isAdult = values.get("adult") === "on";
    const notPregnant = values.get("not-pregnant") === "on";
    const noDisorder = values.get("no-disorder") === "on";
    const noContraindication = values.get("no-contraindication") === "on";
    if (!isAdult || !notPregnant || !noDisorder || !noContraindication) {
      setError("All four attestations are required. Speak to a clinician if you’re unsure.");
      return;
    }

    submitGuard.current = true;
    setPending(true);
    setError("");
    try {
      const check = await client.rpc("assess_goal", goal);
      if (check.error) throw check.error;
      const result = check.data as Assessment | null;
      if (!result?.eligible) {
        setError(result ? eligibilityError(result) : "We couldn’t check your goal. Try again.");
        return;
      }

      const deadline = Date.parse(`${targetDate(goal.p_weeks)}T00:00:00+08:00`);
      if (cutoff.getTime() <= Date.now() || cutoff.getTime() >= deadline) {
        setError("Choose a cutoff after now and before the goal date.");
        return;
      }

      setListing({
        ...goal,
        p_slug: `goal-${marketIntentId().slice(0, 12)}`,
        p_challenger_name: name,
        p_stake_percent: Number(values.get("stake")),
        p_cutoff_at: cutoff.toISOString(),
        p_is_adult: isAdult,
        p_not_pregnant: notPregnant,
        p_no_disorder_history: noDisorder,
        p_no_contraindication: noContraindication,
        p_charity: String(values.get("charity") ?? "").trim() || null,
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
    if (!consent || !listing || !client || submitGuard.current) return;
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

      const opened = await client.rpc("open_market", { ...listing, p_public_consent: consent });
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
      <form className="host-form" onSubmit={preview} hidden={Boolean(listing)}>
        <label>
          Public alias
          <input name="name" maxLength={24} autoComplete="nickname" required />
        </label>
        <p className="quiet">Starting weight, height and attestations are private.</p>
        <div className="host-inputs">
          <label>Height (cm)<input name="height" type="number" min="0.01" step="any" required /></label>
          <label>Starting weight (kg)<input name="weight" type="number" min="0.01" step="any" required /></label>
          <label>Goal loss (kg)<input name="loss" type="number" min="0.01" step="any" required /></label>
          <label>Weeks<input name="weeks" type="number" min="1" step="1" required /></label>
        </div>
        <fieldset>
          <legend className="eyebrow">Eligibility checks</legend>
          <label className="checkbox"><input type="checkbox" name="adult" />I’m 18 or older.</label>
          <label className="checkbox"><input type="checkbox" name="not-pregnant" />I’m not pregnant.</label>
          <label className="checkbox"><input type="checkbox" name="no-disorder" />I have no history of an eating disorder.</label>
          <label className="checkbox"><input type="checkbox" name="no-contraindication" />I know of no medical reason to avoid this goal.</label>
        </fieldset>
        <div className="host-inputs">
          <label>
            Stake (% of 5,000 play chips)
            <select name="stake" defaultValue="100">
              {Array.from({ length: 10 }, (_, index) => (index + 1) * 10).map((percent) => (
                <option key={percent} value={percent}>{percent}%</option>
              ))}
            </select>
          </label>
          <label>Entry cutoff (Singapore time)<input name="cutoff" type="datetime-local" required /></label>
        </div>
        <label>
          Private charity nomination (optional)
          <input name="charity" maxLength={100} />
        </label>
        <p className="quiet">On a miss, any play chips left after Doubt payouts go to its simulated total.</p>
        {error && !listing && <p className="form-error" role="alert">{error}</p>}
        <button className="button button-primary" type="submit" disabled={pending}>
          {pending ? "Checking goal…" : "Preview listing"}
        </button>
      </form>

      {listing && (
        <form className="host-form" onSubmit={open}>
          <p className="eyebrow">Public listing preview</p>
          <h2>Will {listing.p_challenger_name} succeed?</h2>
          <p>{listing.p_loss_kg} kg in {listing.p_weeks} weeks</p>
          <dl className="room-facts">
            <div><dt>Take a side by</dt><dd>{cutoffLabel(listing.p_cutoff_at)}</dd></div>
            <div><dt>Goal date</dt><dd>{goalLabel(targetDate(listing.p_weeks))}</dd></div>
            <div><dt>Stake</dt><dd>{chips(50 * listing.p_stake_percent)} play chips</dd></div>
          </dl>
          <p className="quiet">Private charity nomination · {listing.p_charity || "None"}</p>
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
              setListing(null);
              setError("");
            }}>Edit listing</button>
          </div>
        </form>
      )}
    </>
  );
}
