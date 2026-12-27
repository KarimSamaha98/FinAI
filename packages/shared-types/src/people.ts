import { z } from "zod";
import { CurrencyCodeSchema } from "./currency.js";
import { DisplayRowSchema } from "./transaction.js";

/**
 * People: sharing transactions with people, and the balance with each.
 *
 * A share is one person's part of one transaction, signed like a balance:
 * + they owe the user (their part of money the user paid out), − they paid
 * the user back (money in that is theirs: a reimbursement is money in
 * shared wholly with the person who sent it). Shares and the payments that
 * settle them are not linked: the balance is simply the sum.
 *
 *   balance with a person        = Σ their shares
 *   real view of the transaction = its amount + Σ its shares (the user's part;
 *                                  a reimbursement nets to 0)
 *
 * Only amounts are stored; equal / amount / percent is the editor's
 * calculator (computeSplit). Letting someone off is editing the split.
 */

export const SplitModeSchema = z.enum(["equal", "amount", "percent"]);
export type SplitMode = z.infer<typeof SplitModeSchema>;

// ── Contacts ───────────────────────────────────────────────────────────────

/**
 * A person can be another Frugal user (a linked contact). Linking sends them
 * a connection request; once they accept (linking one of their people back
 * to you) you're connected, and each sees the other's splits with them.
 * Payments stay in each user's own books. See docs/linked-people.md.
 *
 * - connected: both sides link each other; splits sync.
 * - pending: your request is waiting for them.
 * - declined: they declined your request.
 * - disconnected: they unlinked you, or the request was withdrawn.
 */
export const ContactLinkStatusSchema = z.enum(["connected", "pending", "declined", "disconnected"]);
export type ContactLinkStatus = z.infer<typeof ContactLinkStatusSchema>;

export const ContactLinkSchema = z.object({
  status: ContactLinkStatusSchema,
  username: z.string(),
  /** Their name on Frugal (their profile's display name, or username). */
  frugalName: z.string(),
});
export type ContactLink = z.infer<typeof ContactLinkSchema>;

/**
 * An invite link for a person who isn't on Frugal yet: /invite/<token>.
 * Whoever opens it sees what the user split with that person, and joining
 * (or logging in) from it connects the two straight away. Single use;
 * expires after 30 days (asking again makes a new one). See docs/linked-people.md (Inviting people).
 */
export const ContactInviteSchema = z.object({
  token: z.string(),
  createdAt: z.string().datetime(),
});
export type ContactInvite = z.infer<typeof ContactInviteSchema>;

export const ContactSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  /** null: just a name. */
  link: ContactLinkSchema.nullable(),
  /** The open invite link for a person who isn't on Frugal yet (GET /contacts only; null otherwise). */
  invite: ContactInviteSchema.nullable(),
  createdAt: z.string().datetime(),
});
export type Contact = z.infer<typeof ContactSchema>;

export const CreateContactInputSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
});
export type CreateContactInput = z.infer<typeof CreateContactInputSchema>;

export const UpdateContactInputSchema = CreateContactInputSchema;
export type UpdateContactInput = z.infer<typeof UpdateContactInputSchema>;

/**
 * Add a Frugal user as a person (POST /contacts/link), or link an existing
 * person to one (POST /contacts/:id/link), by their username (picked from
 * a search, GET /connections/search). Sends them a connection request.
 * displayName is optional when adding (defaults to their Frugal name).
 */
export const LinkContactInputSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(40),
  displayName: z.string().trim().min(1).max(80).optional(),
});
export type LinkContactInput = z.infer<typeof LinkContactInputSchema>;

/** A Frugal user found by search: by exact email, or username prefix. Never their email. */
export const FrugalUserMatchSchema = z.object({
  username: z.string(),
  displayName: z.string(),
});
export type FrugalUserMatch = z.infer<typeof FrugalUserMatchSchema>;

// ── Notifications ──────────────────────────────────────────────────────────

/** Every update has when it happened and whether the user has seen it. */
const UpdateFields = {
  at: z.string().datetime(),
  /** The user opened Notifications after it happened. */
  seen: z.boolean(),
};

/**
 * What the user is told about. A **request** is something to answer; it stays
 * until answered and is the count on the rail:
 * - connection_request: someone wants to connect (accept or decline).
 *
 * An **update** is news, nothing to do; new until the user opens
 * Notifications (the rail's dot):
 * - connection_accepted_by_you: the user accepted someone's request (always
 *   seen: they did it). Declined requests aren't listed;
 * - connection_answer: someone answered the user's request (`viaInvite`:
 *   they joined or connected from the user's invite link instead);
 * - shared_with_you: a connected user split money they paid out with the user
 *   (`amount`: the user's part, what they owe now; it syncs);
 * - group_added_you: another member added the user to a group;
 * - group_entry: another member recorded a cost in a group the user paid or
 *   has a part in, or a payment to the user;
 * - paid_you_back: a connected user recorded paying the user back (`amount`,
 *   positive). It syncs to the user's balance; if the user records the same
 *   money too, they link the two on the person's page.
 */
export const NotificationItemSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("connection_request"),
    requestId: z.string().uuid(),
    from: FrugalUserMatchSchema,
    createdAt: z.string().datetime(),
  }),
  z.object({
    kind: z.literal("connection_answer"),
    requestId: z.string().uuid(),
    to: FrugalUserMatchSchema,
    accepted: z.boolean(),
    /** They joined (or connected) from the user's invite link, rather than answering a request. */
    viaInvite: z.boolean(),
    ...UpdateFields,
  }),
  z.object({
    kind: z.literal("connection_accepted_by_you"),
    requestId: z.string().uuid(),
    from: FrugalUserMatchSchema,
    /** The user's person for them, while still linked (their page). */
    contactId: z.string().uuid().nullable(),
    ...UpdateFields,
  }),
  z.object({
    kind: z.literal("shared_with_you"),
    shareId: z.string().uuid(),
    from: FrugalUserMatchSchema,
    /** The user's person for them (their page). */
    contactId: z.string().uuid(),
    description: z.string(),
    date: z.string(),
    currencyCode: z.string(),
    /** The user's part (positive). */
    amount: z.number(),
    /** What they paid in all (positive). */
    total: z.number(),
    ...UpdateFields,
  }),
  z.object({
    kind: z.literal("paid_you_back"),
    shareId: z.string().uuid(),
    from: FrugalUserMatchSchema,
    contactId: z.string().uuid(),
    description: z.string(),
    date: z.string(),
    currencyCode: z.string(),
    /** What they paid the user (positive). */
    amount: z.number(),
    ...UpdateFields,
  }),
  z.object({
    kind: z.literal("group_added_you"),
    /** The membership row (the user's member in the group). */
    memberId: z.string().uuid(),
    groupId: z.string().uuid(),
    groupName: z.string(),
    /** Who added them, as the group calls them. */
    by: z.string(),
    ...UpdateFields,
  }),
  z.object({
    kind: z.literal("group_entry"),
    entryId: z.string().uuid(),
    groupId: z.string().uuid(),
    groupName: z.string(),
    /** Who recorded it, as the group calls them. */
    by: z.string(),
    /** cost: a cost the user paid or has a part in; payment: one paid to the user. */
    entryKind: z.enum(["cost", "payment"]),
    description: z.string(),
    currencyCode: z.string(),
    /** The entry's whole amount (positive). */
    amount: z.number(),
    ...UpdateFields,
  }),
]);
export type NotificationItem = z.infer<typeof NotificationItemSchema>;

/**
 * GET /notifications: the first page (requests, every new update, seen ones up
 * to 20 updates), or with ?before=<at> the next 20 updates older than that.
 */
export const NotificationsPageSchema = z.object({
  items: z.array(NotificationItemSchema),
  /** There are older updates: "Show more" asks with ?before=<the last update's at>. */
  hasMore: z.boolean(),
});
export type NotificationsPage = z.infer<typeof NotificationsPageSchema>;

/** Marks updates seen up to `upTo` (the newest one shown); now if left out. */
export const MarkNotificationsSeenInputSchema = z.object({
  upTo: z.string().datetime().optional(),
});
export type MarkNotificationsSeenInput = z.infer<typeof MarkNotificationsSeenInputSchema>;

/**
 * Accept a connection request: link one of the user's people to the sender
 * (contactId: someone already in their list, not linked to anyone), or add
 * them as a new person (displayName optional, defaults to their Frugal name).
 */
export const AcceptConnectionInputSchema = z.object({
  contactId: z.string().uuid().optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
});
export type AcceptConnectionInput = z.infer<typeof AcceptConnectionInputSchema>;

// ── Invites (people who aren't on Frugal yet) ──────────────────────────────

/** open: can be used. used: someone joined from it (or the person got linked another way). revoked: replaced by a new link. expired: older than 30 days. */
export const InviteStatusSchema = z.enum(["open", "used", "revoked", "expired"]);
export type InviteStatus = z.infer<typeof InviteStatusSchema>;

/** One cost the inviter split with the invited person, as the public invite page shows it. */
export const InvitePreviewItemSchema = z.object({
  date: z.string(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** The whole cost (positive). */
  total: z.number(),
  /** The invited person's part of it, signed like their debt: + they owe the inviter. */
  yourPart: z.number(),
  /** split: a cost they split with you; payment: a reimbursement between you (either way). */
  kind: z.enum(["split", "payment"]),
  /** The inviter's category for it (null: uncategorized). */
  categoryName: z.string().nullable(),
  categoryIcon: z.string().nullable(),
});
export type InvitePreviewItem = z.infer<typeof InvitePreviewItemSchema>;

/**
 * What the public invite page shows (GET /invites/:token, no sign-in): who
 * invited them, what the inviter calls them, and (while the link is open) the
 * costs split with them, newest first, plus their part per currency. Only
 * splits; never accounts, notes, payments, or anyone else on a cost.
 */
export const InvitePreviewSchema = z.object({
  status: InviteStatusSchema,
  inviterName: z.string(),
  inviterUsername: z.string(),
  /** The name the inviter gave them (to prefill sign-up). */
  contactName: z.string(),
  /** Newest first, at most 100. */
  items: z.array(InvitePreviewItemSchema),
  /** How many costs are shared in all (more than items.length past 100). */
  totalCount: z.number().int(),
  /** Σ yourPart per currency, largest first (empty when nothing is shared or the link isn't open). */
  yourShare: z.array(z.object({ currencyCode: CurrencyCodeSchema, amount: z.number() })),
});
export type InvitePreview = z.infer<typeof InvitePreviewSchema>;

/** Redeem an invite (POST /invites/:token/accept). displayName: what to call the inviter (defaults to their Frugal name). */
export const AcceptInviteInputSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
});
export type AcceptInviteInput = z.infer<typeof AcceptInviteInputSchema>;

/** The user's person for the inviter, now connected. */
export const AcceptInviteResultSchema = z.object({ contactId: z.string().uuid() });
export type AcceptInviteResult = z.infer<typeof AcceptInviteResultSchema>;

// ── Shares and payments ────────────────────────────────────────────────────


/**
 * split: their part of money the user paid out.
 * payment: a reimbursement — they paid the user back (money in), or the user
 * paid them back (money out, "You paid someone back").
 * Both sync to a connected user; the same payment recorded by both people is
 * matched (counterpartShareId) and counts once. See docs/linked-people.md.
 */
export const ShareKindSchema = z.enum(["split", "payment"]);
export type ShareKind = z.infer<typeof ShareKindSchema>;

/** One person's share of a transaction. */
export const PersonShareSchema = z.object({
  shareId: z.string().uuid(),
  contactId: z.string().uuid(),
  contactName: z.string(),
  /** Signed like a balance: + they owe the user, − they paid the user back. */
  amount: z.number(),
  kind: ShareKindSchema,
  /**
   * A payment: its own record in the ledger with the person (date, amount,
   * currency), with each person's transaction linked to it or not. Unlinking
   * keeps the payment.
   */
  record: z.boolean(),
});
export type PersonShare = z.infer<typeof PersonShareSchema>;

/** A transaction shared with people, as the web shows it: a group. */
export const SplitGroupSchema = z.object({
  transaction: z.object({
    id: z.string().uuid(),
    date: z.string().date(),
    description: z.string(),
    amount: z.number(),
    currencyCode: CurrencyCodeSchema,
    accountId: z.string().uuid().nullable(),
    categoryId: z.string().uuid().nullable(),
  }),
  /** The user's part, signed like the transaction: amount + Σ shares. */
  myShare: z.number(),
  shares: z.array(PersonShareSchema),
  /**
   * A payback (one payment share): whether the person is connected, and their
   * record of the same money when the two are matched (null: not matched, or
   * not connected). null when this isn't a payback.
   */
  payback: z
    .object({
      connected: z.boolean(),
      theirs: z.object({ date: z.string().date(), description: z.string(), transactionAmount: z.number() }).nullable(),
    })
    .nullable(),
});
export type SplitGroup = z.infer<typeof SplitGroupSchema>;

/**
 * Replaces the people a transaction is shared with. Amounts are magnitudes
 * (the server signs them: + on money out, − on money in). No shares = not
 * shared.
 */
export const SaveSplitInputSchema = z.object({
  shares: z
    .array(
      z.object({
        contactId: z.string().uuid(),
        amount: z.number().positive(),
      }),
    )
    .max(30),
  /**
   * Only for money out: "payment" records it as the user paying someone back
   * (one person, the whole amount). Money in is always a payment; money out
   * is a split unless this says otherwise.
   */
  kind: ShareKindSchema.optional(),
  /**
   * Only for a payment with a connected person: their reimbursement of the
   * same money (from GET /people/payments/open) — the two are matched and
   * count once.
   */
  counterpartShareId: z.string().uuid().optional(),
});
export type SaveSplitInput = z.input<typeof SaveSplitInputSchema>;
export type SaveSplitData = z.output<typeof SaveSplitInputSchema>;

// ── Balances ───────────────────────────────────────────────────────────────

export const PersonBalanceSchema = z.object({
  currencyCode: CurrencyCodeSchema,
  /** Signed: positive = they owe the user, negative = the user owes them. */
  amount: z.number(),
});
export type PersonBalance = z.infer<typeof PersonBalanceSchema>;

export const PersonSummarySchema = z.object({
  contact: ContactSchema,
  homeCurrencyCode: CurrencyCodeSchema,
  /** All balances converted at today's rate and netted. */
  net: z.number(),
  /** Non-zero balances per currency. */
  balances: z.array(PersonBalanceSchema),
});
export type PersonSummary = z.infer<typeof PersonSummarySchema>;

export const PeopleSummarySchema = z.object({
  homeCurrencyCode: CurrencyCodeSchema,
  /** People with an open balance, largest first. */
  people: z.array(PersonSummarySchema),
});
export type PeopleSummary = z.infer<typeof PeopleSummarySchema>;

/** A person's share of one transaction, for their page. */
export const PersonShareItemSchema = z.object({
  shareId: z.string().uuid(),
  /** null: a payment recorded in Shared that isn't linked to a transaction (yet). */
  transactionId: z.string().uuid().nullable(),
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** Signed like a balance (+ they owe the user, − they paid the user back). */
  amount: z.number(),
  kind: ShareKindSchema,
  /**
   * A payment with a connected person: matched (they recorded it too, and the
   * two are linked) or recorded (only the user has it; they see it as
   * "Recorded by …"). null: a split, or not connected.
   */
  match: z.enum(["matched", "recorded"]).nullable(),
  /** A payment (every payment is its own record; see PersonShare.record). */
  record: z.boolean(),
  /** The user recorded it (else the person did, and the user linked their transaction to it). Only whoever recorded it can change it. */
  recordedByYou: z.boolean(),
  /** The person has their own transaction on it. */
  inTheirAccounts: z.boolean(),
});
export type PersonShareItem = z.infer<typeof PersonShareItemSchema>;

/**
 * A split a connected person made with the user, from their side: their
 * transaction (its date, description, currency, total and category), the
 * share signed like the user's balance with them, and how the rest is split
 * (their own part, and anyone else's as one unnamed sum). Only splits sync.
 */
export const LinkedShareItemSchema = z.object({
  shareId: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** Their transaction's amount, signed from their side (− they paid out, + they received). */
  transactionAmount: z.number(),
  /** Signed like the user's balance: − the user owes them for it. */
  amount: z.number(),
  /** Their category for it (by name and icon; categories are per user). */
  categoryName: z.string().nullable(),
  categoryIcon: z.string().nullable(),
  /** The payer's own part, as a magnitude. */
  payerPart: z.number(),
  /** What other people on it owe, together, as a magnitude (0: just the two of you). */
  othersPart: z.number(),
});
export type LinkedShareItem = z.infer<typeof LinkedShareItemSchema>;

/**
 * A reimbursement a connected person recorded and the user hasn't matched:
 * their transaction (date, description, currency, amount, category) and the
 * share signed like the user's balance with them. It already counts in the
 * balance; matching it with the user's own transaction puts it in their books.
 */
export const LinkedPaymentItemSchema = z.object({
  shareId: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** Their transaction's amount (− they paid it out, + they received it). */
  transactionAmount: z.number(),
  /** Signed like the user's balance: − they paid the user, + the user paid them. */
  amount: z.number(),
  categoryName: z.string().nullable(),
  categoryIcon: z.string().nullable(),
  /** They have their own transaction on it. */
  inTheirAccounts: z.boolean(),
});
export type LinkedPaymentItem = z.infer<typeof LinkedPaymentItemSchema>;

/**
 * Something recorded in Shared, not in the user's accounts yet, that fits one
 * of the user's transactions: the same money (same currency and signed
 * amount). GET /people/payments/open?transaction= lists payments only;
 * GET /people/entries/open?transaction= also lists costs the user paid.
 * likely: dated within a week of it.
 */
export const PaymentMatchSchema = z.object({
  /** cost: something the user paid (split with a person or in a group); payment: a reimbursement either way. */
  kind: z.enum(['cost', 'payment']),
  /** The entry's id (link with PUT /people/payments/:shareId/transaction, or the group's link endpoint). */
  shareId: z.string().uuid(),
  /** The user's person it's with (null: a payment in a group). */
  contactId: z.string().uuid().nullable(),
  /**
   * A payment in a group (a trip, an event) the user paid or received: the
   * group, and the other member's name there. Link with
   * PUT /expense-groups/:groupId/entries/:shareId/transaction.
   */
  group: z.object({ groupId: z.string().uuid(), groupName: z.string(), otherName: z.string() }).nullable(),
  date: z.string().date(),
  description: z.string(),
  currencyCode: CurrencyCodeSchema,
  /** Their transaction's amount. */
  transactionAmount: z.number(),
  likely: z.boolean(),
  /** The user recorded it (else the other person did). */
  mine: z.boolean(),
});
export type PaymentMatch = z.infer<typeof PaymentMatchSchema>;

export const PersonDetailSchema = z.object({
  summary: PersonSummarySchema,
  /** Newest first. */
  shares: z.array(PersonShareItemSchema),
  /** A connected person's splits with the user (from their side), newest first; empty unless connected. */
  linkedShares: z.array(LinkedShareItemSchema),
  /** A connected person's reimbursements the user hasn't matched yet (they count already), newest first. */
  linkedPayments: z.array(LinkedPaymentItemSchema),
  /**
   * Every transaction with them, in full and newest first: each expense
   * shared with them and each time they paid the user back.
   */
  transactions: z.array(DisplayRowSchema),
});
export type PersonDetail = z.infer<typeof PersonDetailSchema>;

// ── Settle up ──────────────────────────────────────────────────────────────

/**
 * Settling up records the money that moved, shared wholly with the person:
 * - match: an existing transaction (money in when they owe the user, money
 *   out when the user owes them);
 * - new: a new transaction on an account, then shared with them.
 */
export const SettleUpInputSchema = z.discriminatedUnion("method", [
  z.object({
    method: z.literal("match"),
    transactionId: z.string().uuid(),
    /** Who paid; absent: whoever owes, from the balance. */
    theyPaid: z.boolean().optional(),
  }),
  z.object({
    method: z.literal("new"),
    theyPaid: z.boolean().optional(),
    accountId: z.string().uuid(),
    amount: z.number().positive(),
    date: z.string().date(),
    description: z.string().trim().min(1).max(200),
    /** One of the user's categories; null or absent: uncategorized. */
    categoryId: z.string().uuid().nullable().optional(),
  }),
]);
export type SettleUpInput = z.infer<typeof SettleUpInputSchema>;

/** A transaction that could settle up with a person: the right direction, not shared, linked or split yet. */
export const SettleUpCandidateSchema = z.object({
  id: z.string().uuid(),
  date: z.string().date(),
  description: z.string(),
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  accountId: z.string().uuid().nullable(),
  accountName: z.string().nullable(),
});
export type SettleUpCandidate = z.infer<typeof SettleUpCandidateSchema>;

// ── Payments recorded in Shared ────────────────────────────────────────────

/**
 * Records a payment with a person in Shared, like a group payment: who paid,
 * how much, in what currency, when. It counts in the balance at once. With
 * transactionId it's linked to the user's transaction straight away;
 * otherwise it can be linked later (PUT /people/payments/:shareId/transaction).
 */
export const RecordPaymentInputSchema = z.object({
  /** True: they paid the user. False: the user paid them. */
  theyPaid: z.boolean(),
  amount: z.number().positive(),
  currencyCode: CurrencyCodeSchema,
  date: z.string().date(),
  /** A note ("Cash at dinner"); empty: "Payment". */
  description: z.string().trim().max(200).optional(),
  transactionId: z.string().uuid().optional(),
});
export type RecordPaymentInput = z.infer<typeof RecordPaymentInputSchema>;

/** Edits a payment recorded in Shared. Who paid, amount and currency only while no transaction is linked. */
export const UpdatePaymentInputSchema = RecordPaymentInputSchema.omit({ transactionId: true }).partial();
export type UpdatePaymentInput = z.infer<typeof UpdatePaymentInputSchema>;

export const LinkPaymentTransactionInputSchema = z.object({ transactionId: z.string().uuid() });
export type LinkPaymentTransactionInput = z.infer<typeof LinkPaymentTransactionInputSchema>;

/** One payment with a person, as its view shows it (GET /people/payments/:shareId). */
export const PaymentRecordSchema = z.object({
  shareId: z.string().uuid(),
  contactId: z.string().uuid(),
  contactName: z.string(),
  /** True: they paid the user. */
  theyPaid: z.boolean(),
  /** A magnitude. */
  amount: z.number(),
  currencyCode: CurrencyCodeSchema,
  date: z.string().date(),
  description: z.string(),
  /** Always true now: every payment is its own record in the ledger with the person. */
  record: z.boolean(),
  /** The user recorded it: they can edit or delete it. Anyone can link their own transaction. */
  recordedByYou: z.boolean(),
  /** The person has their own transaction on it (then who paid, amount and currency are fixed). */
  inTheirAccounts: z.boolean(),
  /** The user's transaction for it, if any. */
  transaction: z
    .object({
      id: z.string().uuid(),
      date: z.string().date(),
      description: z.string(),
      accountName: z.string().nullable(),
    })
    .nullable(),
  /** Whether the person is connected (then each side can have its own record). */
  connected: z.boolean(),
  /** The person's side: they recorded it or have their transaction on it (description says which). */
  theirs: z.object({ date: z.string().date(), description: z.string(), transactionAmount: z.number() }).nullable(),
});
export type PaymentRecord = z.infer<typeof PaymentRecordSchema>;

// ── Calculations shared by the web and the API ─────────────────────────────

const toCents = (amount: number) => Math.round(amount * 100);
const fromCents = (cents: number) => cents / 100;

/** A shared transaction in the real view: its amount plus what people owe for it (the user's part). */
export function splitNet(transactionAmount: number, shares: number[]): number {
  return fromCents(toCents(transactionAmount) + shares.reduce((sum, s) => sum + toCents(s), 0));
}

/**
 * The user's part of a transaction shared with people — what the real view
 * (Transactions' real mode, Insights) counts as theirs:
 * - money out split with people: the amount less what they owe (the user's
 *   own portion stays spending);
 * - money out paying someone back: all of it (repaying someone is the
 *   user's own spending: their share of what that person paid);
 * - money in from someone paying the user back: nothing (it's theirs; it
 *   stays in the nominal list only).
 * Splits and payback-out don't mix on one transaction, so on money out only
 * the split shares come off.
 */
export function userPart(transactionAmount: number, shares: { amount: number; kind: "split" | "payment" }[]): number {
  if (transactionAmount > 0) return splitNet(transactionAmount, shares.map((s) => s.amount));
  return splitNet(transactionAmount, shares.filter((s) => s.kind === "split").map((s) => s.amount));
}

/**
 * Whether shares (signed like balances) fit on a transaction: each the
 * opposite sign of the transaction, together no more than its amount.
 */
export function sharesProblem(transactionAmount: number, shares: number[]): null | "zero_amount" | "wrong_sign" | "over_total" {
  if (shares.length === 0) return null;
  if (toCents(transactionAmount) === 0) return "zero_amount";
  if (shares.some((s) => toCents(s) === 0 || Math.sign(s) === Math.sign(transactionAmount))) return "wrong_sign";
  const total = shares.reduce((sum, s) => sum + Math.abs(toCents(s)), 0);
  return total > Math.abs(toCents(transactionAmount)) ? "over_total" : null;
}

export interface SplitComputation {
  /** The user's portion (what the others don't take). */
  myShare: number;
  /** Each participant's portion, in input order. */
  shares: number[];
  /** null when the split is usable; otherwise why not. */
  problem: null | "over_total" | "zero_share" | "percent_over_100" | "no_shares";
}

/**
 * Divides `total` (a magnitude) between the user and `participants`, to the
 * cent. Everyone else's portion is truncated to the cent and the user absorbs
 * the leftover cents — unless the user takes no part (weight 0, or
 * percentages adding to 100), in which case the leftover cents go to the
 * participants one by one. Typed amounts are used as entered.
 * - equal: each participant weighs 1, the user `myValue` (1 or 0).
 * - amount: participants' values are amounts; the user gets what's left.
 * - percent: participants' values are percentages; the user gets the rest.
 */
export function computeSplit(total: number, mode: SplitMode, participants: number[], options: { myValue?: number } = {}): SplitComputation {
  const totalCents = toCents(Math.abs(total));
  const myValue = options.myValue ?? 1;
  let shareCents: number[];
  let problem: SplitComputation["problem"] = null;
  let userTakesNothing = false;

  if (mode === "amount") {
    shareCents = participants.map((value) => toCents(value));
  } else if (mode === "percent") {
    const percentTotal = participants.reduce((sum, value) => sum + value, 0);
    if (percentTotal > 100 + 1e-9) problem = "percent_over_100";
    userTakesNothing = Math.abs(percentTotal - 100) < 1e-9;
    shareCents = participants.map((value) => Math.floor((totalCents * value) / 100));
  } else {
    const weights = participants.map(() => 1);
    const myWeight = myValue > 0 ? 1 : 0;
    const weightTotal = weights.length + myWeight;
    if (weightTotal <= 0) {
      return { myShare: fromCents(totalCents), shares: participants.map(() => 0), problem: "no_shares" };
    }
    userTakesNothing = myWeight === 0;
    shareCents = weights.map((w) => Math.floor((totalCents * w) / weightTotal));
  }

  if (userTakesNothing && !problem) {
    // Hand the leftover cents to the participants who have a share.
    let leftover = totalCents - shareCents.reduce((sum, c) => sum + c, 0);
    for (let i = 0; leftover > 0 && i < shareCents.length * 2; i++) {
      const index = i % shareCents.length;
      if (shareCents[index] > 0 || participants[index] > 0 || mode === "equal") {
        shareCents[index] += 1;
        leftover -= 1;
      }
    }
  }

  const othersCents = shareCents.reduce((sum, c) => sum + c, 0);
  const myCents = totalCents - othersCents;
  if (!problem && myCents < 0) problem = "over_total";
  if (!problem && shareCents.some((c) => c <= 0)) problem = "zero_share";
  return { myShare: fromCents(myCents), shares: shareCents.map(fromCents), problem };
}

/**
 * A person's share of a transaction, signed like a balance: the opposite
 * sign of the transaction. An expense (−) split → they owe the user (+);
 * money in (+) from them → they paid the user back (−).
 */
export function shareAmount(groupTotal: number, portion: number): number {
  const cents = toCents(Math.abs(portion));
  return fromCents(groupTotal < 0 ? cents : -cents);
}
