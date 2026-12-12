"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  cutoffLabel, formatMoney, goalLabel, goalSummary, initialGuestBalance, marketClient,
  marketIntentId, positionAmounts, positionErrorMessage, refreshMarket, simulatedMoneyNotice,
  type Guest, type Market, type Position, type Receipt, type Side,
} from "./market";

const sides = ["back", "doubt"] as const;
const sideLabel = { back: "Back", doubt: "Doubt" };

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
  back: "Your pledge goes to the challenger if they succeed.",
  doubt: "Your stake can earn a profit if the challenger misses.",
};

function Team({ side, positions, heading: Heading }: {
  side: Side;
  positions: Position[];
  heading: "h2" | "h3";
}) {
  const title = side === "back" ? "Backers" : "Doubters";
  return (
    <section className={`campaign-team campaign-team-${side}`} aria-label={title}>
      <Heading>{title}</Heading>
      {positions.length ? (
        <ul className="campaign-ledger">
          {positions.map((entry, index) => (
            <li key={`${index}-${entry.alias}`}>
              <span>{entry.alias}</span>
              <strong>{formatMoney(entry.chips)}</strong>
            </li>
          ))}
        </ul>
      ) : <p className="quiet">Nobody on this side yet.</p>}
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
  const isWithdrawn = room.status === "void";
  const closedLabel = isWithdrawn
    ? "Challenge withdrawn. Reserved amounts were returned."
    : "Entries are closed.";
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
        : positionErrorMessage(message));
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
    <section className="room money-room" aria-labelledby="challenge-title">
      <div className="campaign-main" data-enter>
        <header className="campaign-intro">
          <div className="campaign-host">
            {slug === "alex" ? (
              <Image src="/art/health-futures-avatar.svg" alt="" width={78} height={78} className="campaign-portrait" />
            ) : (
              <span className="campaign-portrait campaign-initial" aria-hidden="true">{Array.from(room.challenger_name)[0]}</span>
            )}
            <span>Illustrative challenge</span>
          </div>

          <Title id="challenge-title">Will {room.challenger_name} succeed?</Title>
          <p className="campaign-goal">{goalSummary(room.goal_metric, room.goal_change ?? room.loss_kg, room.weeks)}</p>

          <dl className="campaign-facts">
            <div>
              <dt>Challenger’s stake</dt>
              <dd className="campaign-host-stake">{formatMoney(room.stake_chips)}</dd>
            </div>
            <div>
              <dt>{isOpen ? "Take a side by" : "Entry cutoff"}</dt>
              <dd><time dateTime={room.cutoff_at}>{cutoffLabel(room.cutoff_at)}</time></dd>
            </div>
            <div>
              <dt>Goal date</dt>
              <dd><time dateTime={room.goal_date}>{goalLabel(room.goal_date)}</time></dd>
            </div>
          </dl>
        </header>

        <div className="campaign-panel">
          <div className="campaign-chart" aria-live="polite">
            <div className="campaign-chart-head">
              <span>Simulated SGD</span>
              <span className={`campaign-status${isOpen ? " campaign-status-open" : ""}`}>
                {isWithdrawn ? "Withdrawn" : isOpen ? "Open for entries" : "Entries closed"}
              </span>
            </div>
            <strong className="campaign-total">{formatMoney(stake)}</strong>
            <p className="campaign-total-label">
              {isWithdrawn ? "Committed before withdrawal" : "Committed by guests"}
              {" · "}{room.participant_count} {room.participant_count === 1 ? "person" : "people"}
            </p>
            <div
              className={`campaign-meter${stake ? " campaign-meter-filled" : ""}`}
              role="img"
              aria-label={stake ? `Back ${Math.round(percent)}%, Doubt ${100 - Math.round(percent)}%` : "No money committed yet"}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <dl className="campaign-split">
              {sides.map((side) => (
                <div className={`campaign-split-${side}`} key={side}>
                  <dt>{sideLabel[side]}</dt>
                  <dd>{formatMoney(side === "back" ? room.back_total : room.doubt_total)}</dd>
                </div>
              ))}
            </dl>
          </div>

          {canTakeSide ? (
            <div className="campaign-choices">
              {sides.map((choice) => (
                <div key={choice}>
                  <button
                    className={`button campaign-choice campaign-choice-${choice}`}
                    type="button"
                    disabled={pending || retryOnly || Boolean(guest?.side && guest.side !== choice)}
                    onClick={() => begin(choice)}
                  >
                    {guest?.side === choice ? `Add to ${sideLabel[choice]}` : `${sideLabel[choice]} ${room.challenger_name}`}
                    <span aria-hidden="true">↗</span>
                  </button>
                  <p>{prompts[choice]}</p>
                </div>
              ))}
            </div>
          ) : isWithdrawn && <p className="campaign-closed" role="status">Reserved amounts were returned.</p>}

          {showForm && draft && (
            <form className="position-form campaign-form" onSubmit={submit} ref={form} tabIndex={-1} aria-label="Confirm position">
              <SectionTitle>{sideLabel[draft.side]} {room.challenger_name}</SectionTitle>
              <fieldset disabled={pending || retryOnly}>
                <legend>Choose a simulated amount</legend>
                <p className="quiet">
                  {guest ? `${formatMoney(guest.balance)} available` : `You start with ${formatMoney(initialGuestBalance)}.`}
                </p>
                <div className="amount-buttons">
                  {positionAmounts.map((amount) => (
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
                ? `Reserve ${formatMoney(draft.amount)}. Your pledge goes to the challenger on success or returns to you on a miss.`
                : `Risk ${formatMoney(draft.amount)}. On a miss, you get your stake back and can earn up to ${formatMoney(draft.amount)} in profit.`}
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

          {receipt && !isWithdrawn && (
            <div className="receipt campaign-receipt" role="status" tabIndex={-1} ref={receiptBlock}>
              <strong>{formatMoney(receipt.amount)} reserved</strong>
              <span>{sideLabel[receipt.side]} · {formatMoney(receipt.balance)} available</span>
            </div>
          )}

          <div className="campaign-share">
            <button className="button" type="button" onClick={copyLink}>Copy challenge link</button>
            {firstPage && <Link className="text-link" href={roomLink}>Open challenge</Link>}
            <span role="status">{shareStatus}</span>
          </div>
        </div>
      </div>

      <div className="campaign-history">
        <div className="campaign-teams">
          {sides.map((side) => (
            <Team
              key={side}
              side={side}
              positions={(side === "back" ? room.backers : room.doubters) ?? []}
              heading={SectionTitle}
            />
          ))}
        </div>

        {room.activity?.length > 0 && (
          <section className="campaign-activity" aria-label="Latest activity">
            <SectionTitle>Latest activity</SectionTitle>
            <ul className="campaign-ledger">
              {room.activity.slice(0, 5).map((entry, index) => (
                <li key={`${entry.at}-${index}`}>
                  <span>{entry.alias} {entry.side === "back" ? "backed" : "doubted"}</span>
                  <strong>{formatMoney(entry.chips)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {guest?.is_owner && !isWithdrawn && (
        <div className="position-form">
          {voidConfirm ? (
            <>
              <p>Return every reserved amount and close the challenge.</p>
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
