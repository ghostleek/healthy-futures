import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";

export type Side = "back" | "doubt";

// Each existing ledger unit represents one simulated Singapore dollar.
export const simulatedMoneyNotice = "Simulated Singapore dollars only. No payments or cash value.";
export const hostBudget = 5_000;
export const positionAmounts = [10, 50, 100] as const;
export const initialGuestBalance = 1_000;

type GoalGuide = {
  name: string;
  amountLabel: string;
  unit: string;
  clinician: boolean;
  exampleLabel: string;
  example: { change: number; weeks: number } | null;
  maxChange: number | null;
  minWeeks: number;
  maxWeeks: number | null;
  limits: string;
  notice: string | null;
  sources: Array<{ label: string; url: string }>;
};

// Display copy for the limits enforced in Postgres (assess_goal and assess_indicator).
// The database is the authority; evidence.md explains each number.
export const goalMetrics = {
  weight: {
    name: "Weight loss",
    amountLabel: "Goal loss (kg)",
    unit: "kg",
    clinician: false,
    exampleLabel: "About 0.5 kg a week",
    example: null,
    maxChange: null,
    minWeeks: 1,
    maxWeeks: null,
    limits: "At most 1 kg a week and 10% of your starting weight. Open to a BMI of 23 or more.",
    notice: null,
    sources: [
      { label: "NICE CG189: how much weight to lose", url: "https://www.nice.org.uk/guidance/cg189/ifp/chapter/How-much-weight-should-you-lose" },
      { label: "WHO expert consultation, Lancet 2004: BMI for Asian populations", url: "https://pubmed.ncbi.nlm.nih.gov/14726171/" },
      { label: "SingHealth: how much weight to lose", url: "https://www.healthxchange.sg/how-to-prevent/weight-management/how-much-weight-to-lose-and-how-to-lose-it" },
    ],
  },
  weekly_activity: {
    name: "Weekly physical activity",
    amountLabel: "Extra active minutes a week",
    unit: "minutes a week",
    clinician: false,
    exampleLabel: "60 more minutes a week in 8 weeks",
    example: { change: 60, weeks: 8 },
    maxChange: 300,
    minWeeks: 4,
    maxWeeks: 26,
    limits: "Up to 300 extra minutes a week, adding no more than 30 minutes each week. 4 to 26 weeks.",
    notice: null,
    sources: [
      { label: "WHO 2020 physical activity guidelines, Br J Sports Med", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC7719906/" },
      { label: "ACSM position stand, Med Sci Sports Exerc 2011", url: "https://pubmed.ncbi.nlm.nih.gov/21694556/" },
      { label: "TRIPPA trial in Singapore, Lancet Diabetes Endocrinol 2016", url: "https://doi.org/10.1016/S2213-8587(16)30284-4" },
    ],
  },
  systolic_bp: {
    name: "Systolic blood pressure",
    amountLabel: "Planned decrease (mmHg)",
    unit: "mmHg",
    clinician: true,
    exampleLabel: "5 mmHg lower in 8 weeks",
    example: { change: 5, weeks: 8 },
    maxChange: 10,
    minWeeks: 8,
    maxWeeks: 26,
    limits: "Up to 10 mmHg. 8 to 26 weeks.",
    notice: "Set this with your clinician. Don’t start, stop or change medication for this goal.",
    sources: [
      { label: "DASH trial, N Engl J Med 1997", url: "https://pubmed.ncbi.nlm.nih.gov/9099655/" },
      { label: "DASH subgroup analysis, Arch Intern Med 1999", url: "https://jamanetwork.com/journals/jamainternalmedicine/article-abstract/414643" },
      { label: "ACC/AHA 2019 prevention guideline, Circulation, table 7", url: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8351755/table/T7" },
    ],
  },
  ldl: {
    name: "LDL cholesterol",
    amountLabel: "Planned decrease (mmol/L)",
    unit: "mmol/L",
    clinician: true,
    exampleLabel: "0.5 mmol/L lower in 12 weeks",
    example: { change: 0.5, weeks: 12 },
    maxChange: 1,
    minWeeks: 6,
    maxWeeks: 26,
    limits: "Up to 1.0 mmol/L. 6 to 26 weeks.",
    notice: "Set this with your clinician. Don’t start, stop or change medication for this goal.",
    sources: [
      { label: "AHA/ACC 2018 cholesterol guideline, Circulation", url: "https://doi.org/10.1161/CIR.0000000000000625" },
      { label: "Guideline summary, Am Fam Physician 2019", url: "https://www.aafp.org/pubs/afp/issues/2019/0501/p589.html" },
      { label: "Dietary portfolio trial, JAMA 2011", url: "https://pubmed.ncbi.nlm.nih.gov/21862744/" },
    ],
  },
} satisfies Record<string, GoalGuide>;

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

export async function ensureMarketSession(client: SupabaseClient): Promise<Session> {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (data.session) return data.session;

  const signIn = await client.auth.signInAnonymously();
  if (signIn.error) throw signIn.error;
  if (!signIn.data.session) throw new Error("We couldn’t start a guest session. Try again.");
  return signIn.data.session;
}

export function marketErrorMessage(cause: unknown, fallback = "") {
  return cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
    ? cause.message
    : fallback;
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

export function formatMoney(value: number) {
  return `S$${wholeDollar.format(value)}`;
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
