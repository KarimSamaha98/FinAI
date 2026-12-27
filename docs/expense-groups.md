# Groups: trips and events with a shared tab

A **group** ("Lisbon trip", "Roadtrip 2026") is a tab several people keep
together, like Splitwise or Tricount. Anyone in it adds what they paid and
who it was for. Everyone sees the same transactions and the same balances,
and **Record payment** settles up. (The API still returns the fewest
payments that square everyone, `suggestions`; the web no longer shows them.)

Members can be other Frugal users or people who aren't on Frugal yet. Those
are just names until they join with the group's link.

In code it's an **expense group** (`expense_groups`, `modules/expense-groups`,
`features/expense-groups`), because "groups" already means linking the user's
own transactions (links and transfers).

## 1. What the user sees

| Where | What |
| --- | --- |
| **Shared** (`/shared`, formerly People; `/people` links redirect) | One card on the left with **Groups** then **People** under titles (like Home's Accounts card with Checking, Investment…), every row the same `SharedRow`: avatar, name, one muted line (a group's other members; a person's Frugal status), the user's balance at the end (the pill beside the amount) and a chevron, sized like Home's account rows. **Add group** and **Add person** sit in the page header after the Hide/Show balances eye (PageHeader's `privacyToggle`, first action on every screen with balances). Archived groups fold under **Show archived**. |
| **Home → Shared card** | Laid out like the Accounts card beside it (no See all, no overall line): **Groups** (open ones, biggest balance first, up to 4) and **People** with an open balance (up to 5), under titles. Rows open Shared with that group or person selected. |
| **Balances, everywhere** | One rule (`components/Balance.tsx`, words in `lib/balance.ts`): the status is always a **pill** (tint: money coming to the user; coral: they owe; grey: settled) and only the pill is coloured; the amount is always plain, unsigned text. Subjects: the user (**You're owed** / **You owe**), a person (**Owes you** / **You owe**), a group member (**Gets back** / **Owes**). Used on Shared, Home, a person's and a group's hero, group balances and the invite page. Under a home-currency balance, the real currencies read "or €470.00" (`OtherCurrencies`, also on a person's page and in Settle up). Privacy mode masks only the amounts, never the words, so nothing changes size. |
| **New group** | Name, currency (the default for new expenses; each expense can be in any currency), and **Who's in it** (the usual people picker: your People, Frugal users by search, or a new name). The user is always in it. A **connected** person joins as themself and sees the group at once. Anyone else is added as a name. |
| **A group** (`/shared?group=<id>`, the right-hand pane) | Hero: name ("Archived" under it when archived), the user's balance (home currency; when other currencies are involved, "or €470.00" under it, `OtherCurrencies`), **Invite**, **Record payment**, **Add transaction**, and a ⋯ menu (Members, Rename, Archive, Leave group, Delete group while it's empty). Then three tabs (`?tab=`): **Transactions** (default): every transaction under day headers, laid out like a person's page (a tile, what it was, "Paid by Sam" or "Payment", the whole amount as a plain size). **Balances**: **Who owes whom** (each member "Gets back" / "Owes", the user "You're owed" / "You owe", per currency). Settling up is **Record payment** in the hero. **Totals** (`GroupTotals`, `groupTotals.ts`): total spent, your share, what you paid for, the average per day/week/month; **Spending over time** (a bar chart of expenses per day up to a month, per week up to six months, per month beyond, empty buckets included; payments don't count; a daily chart shows at least 14 days, padded with empty days around the transactions and never past today, so a short trip doesn't get a few very wide bars; the average is over the transactions' own span); **By person** (each person's **Share** of the spending: a bar on one scale, in the same coral as the chart, and the amount). One currency at a time when the group uses several. |
| **Add transaction** | A two-step wizard like **Split with people** (`SplitWizard`). **Details**, laid out like Transactions' **Add transaction** form: Amount and Currency, Description, Paid by (any member) and Date. **Split**: "How is it split?", **Equal** / **Amount** / **%**, one `PersonCard` per member (Your share / Their share) with **Include** (Equal) or a field, each part live to the cent. Leftover cents go to the first members in. |
| **Record a payment** | From, to, amount, currency, date, an optional note. Any member can record any payment, for example Priya paying the user in cash. |
| **A transaction in a group** | Laid out like a transaction shared with people (`SharedModal`): the description as the title (a payment: "Priya paid you"), then the date, the group and **Recorded by**; **Who paid** and **How it's split** (a payment: **Who paid** and **Who got it**), each person with their amount, and on the payer's row whether it's in their accounts. Whoever recorded it gets **Delete** and **Edit split** / **Edit payment**; everyone else sees "Only Sam can change it". On the user's own side: **Link your transaction** (their transactions of the same currency and amount, closest date first) or **Unlink your transaction**. |
| **Transactions → a transaction → Add to a group** | Pick the group, then the expense form (money out: paid by you) or the payment form (money in: someone paid you), with the amount, currency and date taken from the transaction. The transaction is attached. The ledger row then shows the **Shared** badge (the same pill as anything with people; the group's name is in the meta line, "In Lisbon trip"); its menu offers **Open *group***. |
| **Invite** | One link for the whole group (`/join/<token>`), with a ready-made message. **Copy invite** and **Share…**. |
| **`/join/<token>`** (public) | "Join Lisbon trip" (who shared it, how many expenses, total so far), then **Which one are you?**: the members not on Frugal yet, or **I'm not on the list** (a new name). Then sign up or log in (or, already signed in, **Join as … with *email***). It lands on the group. |

## 2. Model

```
expense_groups              name, currency_code (default), created_by, archived_at, invite_token
expense_group_members       group_id, display_name, user_id (null = just a name), added_by
expense_group_entries       group_id, kind cost|payment, date, description, currency_code, amount, paid_by (member), recorded_by (user)
expense_group_entry_parts   entry_id, member_id, amount        (a cost: Σ parts = amount; a payment: one part, the receiver)
expense_group_links         user_id, entry_id, transaction_id  (unique per transaction, and per entry and user)
```

Migration `supabase/migrations/20261221120000_expense_groups.sql`, drizzle
mirror in `apps/api/src/db/schema.ts`.

```
a member's net = Σ amounts they paid − Σ their parts      (+: the group owes them)
```

Nets are per currency and sum to zero in each currency. `settleSuggestions`
(the biggest debtor pays the biggest creditor, repeatedly) gives at most
*members − 1* payments per currency. Recording them brings every net to zero.
The maths is in `packages/shared-types/src/expense-groups.ts`, tested in
`apps/api/test/expense-groups/group-math.test.ts`.

### Who can do what

| | Read | Write |
| --- | --- | --- |
| Group | Its Frugal members (and whoever opened it) | Any member: rename, default currency, archive, the join link. Delete: whoever opened it, only while it has no entries. |
| Members | The group's members | Any member adds or renames. Only a name with nothing in the ledger can be taken out. A Frugal member can only leave (their `user_id` cleared, so they stay on as a name). |
| Entries and parts | The group's members | **Only whoever recorded it.** |
| Links | Their owner. Fellow members see that one exists ("In Sam's accounts"), never the transaction. | Only their owner. |

RLS does this with `is_expense_group_member(group)`, a read-only SECURITY
DEFINER check, so policies on the members table don't recur.
`expense_group_members_guard` (trigger) decides who a member can be:
- the caller themself (opening a group, joining);
- a Frugal user the caller is **connected** with (their connection is the consent).

The API adds an unconnected person from your People as a plain name instead.
A user id, once set, can only be cleared, and only by that user (leaving).

`expense_group_invite_preview(token)` backs the public page. It never reads
`current_app_user_id()` and returns only names and totals, never entries.
`join_expense_group(token, member, name)` writes only the caller's own
membership: it takes over a name or adds a new one. Every function is
`app_service` only.

**How this differs from shares with people.** Shares and connected people
keep "each user only writes their own rows" strictly. A group's metadata
(name, member list) is the members' shared state, which is the point of a
group. Money rows (entries) still have exactly one writer.

## 3. The user's books

A group never moves an account balance. Only the user's own transactions do.

- **Attaching** (`expense_group_links`): the user's transaction for an entry
  they paid (money out), or a payment they received (money in), in the same
  currency and amount. An attached transaction counts as shared:
  `sharedTransactionIds` includes it, so it can't also be linked, in a
  transfer, split across months or shared with people. Its amount and
  currency can't be edited while attached. Deleting the transaction (or the
  entry) only drops the link.
- **Real view and Insights** (`ReportingQueryService`, `entryUserPart`): an
  attached cost counts only the user's own part. A payment they made counts
  in full: paying someone back is their spending. A payment they received
  counts nothing and is hidden in the real view. This is the same rule as
  "Split with people" and paybacks.
- **Net worth** (`loadPeopleBalances` → `loadGroupEvents`): the user's net in
  each group, per currency, on each entry's date, converted like balances
  with people (today's rate now, each bucket's rate over time). Rates for
  group currencies are warmed first (`linkedCurrencyCodes`).

### People are groups of two

Since 2026-12-25 a person is an expense group too: `kind = 'direct'`, two
members, behind `contacts.direct_group_id` (`docs/linked-people.md` §12).
- **One model.** Entries, parts, links (each user links their own
  transaction) and RLS are all shared. People's ledgers are hidden from the
  Groups list and refused by the group endpoints (`requireLedger` checks
  `kind`). The People API reads and writes them instead.
- `expense_group_entries.outside_amount` is for direct ledgers only: a split
  with several people is one entry per person.
- `expense_group_links` no longer has a unique `transaction_id`: a split with
  several people links the transaction to one entry per person.
- **Shared helpers.**
  - API: `common/own-transactions.ts`. `sameMoneyCandidates` (not
    future-dated; group candidates didn't check this before) and
    `usedTransactionIds`.
  - Web: `features/shared/`. `PaymentFields` (Record payment, in a group and
    with a person) and `LinkTransactionSection` (**Link your transaction**).
- **The same popup and cue.** A group's payment opens `PaymentView`, the same view as a payback with a person. The status cue (`accountsStatus`) also shows on the group's payment rows. Entries carry `yourTransaction` (the user's own linked transaction: description, account, date) to show on your row; other members' transactions stay private ("In their accounts").
- **Net worth** is `loadGroupEvents` over every ledger.
- **Notifications:** group notices cover `kind = 'group'` only.

## 4. API

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/api/expense-groups` | `ExpenseGroupSummary[]`, newest activity first, archived last |
| `POST` | `/api/expense-groups` | `{ name, currencyCode, members: ({contactId} \| {displayName})[] }` → `{ id }` |
| `GET` | `/api/expense-groups/:id` | `ExpenseGroupDetail`: members with nets, suggestions, entries |
| `PATCH` | `/api/expense-groups/:id` | `{ name?, currencyCode?, archived? }` |
| `DELETE` | `/api/expense-groups/:id` | Empty groups only, by whoever opened it |
| `POST` | `/api/expense-groups/:id/members` | `{contactId}` or `{displayName}` |
| `PATCH` / `DELETE` | `/api/expense-groups/:id/members/:memberId` | Rename; take out (nothing in the ledger) or leave (yourself) |
| `POST` | `/api/expense-groups/:id/entries` | `SaveExpenseGroupEntryInput` (`transactionId` attaches yours) |
| `PUT` / `DELETE` | `/api/expense-groups/:id/entries/:entryId` | Whoever recorded it only |
| `GET` | `/api/expense-groups/:id/entries/:entryId/candidates` | Your transactions that could be your side of it |
| `PUT` / `DELETE` | `/api/expense-groups/:id/entries/:entryId/transaction` | Attach / detach yours |
| `POST` | `/api/expense-groups/:id/invite` (`/renew`) | The join link (`{ token }`) |
| `GET` | `/api/group-invites/:token` | **Public** preview |
| `POST` | `/api/group-invites/:token/join` | `{ memberId? , displayName? }` → `{ groupId }` |

`DisplayRow.group` (`{ groupId, groupName, entryId, entryKind }`) marks
ledger rows attached to an entry.

## 5. Design decisions

- **A separate shared ledger, not more `transaction_shares`.** Shares are
  per user and per pair. Alice's "Carol" and Bob's "Carol" are different
  rows, and Alice can't see a cost Bob paid for Carol. A group needs one
  member list and one ledger everyone sees, so balances and "who pays whom"
  agree for everyone.
- **Members belong to the group, not to anyone's People.** A plain-name
  member is the group's name for someone. Adding someone from your People
  copies their name (and, if connected, their Frugal account).
- **One reusable link per group** (Tricount-style) instead of one link per
  person: whoever joins says which name they are. Any member can make it;
  `renew` replaces it. Archiving a group stops it working.
- **Anyone records anything; only the recorder edits it.** Any member can
  record expenses paid by others and payments between others, as in
  Tricount. This is how people not on Frugal get counted. Edits stay with
  whoever recorded the entry, as with paybacks.
- **Group balances stay on the group.** They aren't folded into a person's
  balance on their page. A group's "Sam" isn't necessarily one of your
  People, and with simplified settle-up the pairwise "who owes whom" isn't
  well defined. Net worth does include them.
- **Simplified settle-up** (Splitwise's "simplify debts") is a suggestion,
  computed on read. Nothing about it is stored.

## 6. Risks and follow-ups

- **Spending on costs others paid** is recognised when the user pays it back
  (cash basis), as with paybacks today. With simplified settle-up, someone
  can be squared up without paying back exactly what others paid for them,
  so Insights can under- or over-count their trip spending by the netted
  amount. Counting each person's part of every cost at its date (accrual)
  would need rows with no transaction behind them, and FX on read, which the
  current rules don't allow.
- **The join link is a capability.** Anyone holding it can join and see
  every entry. It doesn't expire (Tricount-like). Renew replaces it,
  archiving stops it. There's no rate limiting on the public preview.
- **Deleting an entry** drops other members' links to it (a cascade). Their
  transactions stay in their accounts, simply no longer attached.
- **Notifications** (`docs/linked-people.md`): other members' activity
  shows as updates, opening the group: "Riley added you to **Lisbon trip**",
  "Riley added **Fado dinner** to Lisbon trip" (a cost you paid or have a
  part in), "Riley paid you back **€40.00** in Lisbon trip" (a payment to
  you). Only entries recorded by someone else, only when they're created
  (edits don't notify; a deleted entry takes its notice with it). Read from
  the group tables under RLS (`PeopleService.groupNotices`), no schema of
  its own. Not notified: someone joining through the link (no join time is
  stored), renames, archiving.
- **Not done**: categories on group entries (the attached transaction has
  the category), receipts, recurring entries, a per-member "your share of
  the trip" chart, adding a group member to your People, merging two
  members.
