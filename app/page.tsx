import Image from "next/image";
import Link from "next/link";
import { readMarket, simulatedMoneyNotice } from "./market";
import { Room } from "./room";
import styles from "./home.module.css";

export const dynamic = "force-dynamic";

export default async function Home() {
  const { room, unavailable } = await readMarket("alex");

  return (
    <main id="main-content">
      <section className={styles.hero} aria-labelledby="home-title" data-enter>
        <div className={styles.copy}>
          <h1 id="home-title">Put your goal <span>on the line.</span></h1>
          <p>Set a health goal. Friends can back you or bet against you. {simulatedMoneyNotice}</p>
          <div className={styles.actions}>
            <Link className="button button-primary" href="/new">Start a challenge <span aria-hidden="true">↗</span></Link>
            <Link className="text-link" href={room ? "/c/alex" : "#alex"}>View Alex’s challenge <span aria-hidden="true">{room ? "↗" : "↓"}</span></Link>
          </div>
        </div>
        <div className={styles.poster}>
          <Image
            className={styles.illustration}
            src="/art/health-futures-duo.svg"
            alt=""
            width={460}
            height={330}
            loading="eager"
            fetchPriority="high"
          />
        </div>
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
