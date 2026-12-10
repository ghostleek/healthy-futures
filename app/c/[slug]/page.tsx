import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { cache } from "react";
import { readMarket } from "../../market";
import { Room } from "../../room";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };
const getMarket = cache(readMarket);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { room } = await getMarket(slug);
  return { title: room ? `Will ${room.challenger_name} succeed?` : "Challenge" };
}

export default async function ChallengePage({ params }: Props) {
  const { slug } = await params;
  const { room, unavailable } = await getMarket(slug);
  if (unavailable) return (
    <main id="main-content" className="notice">
      <h1>Challenge temporarily unavailable</h1>
      <p>Refresh this page in a moment.</p>
    </main>
  );
  if (!room) notFound();

  return (
    <main id="main-content" className="challenge-page">
      <Room key={slug} initialRoom={room} initialClock={Date.now()} />
    </main>
  );
}
