"use client";

import type { Session } from "@supabase/supabase-js";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  cutoffLabel, ensureMarketSession, formatMoney, goalLabel, goalSummary, initialGuestBalance, marketClient,
  marketErrorMessage, marketIntentId, positionAmounts, positionErrorMessage, refreshMarket, simulatedMoneyNotice,
  type Guest, type Market, type Position, type Receipt, type Side,
} from "./market";
import "./room-money.css";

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
};

type PendingPosition = { payload: Intent; actorId: string };

const prompts = {
  back: "Your pledge goes to the challenger if they succeed.",
  doubt: "Your stake can earn a profit if the challenger misses.",
};

function Ledger({ title, className, positions, heading: Heading }: {
  title: string;
  className: string;
  positions: (Position & { side?: Side; at?: string })[];
  heading: "h2" | "h3";
}) {
  return (
    <section className={className} aria-label={title}>
      <Heading>{title}</Heading>
      {positions.length ? (
        <ul className="campaign-ledger">
          {positions.map((entry, index) => (
            <li key={`${entry.at ?? entry.alias}-${index}`}>
              <span>{entry.alias}{entry.side && (entry.side === "back" ? " backed" : " doubted")}</span>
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
  const [{ room, clock, clockOffset }, setLive] = useState(() => ({
    room: initialRoom,
    clock: initialClock,
    clockOffset: initialClock - Date.now(),
    serverSample: -Infinity,
  }));
  const [guest, setGuest] = useState<Guest | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState("");
  const [shareStatus, setShareStatus] = useState("");
  const [pending, setPending] = useState(false);
  const [retry, setRetry] = useState<PendingPosition | null>(null);
  const [voidConfirm, setVoidConfirm] = useState(false);
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState("");
  const sending = useRef(false);
  const guestVersion = useRef(0);
  const form = useRef<HTMLFormElement>(null);
  const receiptBlock = useRef<HTMLDivElement>(null);
  const { slug } = initialRoom;
  const deadline = Date.parse(room.cutoff_at);
  const isOpen = room.status === "open" && deadline > clock;

  const publishMarket = useCallback((room: Market) => {
    const serverSample = Date.parse(room.server_now ?? "");
    const receivedAt = Date.now();
    setLive((current) => {
      if (Number(room.revision) < Number(current.room.revision)) return current;
      if (!Number.isFinite(serverSample) || serverSample <= current.serverSample) return { ...current, room };
      return { room, clock: serverSample, clockOffset: serverSample - receivedAt, serverSample };
    });
  }, []);

  const updateRoom = useCallback(async () => {
    const client = marketClient();
    if (client) {
      const next = await refreshMarket(client, slug);
      if (next) publishMarket(next);
    }
  }, [publishMarket, slug]);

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

    const refresh = async () => {
      const next = await refreshMarket(client, slug);
      if (next) publish(next);
    };

    const restoreGuest = async () => {
      const started = ++guestVersion.current;
      const { data } = await client.auth.getSession();
      if (!data.session || !active) return;

      const guestPosition = await client.rpc("get_my_position", { p_slug: slug });
      if (active && started === guestVersion.current && guestPosition.data) {
        setGuest(guestPosition.data as Guest);
      }
    };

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
    if (!isOpen) return;
    let timer: number;

    function schedule() {
      const now = Date.now();
      const wait = deadline - (now + clockOffset);
      if (wait > 0) {
        timer = window.setTimeout(schedule, Math.min(wait + 50, 2_147_483_647));
      } else {
        setLive((current) => ({ ...current, clock: now + current.clockOffset }));
        void updateRoom();
      }
    }

    schedule();
    return () => window.clearTimeout(timer);
  }, [clockOffset, deadline, isOpen, updateRoom]);

  const stake = room.back_total + room.doubt_total;
  const percent = stake ? (room.back_total / stake) * 100 : 0;
  const canTakeSide = isOpen && !guest?.is_owner;
  const isWithdrawn = room.status === "void";
  const draftLocked = pending || retry !== null;
  const roomLink = `/c/${slug}`;

  function begin(side: Side) {
    if (draftLocked) return;
    if (draft?.side !== side) {
      setError("");
      setReceipt(null);
      setDraft({ side, amount: 50 });
    }
    requestAnimationFrame(() => form.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || sending.current || (!isOpen && !retry)) return;

    const client = marketClient();
    if (!client) {
      setError("This room is temporarily unavailable.");
      return;
    }

    const fields = new FormData(event.currentTarget);
    const alias = (guest?.alias ?? String(fields.get("alias") ?? "")).trim();
    const adult = Boolean(guest?.alias) || fields.has("adult");
    if (!retry && (!alias || !adult)) {
      setError("Add a public alias and confirm that you’re 18 or older.");
      return;
    }

    sending.current = true;
    setPending(true);
    setError("");

    let sent = retry;
    try {
      let session: Session | null;
      if (retry) {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        session = data.session;
        if (!session || session.user.id !== retry.actorId) {
          setError("Return to the account that submitted this position to check it.");
          return;
        }
      } else {
        session = await ensureMarketSession(client);
      }
      sent = retry ?? {
        actorId: session.user.id,
        payload: {
          p_slug: slug,
          p_side: draft.side,
          p_amount: draft.amount,
          p_alias: alias,
          p_intent_id: marketIntentId(),
          p_is_adult: adult,
        },
      };
      // The server deduplicates within an actor, so bind the request to the checked session.
      const { data, error: betError, status } = await client.rpc("place_bet", sent.payload)
        .setHeader("Authorization", `Bearer ${session.access_token}`);
      if (betError && status >= 400 && status < 500 && status !== 408 && status !== 429) {
        if (!retry || betError.code === "P0001") setRetry(null);
        setError(positionErrorMessage(marketErrorMessage(betError, "Your position was rejected.")));
        return;
      }
      if (betError) throw betError;
      if (!data?.receipt_id) throw new Error("Missing position receipt.");

      const accepted = data as Receipt;
      guestVersion.current += 1;
      setReceipt(accepted);
      setGuest({ alias: guest?.alias ?? sent.payload.p_alias, balance: accepted.balance, side: accepted.side });
      setDraft(null);
      setRetry(null);
      requestAnimationFrame(() => receiptBlock.current?.focus());

      void updateRoom();
    } catch (cause) {
      setRetry(sent);
      setError(sent
        ? "We couldn’t confirm your position. Retry to check."
        : marketErrorMessage(cause, "We couldn’t start your session. Try again."));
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
      setVoidError(marketErrorMessage(cause, "The withdrawal could not be confirmed."));
    } finally {
      setVoiding(false);
    }
  }

  const Title = firstPage ? "h2" : "h1";
  const SectionTitle = firstPage ? "h3" : "h2";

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
                    disabled={draftLocked || Boolean(guest?.side && guest.side !== choice)}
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

          {draft && (isOpen || draftLocked) && (
            <form key={draft.side} className="position-form campaign-form" onSubmit={submit} ref={form} tabIndex={-1} aria-label="Confirm position">
              <SectionTitle>{sideLabel[draft.side]} {room.challenger_name}</SectionTitle>
              <fieldset disabled={draftLocked}>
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
                      disabled={draftLocked}
                    />
                  </label>
                  <label className="checkbox">
                    <input
                      name="adult"
                      type="checkbox"
                      required
                      disabled={draftLocked}
                    />
                    I’m 18 or older.
                  </label>
                </div>
              )}
              {error && <p role="alert" className="form-error">{error}</p>}
              <p className="quiet">{simulatedMoneyNotice}</p>
              <div className="form-actions">
                <button className="button button-primary" type="submit" disabled={pending}>
                  {pending ? "Confirming…" : retry ? "Retry confirmation" : `Confirm ${formatMoney(draft.amount)}`}
                </button>
                <button className="button" type="button" disabled={draftLocked} onClick={() => setDraft(null)}>Cancel</button>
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
            <Ledger
              key={side}
              title={side === "back" ? "Backers" : "Doubters"}
              className={`campaign-team campaign-team-${side}`}
              positions={(side === "back" ? room.backers : room.doubters) ?? []}
              heading={SectionTitle}
            />
          ))}
        </div>

        {room.activity?.length > 0 && (
          <Ledger title="Latest activity" className="campaign-activity" positions={room.activity.slice(0, 5)} heading={SectionTitle} />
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
