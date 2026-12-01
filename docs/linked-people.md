# Linked people: other Frugal users as People

A person in your People list can now be **another Frugal user**, not just a
name. When you add someone that way, the two of you share **one balance**:
anything either of you splits with the other shows up on the other's People
page as soon as it's saved. There are no messages, invites or notifications.
The data is simply there the next time the page loads.

This builds on the People feature (contacts, shares, settle up) from the
`agent/t-2-people-groups-shared-with-people-and-tra` branch. Everything said
there still holds: a share is one person's part of one transaction, signed like
a balance, and a balance is the sum of shares.

## 1. What the user sees

| Where | What's new |
| --- | --- |
| People page header | **Add person** opens a sheet with two choices: **On Frugal** (their sign-in email, plus an optional name) or **Just a name** (as before). |
| People list, ContactPicker | A small link icon next to linked people. In the picker, typing an email offers **Add Frugal user "…"**. |
| Person page | An **On Frugal** badge. **Edit** gets **Link to their Frugal account** or **Unlink from Frugal**. A **Shared by {name}** card lists what they shared with you from their side: description, date, what they paid or received, and what it does to your balance. A payment you both recorded is marked **Counted once**. |
| Balances everywhere | The balance with a linked person (People page, Home's People card, settle up, net worth now and over time) includes their side. |

### Example

1. Alice adds `bob@example.com`. Bob instantly has **Alice** in his People.
2. Alice pays a $100 dinner and splits it with Bob for $25.
   - Alice sees "Bob owes you $25".
   - Bob sees "You owe Alice $25". The dinner appears under *Shared by Alice*.
3. Bob e-transfers $25 and marks it on his side with **Settle up** (money out, shared wholly with Alice). Both now see "Settled up".
4. Alice later imports her bank statement. She marks the incoming $25 as "Someone paid you back" from Bob. The two records are **matched automatically**, so the payment still counts once and both stay settled up.

## 2. Data model

Migration: `supabase/migrations/20261201130000_linked_people.sql`. The drizzle
mirror is in `apps/api/src/db/schema.ts`.

| Column | Meaning |
| --- | --- |
| `contacts.linked_user_id` | The Frugal user this person is. `null` means just a name. It is unique per owner (`contacts_user_linked_user_key`), so you can have at most one person per Frugal user. A check constraint stops you linking to yourself. |
| `contacts.unlinked_user_id` | Who the contact was linked to before an unlink. Linking the same two people again reconnects these same contacts, and their history, instead of creating new ones. |
| `transaction_shares.counterpart_share_id` | The other user's share that records **the same payment**. It is unique, so a share is in one pair at most. It uses `on delete set null`: if either side deletes their transaction, the pair dissolves. |

**Each user still only writes their own rows.** RLS on `contacts` and
`transaction_shares` is unchanged (`user_id = current_app_user_id()`).

### Two-sided links

When A links a contact to B, the API calls `link_back(B)`. That gives B a
contact for A, linked back. The link is **active** while both contacts point
at each other (`Contact.link.active`). B's new contact is named after A's
display name, which comes from `profiles.display_name`, or the part of A's
email before the `@`. If B already has someone by that name, a number is
added ("Alice 2"). B's own text contact "Alice" is **never** taken over
silently, because that would expose B's private history to A.

Unlinking, from either side, clears **both** contacts' `linked_user_id`
(`unlink_other_side`). Each user keeps a plain-name contact with their own
shares. The `unlinked_user_id` memo makes re-linking reconnect those same
contacts.

## 3. Cross-user access: SECURITY DEFINER functions

Sharing a balance needs a few reads and one write across users. They can't go
through RLS, so they are small `SECURITY DEFINER` SQL functions. Each one is
scoped to the caller (`current_app_user_id()`, which `runInTenantContext`
sets). They are executable by `app_service` only. `EXECUTE` is revoked from
`public`, `anon` and `authenticated`, so PostgREST can't expose them.

| Function | What it does | Guard |
| --- | --- | --- |
| `find_frugal_user(email)` | Returns `(user_id, display_name)` for an exact, case-insensitive email match. | Never returns the caller. No partial matches. |
| `frugal_display_name(user)` | The name others see. | Internal helper. |
| `link_back(other)` | Gives `other` a contact for the caller (or re-links their old one). | Refuses unless the caller already has a contact linked to `other`. The name comes from the caller's profile and is never passed in. |
| `unlink_other_side(other)` | Clears `other`'s contact that links to the caller. | Touches only a row that points at the caller. |
| `linked_contact_status()` | For each of the caller's linked contacts: whether the other side links back, and their name. | Caller's contacts only. |
| `linked_incoming_shares()` | Shares other users made on their contact for the caller. | **Active links only** (both sides point at each other). Returns only the share, its counterpart pointer, and the transaction's date, description, currency and total. **Never** the account, category, notes or anything else. |

The API calls these from `people-store.ts` and `people.service.ts` inside
`runInTenantContext`, like every other tenant query.

## 4. Balance math

The rules are pure functions in `apps/api/src/modules/people/linked-shares.ts`,
unit-tested in `apps/api/test/people/linked-shares.test.ts`:

```
my balance with them = Σ my shares on my contact for them
                     − Σ their shares on their contact for me,
                       except those matched to one of my shares
```

The sign flips because their share is signed like **their** balance: +25
means "Bob owes Alice", which is −25 from Bob's side.

### Why matching exists

Expense splits are recorded once, by whoever paid. **Payments are usually
recorded twice**, because both users track their own bank accounts:

- the payer's money out is shared wholly with the payee (+);
- the payee's money in is shared wholly with the payer (−).

Without dedupe, a $25 payment recorded on both sides would count $50. Two
shares are a **pair** when:

- they are on the two contacts of the same link;
- they are in the same currency and equal and opposite (they sum to 0 to the cent);
- **both are whole**, meaning each share is its transaction's full amount;
- they are dated within **7 days** of each other (`MATCH_WINDOW_DAYS`). This applies when pairing, not when reading.

**Auto-matching** runs on every share write (`writeShares` → `rematch`) and
when a person is linked. For each saved share it picks the closest-dated
unpaired candidate (`findCounterpart`) and stores the pointer **on the saving
user's own row**. The other user's row is never written. Each read
re-validates pairs (`matchedPairs`), so a pair edited out of shape (say, an
amount changed) stops counting as matched rather than going wrong silently.

**Invariant:** for any two linked users, `balance(A→B) = −balance(B→A)`
exactly, matched or not. A matched pair sums to zero, and every other share is
counted on both sides with opposite signs. The tests check this on a mixed
history.

### Where it flows

`loadPersonEvents` (in `people-store.ts`) appends the mirrored, unmatched
incoming shares to the user's own share events. Everything built on it picks
them up unchanged:

- the People list and Home card (`PeopleService.people`);
- person detail (`person`), with its new `linkedShares` list;
- settle-up direction and candidates;
- net worth now and over time (`AccountsService` → `loadPeopleBalances`).

Rate warming also includes incoming currencies (`linkedCurrencyCodes`), both
in `PeopleService.warm` and in `AccountsService.warmUserCurrencies`. Warming
still happens before the tenant read, never inside it.

## 5. API

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/contacts/link` | `{ email, displayName? }` | Add a Frugal user. 404 if no such email (or it's yours). 409 if already in your people. If you had them linked before, that contact is reconnected. |
| `POST` | `/api/contacts/:id/link` | `{ email }` | Link an existing person. Their history becomes shared. An empty auto-created contact for the same user is replaced. If that contact has shares, you get a 409. |
| `DELETE` | `/api/contacts/:id/link` | | Unlink, on both sides. |
| `DELETE` | `/api/contacts/:id` | | Unchanged, but deleting a linked person also unlinks the other side. |

Shape changes (`packages/shared-types/src/people.ts`):

- `Contact.link: { active, frugalName } | null`
- `PersonShareItem.matched`
- `PersonDetail.linkedShares: LinkedShareItem[]`
- `LinkContactInputSchema`

The linked user's id and email are never returned.

## 6. Design decisions and alternatives

- **Mirror, don't copy.** B's balance is computed from A's rows on read, never
  copied into B's tables. Edits and deletes on A's side show up for B at once,
  and nothing can drift. The cost is one extra SQL function call per balance
  read.
- **Auto-create the reverse contact, without an invite or accept step.** The
  ticket says no messages, and new splits should simply show. The two-sided
  link plus one-click **Unlink** on either side is the safety valve.
- **Don't merge into an existing text contact automatically.** If B already
  has a plain "Alice", B gets "Alice 2". B can't currently merge the two (see
  follow-ups). Silently merging would reveal B's private history with "Alice"
  to the real Alice, who may not even be the same person.
- **Exact email lookup.** This is the least surprising identifier and needs no
  new user-facing handle. It does let a signed-in user check whether an email
  is registered (see risks).
- **Pairs are stored as a pointer on one row, not a join table.** Each user
  only ever writes their own rows, so no cross-tenant writes are needed apart
  from `link_back` and `unlink_other_side`.
- **No real-view / Insights change.** A linked person's expense on your behalf
  isn't a transaction in your ledger. It moves your balance (and net worth),
  not your spending charts. This is the same as before when someone pays for
  you.

## 7. Risks and follow-ups

- **Email enumeration.** `find_frugal_user` confirms whether an email has an
  account, and there's no rate limiting in the API. That's acceptable for a
  personal app among friends; a public deployment should add throttling or an
  invite code.
- **Unwanted links.** Anyone who knows your email can add you and put shares
  on your People page. Unlink removes them, but they could link again. A
  block-list is a follow-up.
- **Mis-matching.** Two genuinely different payments of the same amount within
  7 days could pair up. Each would then count once instead of twice, and both
  sides would still be mirrors. There's no UI to unpair manually yet. A
  workaround is to edit one share.
- **Unlinking changes balances.** After an unlink each side counts only its
  own shares, so the two balances usually stop matching. The confirm dialog
  says so.
- **Transaction edits don't re-run matching.** Matching runs on share saves
  and links. Editing a paired transaction's amount makes the pair invalid on
  read, and it counts twice until a share is saved again.
- **Not done:** merging an auto-created contact into an existing one,
  multi-person groups shared across users, notifications, showing the other
  user's avatar.
