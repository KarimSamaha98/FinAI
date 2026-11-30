import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";
import { BucketGranularitySchema } from "./reporting.js";

export const AccountTypeSchema = z.enum(["checking", "credit", "investment", "cash", "other"]);
export type AccountType = z.infer<typeof AccountTypeSchema>;

/**
 * Account colours, in the order new accounts are given them. Each account is
 * marked by a solid square in its colour (lists, pickers, transaction rows),
 * so the eight are clearly different hues that stay apart for colour-blind
 * people when paired with the account's name and icon: blue, green, violet,
 * amber, teal, pink, red, slate. All keep a white icon at >= 4.5:1. People can
 * still pick any custom colour; these are only the defaults. Keep in sync with
 * supabase/migrations/20261129130000_distinct_account_colors.sql.
 */
export const CARD_COLOR_PALETTE = ["#2563eb", "#15803d", "#7c3aed", "#a16207", "#0f766e", "#db2777", "#dc2626", "#475569"] as const;

export const CardColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Card colour must be a hex colour like #1e3a5f")
  .transform((value) => value.toLowerCase());

export const AccountSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  name: z.string().min(1).max(80),
  type: AccountTypeSchema,
  institution: z.string().max(80).nullable(),
  currencyCode: CurrencyCodeSchema,
  startingBalance: z.number(),
  balanceAsOf: z.string().date(),
  // Bumped only when startingBalance/balanceAsOf actually change (account
  // creation, or a targeted update) — distinct from updatedAt, which any
  // field edit (rename, currency change, archive) also bumps.
  balanceUpdatedAt: z.string().datetime(),
  isArchived: z.boolean(),
  cardColor: z.string(),
  /** Short-lived signed URL for the uploaded card photo; when set, the UI shows it instead of cardColor. */
  cardImageUrl: z.string().url().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type Account = z.infer<typeof AccountSchema>;

export const CreateAccountInputSchema = AccountSchema.pick({
  name: true,
  type: true,
  institution: true,
  currencyCode: true,
  startingBalance: true,
  balanceAsOf: true,
}).extend({
  // Optional on create: the server picks the next palette colour when omitted.
  cardColor: CardColorSchema.optional(),
});
export type CreateAccountInput = z.infer<typeof CreateAccountInputSchema>;

export const UpdateAccountInputSchema = CreateAccountInputSchema.partial().extend({
  id: z.string().uuid(),
  isArchived: z.boolean().optional(),
});
export type UpdateAccountInput = z.infer<typeof UpdateAccountInputSchema>;

/**
 * All computed on read from the account's transactions (see AccountsService)
 * — never stored. balanceAsOf on the underlying Account is the cutoff: only
 * transactions dated after it contribute to balance, since the
 * starting_balance snapshot already reflects everything up to that date.
 * lastTransactionUpdatedAt is null when the account has no transactions yet;
 * lastBalanceUpdatedAt (= the account's own balanceUpdatedAt) is always set.
 */
export const AccountSummarySchema = AccountSchema.extend({
  balance: z.number(),
  /**
   * The currency `balance` is expressed in. Normally the account's own
   * currency; a multi-currency account is reported in the home currency (its
   * transactions span currencies, so its balance is the home-currency total).
   */
  balanceCurrencyCode: CurrencyCodeSchema,
  /**
   * `balance` converted to the user's home currency, so mixed-currency
   * selections can be summed. Equals `balance` when it already is home
   * currency. When a required rate can't be resolved the endpoint fails
   * (FX_UNAVAILABLE) rather than dropping the account from totals.
   */
  homeBalance: z.number(),
  lastTransactionDate: z.string().date().nullable(),
  lastTransactionUpdatedAt: z.string().datetime().nullable(),
  lastBalanceUpdatedAt: z.string().datetime(),
});
export type AccountSummary = z.infer<typeof AccountSummarySchema>;

/**
 * Net worth — total balance across every non-archived account, in the user's
 * home currency, computed on read (never stored). Per-account balances follow
 * the same formula as AccountSummary.balance — starting_balance plus
 * transactions dated strictly after balance_as_of — but are reported in the
 * account's OWN currency (like the Transaction screen's account carousel);
 * only `total` is converted to home currency. When a required rate can't be
 * resolved the endpoint fails outright (FX_UNAVAILABLE) rather than dropping
 * amounts silently. asOf is the server-local date the point-in-time total is
 * labeled with; the total itself includes every counting transaction,
 * future-dated ones included, exactly like AccountSummary.balance does.
 */
export const NetWorthAccountSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  institution: z.string().nullable(),
  type: AccountTypeSchema,
  currencyCode: CurrencyCodeSchema,
  balance: z.number(),
  /** The account's colour, for its mark. */
  cardColor: z.string(),
});
export type NetWorthAccount = z.infer<typeof NetWorthAccountSchema>;

export const NetWorthSchema = z.object({
  asOf: z.string().date(),
  homeCurrencyCode: CurrencyCodeSchema,
  total: z.number(),
  accounts: z.array(NetWorthAccountSchema),
});
export type NetWorth = z.infer<typeof NetWorthSchema>;

/**
 * Net worth over time: one point per bucket (adaptive granularity, same
 * daily/weekly/monthly rules as the reporting timeseries), each point the
 * total balance of every non-archived account at the bucket's end, in home
 * currency. Each account contributes 0 before its balance_as_of ("births"
 * at the starting-balance snapshot date) and starting_balance + counting
 * transactions dated up to and including the bucket end after it. FX uses
 * current rates only (no history), so past points are "as if today's rates
 * applied" — a known v1 limitation.
 */
export const NetWorthSeriesPointSchema = z.object({
  bucketStart: z.string().date(),
  bucketLabel: z.string(),
  total: z.number(),
});
export type NetWorthSeriesPoint = z.infer<typeof NetWorthSeriesPointSchema>;

export const NetWorthSeriesSchema = z.object({
  granularity: BucketGranularitySchema,
  homeCurrencyCode: CurrencyCodeSchema,
  points: z.array(NetWorthSeriesPointSchema),
});
export type NetWorthSeries = z.infer<typeof NetWorthSeriesSchema>;
