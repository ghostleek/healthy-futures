"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  cutoffLabel, formatMoney, goalLabel, goalSummary, marketClient, marketIntentId, refreshMarket, simulatedMoneyNotice,
  type Guest, type Market, type Position, type Receipt, type Side,
} from "./market";

const amounts = [10, 50, 100];

type Intent = {
  p_slug: string;
  p_side: Side;
  p_amount: number;
  p_alias: string;
  p_intent_id: string;
  p_is_adult: boolean;
};

type Draft = {
  side: Side;
  amount: number;
  alias: string;
  adult: boolean;
};

const prompts = {
  back: "Pay your pledge if the challenger succeeds.",
  doubt: "Risk a stake for a possible profit if the challenger misses.",
};

const positionErrors: Record<string, string> = {
  "Sign in before placing chips.": "Sign in before taking a side.",
  "Choose Back or Doubt and 10, 50 or 100 chips.": "Choose Back or Doubt and S$10, S$50 or S$100.",
  "Your wallet does not have enough play chips.": "Your simulated balance is too low for this amount.",
};

function Team({ side, positions, total, heading: Heading }: {
  side: Side;
  positions: Position[];
  total: number;
  heading: "h2" | "h3";
}) {
  return (
    <section className={`team team-${side}`} aria-label={side === "back" ? "Betting for" : "Betting against"}>
      <div className="team-title">
        <Heading>{side === "back" ? "Betting for" : "Betting against"}</Heading>
        <span>{formatMoney(total)}</span>
      </div>
      {positions.length ? (
        <ul className="position-list">
          {positions.map((entry, index) => (
            <li key={`${index}-${entry.alias}`}>
              <span>{entry.alias}</span>
              <span className="chip-count">{formatMoney(entry.chips)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="empty-side">No positions yet.</p>}
    </section>
  );
}

export function Room({ initialRoom, initialClock, firstPage = false }: {
  initialRoom: Market;
  initialClock: number;
  firstPage?: boolean;
}) {
  const [room, setRoom] = useState(initialRoom);
  const [guest, setGuest] = useState<Guest | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [retryOnly, setRetryOnly] = useState(false);
  const [clock, setClock] = useState(initialClock);
  const [clockOffset, setClockOffset] = useState(() => initialClock - Date.now());
  const [voidConfirm, setVoidConfirm] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState("");
  const intent = useRef<Intent | null>(null);
  const sending = useRef(false);
  const guestVersion = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const receiptBlock = useRef<HTMLDivElement>(null);
  const { slug } = initialRoom;

  const publishMarket = useCallback((next: Market) => {
    const serverNow = next.server_now ? Date.parse(next.server_now) : NaN;
    if (Number.isFinite(serverNow)) {
      setClock(serverNow);
      setClockOffset(serverNow - Date.now());
    }
    setRoom((current) => Number(next.revision) >= Number(current.revision) ? next : current);
  }, []);

  useEffect(() => {
    const client = marketClient();
    if (!client) return;
    let active = true;
    let connected = false;

    function publish(next: Market) {
      if (!active) return;
      publishMarket(next);
      if (next.status === "void") void restoreGuest();
    }

    async function refresh() {
      const next = await refreshMarket(client!, slug);
      if (next) publish(next);
    }

    async function restoreGuest() {
      const started = guestVersion.current;
      const { data } = await client!.auth.getSession();
      if (!data.session || !active) return;

      const guestPosition = await client!.rpc("get_my_position", { p_slug: slug });
      if (active && started === guestVersion.current && guestPosition.data) {
        setGuest(guestPosition.data as Guest);
      }
    }

    const channel = client.channel(`room:${slug}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "rooms",
        filter: `slug=eq.${slug}`,
      }, ({ new: changed }) => publish(changed as Market))
      .subscribe((status) => {
        connected = status === "SUBSCRIBED";
        if (connected) void refresh();
      });

    function reconnect() {
      if (document.visibilityState === "hidden") return;
      void refresh();
      void restoreGuest();
    }

    reconnect();
    window.addEventListener("online", reconnect);
    document.addEventListener("visibilitychange", reconnect);

    const fallback = window.setInterval(() => {
      if (!connected && document.visibilityState === "visible") void refresh();
    }, 5_000);

    return () => {
      active = false;
      window.removeEventListener("online", reconnect);
      document.removeEventListener("visibilitychange", reconnect);
      window.clearInterval(fallback);
      void client.removeChannel(channel);
    };
  }, [publishMarket, slug]);

  useEffect(() => {
    if (room.status !== "open") return;
    const client = marketClient();
    const deadline = Date.parse(room.cutoff_at);
    let timer: number;

    function updateClock() {
      const now = Date.now() + clockOffset;
      setClock(now);
      if (now < deadline) {
        schedule();
        return;
      }
      if (client) {
        void refreshMarket(client, slug).then((next) => {
          if (next) publishMarket(next);
        });
      }
    }

    function schedule() {
      const wait = Math.max(0, deadline - (Date.now() + clockOffset));
      timer = window.setTimeout(updateClock, Math.min(wait + 50, 2_147_483_647));
    }

    schedule();
    return () => window.clearTimeout(timer);
  }, [clockOffset, publishMarket, room.cutoff_at, room.status, slug]);

  const stake = room.back_total + room.doubt_total;
  const percent = stake ? (room.back_total / stake) * 100 : 0;
  const isOpen = room.status === "open" && Date.parse(room.cutoff_at) > clock;
  const canTakeSide = isOpen && !guest?.is_owner;
  const closedLabel = room.status === "void" ? "Challenge withdrawn. Reserved amounts returned." : "Positions closed";
  const roomLink = `/c/${slug}`;

  function begin(side: Side) {
    if (pending || retryOnly) return;
    if (intent.current && draft?.side === side) {
      form.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
      return;
    }

    intent.current = null;
    setError("");
    setReceipt(null);
    setDraft({ side, amount: 50, alias: guest?.alias ?? "", adult: Boolean(guest?.alias) });
    requestAnimationFrame(() => form.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || sending.current) return;

    const client = marketClient();
    if (!client) {
      setError("This room is temporarily unavailable.");
      return;
    }

    const alias = (guest?.alias ?? draft.alias).trim();
    const adult = Boolean(guest?.alias) || draft.adult;
    if (!alias || !adult) {
      setError("Add a public alias and confirm that you’re 18 or older.");
      return;
    }

    const previous = intent.current;
    const isRetry = previous?.p_side === draft.side
      && previous.p_alias === alias
      && previous.p_amount === draft.amount;
    if (!isOpen && !isRetry) {
      setError(closedLabel);
      return;
    }

    const payload: Intent = {
      p_slug: slug,
      p_side: draft.side,
      p_amount: draft.amount,
      p_alias: alias,
      p_intent_id: isRetry ? previous.p_intent_id : marketIntentId(),
      p_is_adult: adult,
    };

    intent.current = payload;
    sending.current = true;
    setPending(true);
    setError("");

    let placementStarted = false;
    try {
      const session = await client.auth.getSession();
      if (session.error) throw session.error;
      if (!session.data.session) {
        const signIn = await client.auth.signInAnonymously();
        if (signIn.error) throw signIn.error;
      }

      placementStarted = true;
      const { data, error: betError } = await client.rpc("place_bet", payload);
      if (betError) throw betError;
      if (!data || typeof data !== "object" || !("receipt_id" in data)) {
        throw new Error("We couldn’t load your receipt. Retry to retrieve it.");
      }

      const accepted = data as Receipt;
      guestVersion.current += 1;
      setReceipt(accepted);
      setGuest({ alias, balance: accepted.balance, side: accepted.side });
      setDraft(null);
      setRetryOnly(false);
      intent.current = null;
      requestAnimationFrame(() => receiptBlock.current?.focus());

      const next = await refreshMarket(client, slug);
      if (next) publishMarket(next);
    } catch (cause) {
      const message = cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
        ? cause.message
        : "";
      const uncertain = placementStarted
        && (!message || /fetch|network|load failed|load your receipt|timeout|connection|gateway/i.test(message));
      setRetryOnly(uncertain);
      setError(uncertain || !message
        ? "We couldn’t confirm your position. Retry to check."
        : positionErrors[message] ?? message);
    } finally {
      sending.current = false;
      setPending(false);
    }
  }

  async function copyLink() {
    const url = new URL(roomLink, window.location.origin).href;
    try {
      await navigator.clipboard.writeText(url);
      setShareStatus("Challenge link copied.");
    } catch {
      setShareStatus(url);
    }
  }

  async function withdraw() {
    const client = marketClient();
    if (!client || voiding || !guest?.is_owner) return;
    setVoiding(true);
    setVoidError("");
    try {
      const { data, error } = await client.rpc("void_market", { p_slug: slug });
      if (error) throw error;
      if (data?.status !== "void") throw new Error("The withdrawal could not be confirmed.");
      publishMarket(data as Market);
      setVoidConfirm(false);
    } catch (cause) {
      const message = cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
        ? cause.message
        : "The withdrawal could not be confirmed.";
      setVoidError(message);
    } finally {
      setVoiding(false);
    }
  }

  const Title = firstPage ? "h2" : "h1";
  const SectionTitle = firstPage ? "h3" : "h2";
  const showForm = draft && (isOpen || intent.current);

  return (
    <section className="room" aria-labelledby="challenge-title">
      <div className="room-heading">
        <div className="challenger">
          <Image src="/art/health-futures-avatar.svg" alt="" width={105} height={105} className="avatar" />
          <div>
            <p className="eyebrow">Illustrative challenge</p>
            <Title id="challenge-title">Will {room.challenger_name} succeed?</Title>
            <p className="goal">{goalSummary(room.goal_metric, room.goal_change ?? room.loss_kg, room.weeks)}</p>
          </div>
        </div>
        <div className="pot" aria-live="polite">
          <span className="eyebrow">Total betting pot</span>
          <strong className="pot-number">{formatMoney(stake)}</strong>
          <span className="quiet">{room.status === "void" ? "Recorded guest stakes" : "Simulated guest stakes"} · {room.participant_count} {room.participant_count === 1 ? "person" : "people"}</span>
        </div>
      </div>

      <dl className="room-facts">
        <div>
          <dt>{isOpen ? "Take a side by" : "Cutoff"}</dt>
          <dd><time dateTime={room.cutoff_at}>{cutoffLabel(room.cutoff_at)}</time></dd>
        </div>
        <div>
          <dt>Goal date</dt>
          <dd><time dateTime={room.goal_date}>{goalLabel(room.goal_date)}</time></dd>
        </div>
        <div>
          <dt>Challenger’s stake</dt>
          <dd>{formatMoney(room.stake_chips)}</dd>
        </div>
      </dl>
      <p className="quiet">{simulatedMoneyNotice}</p>

      {canTakeSide ? (
        <div className="decision-grid">
          {(["back", "doubt"] as const).map((choice) => (
            <div key={choice}>
              <button
                className={`button decision-button decision-${choice}`}
                type="button"
                disabled={pending || retryOnly || Boolean(guest?.side && guest.side !== choice)}
                onClick={() => begin(choice)}
              >
                {guest?.side === choice
                  ? choice === "back" ? "Add to Back" : "Add to Doubt"
                  : `${choice === "back" ? "Back" : "Doubt"} ${room.challenger_name}`}
                <span aria-hidden="true">↗</span>
              </button>
              <p className="quiet">{prompts[choice]}</p>
            </div>
          ))}
        </div>
      ) : !isOpen && <p className="closed-note" role="status">{closedLabel}</p>}

      {showForm && draft && (
        <form className="position-form" onSubmit={submit} ref={form} tabIndex={-1} aria-label="Confirm position">
          <SectionTitle>{draft.side === "back" ? "Back" : "Doubt"} {room.challenger_name}</SectionTitle>
          <fieldset disabled={pending || retryOnly} className="amounts">
            <legend>Simulated stake</legend>
            <div className="amount-buttons">
              {amounts.map((amount) => (
                <button
                  className="button amount-button"
                  type="button"
                  key={amount}
                  aria-pressed={draft.amount === amount}
                  onClick={() => setDraft({ ...draft, amount })}
                >{formatMoney(amount)}</button>
              ))}
            </div>
          </fieldset>
          <p>{draft.side === "back"
            ? `Reserve ${formatMoney(draft.amount)}. Under the simulated rules, the pledge goes to the challenger on success and returns to you on a miss.`
            : `Risk ${formatMoney(draft.amount)}. Under the simulated rules, a miss returns your stake and can award up to ${formatMoney(draft.amount)} in profit.`}
          </p>
          {!guest?.alias && (
            <div className="identity-fields">
              <label>
                Public alias
                <input
                  name="alias"
                  autoComplete="nickname"
                  maxLength={24}
                  required
                  value={draft.alias}
                  disabled={pending || retryOnly}
                  onChange={(event) => setDraft({ ...draft, alias: event.target.value })}
                />
              </label>
              <label className="checkbox">
                <input
                  type="checkbox"
                  required
                  checked={draft.adult}
                  disabled={pending || retryOnly}
                  onChange={(event) => setDraft({ ...draft, adult: event.target.checked })}
                />
                I’m 18 or older.
              </label>
            </div>
          )}
          {error && <p role="alert" className="form-error">{error}</p>}
          <p className="quiet">{simulatedMoneyNotice}</p>
          <div className="form-actions">
            <button className="button button-primary" type="submit" disabled={pending}>
              {pending ? "Confirming…" : retryOnly ? "Retry confirmation" : `Confirm ${formatMoney(draft.amount)}`}
            </button>
            <button className="button" type="button" disabled={pending || retryOnly} onClick={() => {
              setDraft(null);
              setError("");
              intent.current = null;
            }}>Cancel</button>
          </div>
        </form>
      )}

      {receipt && room.status !== "void" && (
        <div className="receipt" role="status" tabIndex={-1} ref={receiptBlock}>
          <strong>{formatMoney(receipt.amount)} reserved</strong>
          <span>{receipt.side === "back" ? "Back" : "Doubt"} · {formatMoney(receipt.balance)} simulated balance</span>
        </div>
      )}

      <div className="team-grid">
        <Team side="back" positions={room.backers ?? []} total={room.back_total} heading={SectionTitle} />
        <Team side="doubt" positions={room.doubters ?? []} total={room.doubt_total} heading={SectionTitle} />
      </div>

      {stake > 0 && (
        <div className="chip-share">
          <span className="eyebrow">Share of simulated stakes</span>
          <div className="chip-bar" aria-label={`Back ${Math.round(percent)}%, Doubt ${100 - Math.round(percent)}%`} role="img">
            <span style={{ width: `${percent}%` }} />
          </div>
        </div>
      )}

      {room.activity?.length > 0 && (
        <section className="activity" aria-label="Latest activity">
          <SectionTitle>Latest activity</SectionTitle>
          <ul>
            {room.activity.slice(0, 5).map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <span>{entry.alias} {entry.side === "back" ? "backed" : "doubted"}</span>
                <span>{formatMoney(entry.chips)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="share-row">
        <button className="button" type="button" onClick={copyLink}>Copy challenge link</button>
        {firstPage && <Link className="text-link" href={roomLink}>Open challenge</Link>}
        <span role="status" className="quiet">{shareStatus}</span>
      </div>

      {guest?.is_owner && room.status !== "void" && (
        <div className="position-form">
          {voidConfirm ? (
            <>
              <p>Return all reserved simulated amounts and close the challenge.</p>
              {voidError && <p className="form-error" role="alert">{voidError}</p>}
              <div className="form-actions">
                <button className="button" type="button" disabled={voiding} onClick={withdraw}>
                  {voiding ? "Withdrawing…" : "Confirm withdrawal"}
                </button>
                <button className="button" type="button" disabled={voiding} onClick={() => setVoidConfirm(false)}>Cancel</button>
              </div>
            </>
          ) : (
            <button className="button" type="button" onClick={() => setVoidConfirm(true)}>Withdraw challenge</button>
          )}
        </div>
      )}
    </section>
  );
}
