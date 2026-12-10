import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type Side = "back" | "doubt";

// Each existing ledger unit is one simulated Singapore dollar.
export const positionAmounts = [10, 50, 100] as const;
export const hostBudget = 5_000;
export const initialGuestBalance = 1_000;

export const goalMetrics = {
  weight: { name: "Weight loss", amountLabel: "Goal loss (kg)", clinician: false },
  ldl: { name: "LDL cholesterol", amountLabel: "Planned decrease (mmol/L)", clinician: true },
  systolic_bp: { name: "Systolic blood pressure", amountLabel: "Planned decrease (mmHg)", clinician: true },
  weekly_activity: { name: "Weekly physical activity", amountLabel: "Additional active minutes per week", clinician: false },
} as const;

export type GoalMetric = keyof typeof goalMetrics;

export type Position = {
  alias: string;
  chips: number;
};

export type Market = {
  slug: string;
  challenger_name: string;
  loss_kg: number | string | null;
  goal_metric?: GoalMetric;
  goal_change?: number | string;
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

export function goalSummary(metric: GoalMetric | undefined, change: number | string | null, weeks: number) {
  const duration = `${weeks} ${weeks === 1 ? "week" : "weeks"}`;
  switch (metric) {
    case "ldl":
      return `Lower LDL cholesterol by ${change} mmol/L in ${duration}`;
    case "systolic_bp":
      return `Lower systolic blood pressure by ${change} mmHg in ${duration}`;
    case "weekly_activity":
      return `Add ${change} minutes of activity per week in ${duration}`;
    default:
      return `Lose ${change} kg in ${duration}`;
  }
}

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

const wholeDollar = new Intl.NumberFormat("en-SG", { maximumFractionDigits: 0 });

export function formatMoney(amount: number) {
  return `S$${wholeDollar.format(amount)}`;
}

export function positionErrorMessage(message: string) {
  switch (message) {
    case "Sign in before placing chips.":
      return "Sign in before taking a side.";
    case "Choose Back or Doubt and 10, 50 or 100 chips.":
      return `Choose Back or Doubt and an amount (${positionAmounts.map(formatMoney).join(", ")}).`;
    case "Your wallet does not have enough play chips.":
      return "Your simulated balance is too low for this amount.";
    default:
      return message;
  }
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
