import Image from "next/image";
import Link from "next/link";
import { readMarket, simulatedMoneyNotice } from "./market";
import { Room } from "./room";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { room, unavailable } = await readMarket("alex");

  return (
    <main id="main-content">
      <section className="hero" aria-labelledby="home-title" data-enter>
        <div className="hero-copy">
          <h1 id="home-title">Will you win the bet on your health?</h1>
          <p>Or lose your physique, $ and rep?</p>
          <p className="hero-explainer">Set a health goal. Friends can back or doubt you. {simulatedMoneyNotice}</p>
          <div className="hero-actions">
            <Link className="button button-primary" href="/new">Make a promise <span aria-hidden="true">↗</span></Link>
            <Link className="button" href={room ? "/c/alex" : "#alex"}>View Alex’s challenge</Link>
          </div>
        </div>
        <Image
          className="hero-art"
          src="/art/health-futures-duo.svg"
          alt=""
          width={460}
          height={330}
          priority
        />
      </section>

      <div id="alex" className="featured-room">
        {room ? <Room initialRoom={room} initialClock={Date.now()} firstPage /> : (
          <section className="notice" aria-label="Challenge availability">
            <h2>Will Alex succeed?</h2>
            <p>{unavailable ? "The room is temporarily unavailable." : "The room is opening soon."}</p>
          </section>
        )}
      </div>
    </main>
  );
}
