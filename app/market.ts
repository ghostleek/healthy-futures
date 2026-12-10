import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Side = "back" | "doubt";

export type Position = {
  alias: string;
  chips: number;
};

export type Market = {
  slug: string;
  challenger_name: string;
  loss_kg: number | string;
  weeks: number;
  cutoff_at: string;
  goal_date: string;
  stake_chips: number;
  status: "open" | "locked" | "void";
  back_total: number;
  doubt_total: number;
  participant_count: number;
  backers: Position[];
  doubters: Position[];
  activity: Array<Position & { side: Side; at: string }>;
  revision: number;
  server_now?: string;
};

export type Guest = {
  alias: string | null;
  balance: number;
  side: Side | null;
  is_owner?: boolean;
};

export type Receipt = {
  balance: number;
  side: Side;
  amount: number;
  receipt_id: string;
  revision: number;
};

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

let browser: SupabaseClient | undefined;

export function marketClient() {
  if (!supabaseUrl || !supabaseKey) return null;
  if (typeof window === "undefined") {
    return createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
      },
    });
  }

  browser ??= createClient(supabaseUrl, supabaseKey);
  return browser;
}

export async function readMarket(slug: string) {
  try {
    const client = marketClient();
    if (!client) return { room: null, unavailable: true };
    const { data, error } = await client.from("rooms").select("*").eq("slug", slug).maybeSingle();
    return { room: data as Market | null, unavailable: Boolean(error) };
  } catch {
    return { room: null, unavailable: true };
  }
}

export async function refreshMarket(client: SupabaseClient, slug: string) {
  try {
    const { data } = await client.rpc("lock_if_due", { p_slug: slug });
    if (data?.slug === slug) return data as Market;
  } catch {
    // A read from rooms can still recover the last published revision.
  }
  const { room } = await readMarket(slug);
  return room;
}

export function marketIntentId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const chipNumber = new Intl.NumberFormat("en-SG");

export function chips(value: number) {
  return chipNumber.format(value);
}

const cutoffFormat = new Intl.DateTimeFormat("en-SG", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Singapore",
});

const goalFormat = new Intl.DateTimeFormat("en-SG", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Singapore",
});

export function cutoffLabel(timestamp: string) {
  return `${cutoffFormat.format(new Date(timestamp))} SGT`;
}

export function goalLabel(date: string) {
  return goalFormat.format(new Date(`${date}T12:00:00+08:00`));
}
