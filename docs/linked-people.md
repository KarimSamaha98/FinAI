# Connected people: other Frugal users as People

A person in your People list can be **another Frugal user**, not just a name.
You find them by **email or username** and send a **connection request**.
Once they accept, **the costs either of you split with the other, and the
paybacks between you, are in sync**: they appear on the other person's People
page as soon as they're saved, with no messages involved, so your balances
always agree. A payback you both recorded is **matched** and counts once
(§11).

This builds on the People feature (contacts, shares, settle up; #49). A share is still
one person's part of one transaction, signed like a balance, and a balance is
still the sum of shares.

> **Revision, 2026-12-25 (owner decision): people are two-member ledgers.**
> A person is now an expense group of two (§12). Connected people share
> it, so there's nothing to mirror or match any more. Each person links
> their own transaction to an entry. Where older sections disagree, §12 wins.
>
> **Revision, 2026-12-13 (owner decision): paybacks sync too.** Splits-only
> sync let two people's balances drift until both recorded every payment,
> which breaks long-running tabs and invite previews. Now reimbursements sync
> like splits. The same payment recorded by both people is matched, with
> one side's `counterpart_share_id` pointing at the other's, and counts once.
> Matching is always a user's choice, never automatic, apart from a one-off
> pairing of existing duplicates in the migration. See §11. Where this
> document still says "payments stay in each person's own books", §11 wins.
>
> **Revision, 2026-12-02 (owner feedback).** The first version auto-added the
> other user, synced payments too, and matched payments recorded on both
> sides. It now:
> - uses **usernames** and a search dropdown;
> - asks for **consent** through requests in Notifications;
> - syncs **splits only**.
>
> The matching layer is gone.
>
> **Revision, 2026-12-03 (preview feedback).**
> - The person page is **one list**, like Transactions. Rows that sync say
>   **In sync**; everything else has no label.
> - The costs the other person split with you are rows in that list too,
>   with a category tile. Clicking one shows *Who paid* and *How it's split*
>   (read-only).
> - Expenses get **"You paid someone back"**.
> - `pnpm seed:demo:friends` tops up the demo connections in any database,
>   a branch preview's included.

## 1. What the user sees

| Where | What's new |
| --- | --- |
| **Settings → Profile** | **Username** (`@…`): 3–20 lowercase letters, numbers, `_` or `.`, unique. Every account has one; existing accounts got one generated from their email. |
| **People → Add person** | **On Frugal**: type an email or username. Matches drop down as you type, showing name and `@username` (never an email). You must pick one before **Send request** is enabled. **Just a name** works as before. |
| **Person page** | A connection badge: **Connected**, **Request sent**, **Declined** or **Not connected**, plus `@username` and a one-line explanation. A **⋯ More actions** menu has **Unlink** / **Cancel request** (connecting a plain-name person is in the **Invite** dialog, §10). Below that is **one list, like Transactions** (day headers), mixing two kinds of row with the same card layout: category tile, description, category, a payback's note where it applies (§11), and the amount. No account and no "who paid" on the card. Your own transactions with them open the shared view, where you can edit. Every card shows the transaction's **full amount**, whoever paid it, **without a sign and in the neutral colour**. The list reads as a history; which way the money went (and your part) is in the view a card opens. Clicking a cost they paid and split with you opens *Who paid* / *How it's split* read-only, since only they can change it. Since 2026-12-13 everything syncs, so only paybacks carry a note (§11). |
| **Transactions → an expense** | **Split with people**, and now **You paid someone back**: the whole expense was you paying a person back. It comes off what you owe them, and like "Someone paid you back" on money in, it stays in your own books. |
| **Notifications** (sidebar, bell) | One list, one line per row, requests first. **Requests**, things to answer: **Accept** (as a new person, or as someone already in your People) or **Decline**. Accepting turns the row into an update, "You're now connected with Morgan Lee" (already seen; it opens them); declining just removes it, so a later request from them is a fresh one (as Instagram does with follow requests). **Updates**, things to know: someone accepted or declined your request, or joined Frugal from your invite; a connected person **split a cost with you** ("Riley split *Concert tickets* with you"); a connected person **paid you back** ("Riley paid you back $60"; it syncs to your balance, and if you recorded the same money you can link the two on their page, §11); and **group activity** by other members (added you to a group, a cost you're in, a payment to you; these open the group, see `docs/expense-groups.md`). No buttons; the split and pay-back rows open that person. Opening the page marks them seen (a dot marks the ones that were new until you leave), and seen ones stay: the page lists 20 updates (or every new one), and **Show more** adds 20 older ones at a time, back to the very first. Nothing is stored for this: notifications are read from live rows, so a deleted split, an unlink, a declined request or a deleted person takes its notifications with it. The sidebar shows a **count** of requests to answer, or, with none, a **dot** for updates not seen yet. The Shared page also shows a banner when requests are waiting. |
| **Balances** | The balance with a connected person (People page, Home card, settle up, net worth now and over time) includes the costs they split with you. |

### Example

1. Alice searches `bob` and picks **Bob · @bob**, then sends the request.
   Bob is in Alice's People right away, marked **Request sent**.
2. Alice splits a $100 dinner with Bob for $25. Alice sees "Bob owes you $25";
   the dinner isn't in sync yet, so it has no label.
3. Bob opens Notifications and accepts. He chooses "Already in my People →
   Alice", attaching the request to the plain "Alice" he already had. They're
   **Connected**, and the dinner now shows for Bob too: Bob sees "You owe
   Alice $25", with Alice's dinner in his list (Alice paid $100, his part
   $25). Clicking it shows who paid and how it's split.
4. Bob e-transfers $25 and marks it **You paid someone back → Alice** (or
   uses **Settle up**). It syncs: both see "Settled up". Alice's page shows
   Bob's payback as **Only Bob recorded it**.
5. When the $25 shows up in Alice's bank, she marks it **Someone paid you
   back → Bob** and, as a second step, is offered **Link to Bob's record**.
   Linked, it's in her books too and still counts once: both cards say
   **Confirmed by both** (§11).

## 2. Data model

Migration: `supabase/migrations/20261201130000_linked_people.sql`. The drizzle
mirror is in `apps/api/src/db/schema.ts`.

| Column / table | Meaning |
| --- | --- |
| `profiles.username` | Not null and unique; `^[a-z0-9_.]{3,20}$`. Existing users are backfilled from their email's local part (`free_username` adds `2`, `3`… on a clash). New users get one from the `profiles_assign_username` before-insert trigger, which leaves `handle_new_user` untouched. Editable via `PATCH /users/me`; a taken name returns 409. |
| `contacts.linked_user_id` | The Frugal user this person is. `null` means just a name. Unique per owner, and can't be yourself. **Connected** = both users' contacts link each other. |
| `transaction_shares.kind` | `split` (their part of money you paid out) or `payment` (a reimbursement). Both sync (§11). Money in is always a payment. Money out is a split unless saved with `kind: 'payment'`: "You paid someone back" (one person, the whole amount) or Settle up. |
| `transaction_shares.counterpart_share_id` | On a payment with a connected person: the **other person's** payment share for the same money (unique). A matched pair counts once. Migration `20261220120100_shared_reimbursements.sql`. |
| `profiles.notifications_seen_at` | Updates up to this time have been seen: one watermark per user for every kind of update (an update is new when it happened after it). Starts at sign-up; existing users started at the migration. |
| `connection_requests` | `from_user_id`, `to_user_id`, `status` (`pending` / `accepted` / `declined` / `cancelled`), `responded_at`. (`sender_dismissed_at` was dropped: answers are seen through `profiles.notifications_seen_at`.) At most one pending request per direction. |

**Each user only writes their own rows.** Sending a request links *your*
contact. Accepting links one of *theirs*. Nobody creates or edits anyone
else's contact or shares.

`connection_requests` is the only table both users can see: RLS lets the
sender and the recipient read it. A guard trigger (`connection_requests_guard`)
fixes who can change what:
- only the recipient can answer a pending request (accept or decline);
- only the sender can cancel it, or mark the answer seen;
- answered requests never change again.

### Link status (`linkStatus` in `people/linked-shares.ts`)

| Status | When |
| --- | --- |
| `connected` | They have a contact linked to you. |
| `pending` | Your latest request to them is waiting. |
| `declined` | Your latest request was declined. |
| `disconnected` | Anything else: they unlinked you, or you withdrew. |

Linking someone whose request is waiting accepts their request. Linking
someone who still links you connects at once, because their link is standing
consent.

## 3. Cross-user reads: read-only SECURITY DEFINER functions

All four functions are scoped to `current_app_user_id()`, which
`runInTenantContext` sets. They are executable by `app_service` only, with
`EXECUTE` revoked from `public`, `anon` and `authenticated` so PostgREST can't
expose them. **None of them writes.**

| Function | Returns | Guard |
| --- | --- | --- |
| `search_frugal_users(q)` | Up to 8 `(user_id, username, display_name)` | An exact, case-insensitive **email**, or a **username prefix** (2+ characters; `@bob` works). Never the caller. Never returns emails, and partial emails don't match. |
| `frugal_public_profile(user)` | `(user_id, username, display_name)` | Only for someone you have a request with, either direction, or a link with, either way. |
| `linked_contact_status()` | For each of your linked contacts: whether they link back, plus their username and name | Your contacts only. |
| `linked_incoming_payments()` | Their **payment** shares on their contact for you (§11) | **Connected links only.** The share, the transaction's date, description, currency, amount and category, when it was recorded, and which of your shares it's matched with. Never the account or notes. |
| `linked_incoming_shares()` | Their **split** shares on their contact for you | **Connected links only, splits only.** Only what your card and the split view need: the share; the transaction's date, description, currency, total and **category (name and icon)**; the payer's own part; and **one unnamed sum** for anyone else on it. Never the account, notes, who else it's shared with, or their payments. |

The API returns usernames and names, never user ids or emails.

## 4. Balance math

```
my balance with them = Σ my shares on my contact for them      (splits and payments)
                     − Σ their split shares on their contact for me
                     − Σ their payment shares on their contact for me, unmatched   (§11)
```

The sign flips because their share is signed like **their** balance: +25
means "you owe Bob", which is −25 from your side.

Every share is recorded once, by whoever owns the transaction, and both
people see it, so **the two balances always agree** (since 2026-12-13; before
that, payments stayed in each person's own books). The rules (`mirrorSplits`,
`mirrorPayments`, `matchedPayments`, `canMatch`, `linkStatus`,
`shareKindFor`) are pure functions in
`apps/api/src/modules/people/linked-shares.ts`, tested in
`apps/api/test/people/linked-shares.test.ts`:
- splits mirror;
- a payment recorded by one side settles both;
- matched by either side, a payment counts once;
- whatever is recorded, the balances are always mirrors.

`loadPersonEvents` (in `people-store.ts`) appends the mirrored splits to your
own share events. Everything built on it includes them: the People list and
Home card, person detail, settle-up direction and candidates, and net worth
now and over time. Currency warming includes their currencies
(`linkedCurrencyCodes`), and it still happens before the tenant read.

## 5. API

| Method | Path | Body | Notes |
| --- | --- | --- | --- |
| `GET` | `/api/connections/search?q=` | | Matches, as `{ username, displayName }[]`. Empty under 2 characters. |
| `POST` | `/api/contacts/link` | `{ username, displayName? }` | Adds them as a person and sends a request (or accepts theirs). 404 for an unknown username or your own; 409 if they're already in your People. |
| `POST` | `/api/contacts/:id/link` | `{ username }` | Connects an existing person. Once accepted, the costs you split with this person sync. |
| `DELETE` | `/api/contacts/:id/link` | | Unlinks your side and withdraws a waiting request. Their side shows "Not connected". |
| `GET` | `/api/notifications?before=` | | `NotificationsPage { items, hasMore }`. `items`: `connection_request` (to answer) and updates with `at` and `seen`: `connection_accepted_by_you` (always seen), `connection_answer`, `shared_with_you`, `paid_you_back`, `group_added_you`, `group_entry`. First page: requests, then every unseen update and seen ones up to 20 updates. `?before=<at>` ("Show more"): the next 20 updates strictly older, no requests. |
| `POST` | `/api/notifications/seen` | `{ upTo? }` | Moves the watermark up to `upTo` (the newest update shown; now if left out, never back). The page calls it on open. |
| `POST` | `/api/connections/requests/:id/accept` | `{ contactId? , displayName? }` | Links an existing unlinked person, or a new one named after them (numbered if taken). |
| `POST` | `/api/connections/requests/:id/decline` | | |

Shape changes (`packages/shared-types`):
- `Profile.username` and `UpdateProfileInput.username`;
- `Contact.link: { status, username, frugalName } | null`;
- `PersonShareItem.kind`;
- `PersonDetail.linkedShares` (their splits);
- `LinkContactInput { username }`, `FrugalUserMatch`, `NotificationItem`, `AcceptConnectionInput`.

## 6. Design decisions

- **Consent first.** Nothing appears in anyone's People until they accept,
  and accepting means the recipient writes their own contact. That's also
  why the cross-user functions are read-only.
- **Splits and paybacks sync; matching is the user's choice** (revised
  2026-12-13; it was "splits sync, payments don't"). Balances that drift
  apart break long-running tabs and invites. Each person still imports their
  own bank, so the same payment can be recorded twice; the app offers to
  link the two (§11) rather than matching silently.
- **Usernames are found by prefix; emails only by exact match.** Typing part
  of an address never reveals whose it is, and results never show emails.
- **Accepting can attach to an existing person.** If Bob already tracked
  "Alice" as a name, he can link that contact, so his past splits with her
  become visible to her. The sheet says so.
- **Unlinking is one-sided.** You stop seeing their splits and they stop
  seeing yours; each keeps their own records.
- **Notifications are derived** from `connection_requests` and, for splits and
  pay-backs, from the other user's `transaction_shares` through the read-only
  `linked_share_notices(max_rows, before)` (newest first, older than `before` for "Show more"; connected links only; their money out only;
  only who, the share, and the transaction's description, date, currency and
  total). There's no notifications table: "seen" is one watermark per user.
  Only a **new** share notifies (editing an amount keeps the row); edits,
  deletions and unlinking don't. `NotificationItem` has a `kind`, so other notices can be
  added later. It was called the Inbox; it became Notifications because
  answers to your requests are news, not to-dos: requests to answer are
  counted, updates only get a dot that clears when you look.
- **The migration was rewritten in place** (it's unmerged). Anyone who
  applied the first version locally needs `supabase db reset`.

## 7. What counts as your spending (real view and Insights)

The real view, which Transactions' real mode and Insights both use, counts
your part of each shared transaction (`userPart`):
- **A cost you split:** your own portion stays spending; what others owe
  comes off.
- **A reimbursement you make** ("You paid someone back"): all of it is
  your spending, since it's your share of something they paid for. It stays
  in Transactions in both views and counts in Insights.
- **A reimbursement you receive** ("Someone paid you back"): none of it is
  yours. It shows in the nominal list only, never in Insights.

## 8. Demo data and branch previews

`pnpm seed:demo` creates both demo friends: Riley connected, and Morgan's
request waiting in the demo user's Notifications. The demo user also starts
with new updates (Riley accepted, Riley's two splits). A branch preview's database is a
copy of the main one plus the branch's migrations, so it has no connections.
Run `pnpm seed:demo:friends -- --database preview_t6` (any preview's name) to
add whatever is missing. It's idempotent. `--reset-requests` gives Morgan a
fresh pending request after you've answered it, and makes the demo user's
updates new again. Logins are shared with the
main database, so `riley@` and `morgan@` must exist there before the preview
copy is made; the script creates them if needed and tells you to rebuild the
preview if they were missing from it.

## 9. Risks and follow-ups

- **Old settle-ups that paid someone** were stored as plain shares. Money out
  can't be told apart from a cost paid wholly for them, so the backfill marks
  them `split`. Once that person is connected, those rows sync as splits.
  Money in was correctly backfilled as `payment`.
- **Username enumeration.** Anyone signed in can list usernames by prefix,
  and check whether an exact email has an account. That's normal for this
  kind of app, but the API has no rate limiting.
- **Re-requesting after a decline is allowed**, and there's no block-list
  yet. Repeated requests are possible.
- **No push or email notifications.** Only the sidebar's count or dot and
  the Shared page banner. Notifications refresh when pages reload or after
  an action, not live.
- **Their category is shown by name.** Categories are per user. If you have
  a category of the same name, its icon and colour are used; otherwise
  theirs shows in grey. You can't recategorize their transaction.
- **Not done:** merging duplicate contacts, groups shared across users (now: `docs/expense-groups.md`),
  showing the other user's avatar.

## 10. Inviting people who aren't on Frugal yet

Splitting a cost with someone who isn't on Frugal is how Frugal users bring
their friends in. Finding someone on Frugal comes first; **"Not on Frugal
yet"** is the fallback, the last option of the search.

### The flow

| Who | Where | What happens |
| --- | --- | --- |
| Inviter | **People → Add person** | One search field (email or username). The dropdown ends with **Not on Frugal yet: add "…" by name and invite them** (or "They're not on Frugal yet" under the field). Adding by name ends on the **Invite *name* to Frugal** dialog (below). |
| Inviter | **Split with people** (`ContactPicker`) | Typing lists your People, then **On Frugal** matches (picking one adds them and sends a request), then **Add "…" (not on Frugal yet)**. Saving a split that includes people not on Frugal ends on an **Invite** step: the message they'll get, then one row per person (their part, **Copy invite**). |
| Inviter | **Person page** (a plain-name person) | The header has **Invite** and (with a balance) **Settle up**; Rename / Unlink / Delete sit in a **⋯ More actions** menu in the card's corner. **Invite** opens the **Invite *name* to Frugal** dialog: the message as it will be sent, like a chat bubble, with the link as a chip (never the raw URL), then **Copy invite** (primary) and **Share…** where the device has a share sheet. Links work once, for 30 days; pressing Invite after one expired gives a new one, so there's nothing to manage. Someone already on Frugal: **Already on Frugal? Connect their account** in the same dialog. "Copied" shows in the button, so the dialog never changes size. |
| Invitee | **`/invite/<token>`, step 1: What's shared** (public) | Laid out like a person page: Alice's initials, "Alice invited you to Frugal", a status chip (**You owe Alice**) and the amount, then **every** cost Alice split with them **in full**, as transaction cards under day headers (category tile, description, category, the whole amount, neutral; up to 100, then "and N older costs"). Then **Sign up to keep these**, or **Already on Frugal? Log in to add these**. |
| Invitee | **step 2: Your account** | A one-line summary ("3 costs from Alice · You owe Alice …") with Back. Then **sign-up**: the name Alice gave them filled in, country and currency guessed from the browser (falling back to the shared costs' currency). Or **log in**. A browser that's **already signed in** shows **Continue as *email*** or **Use a different account**. |
| Invitee | after sign-up or log in | The invite is redeemed at once: they land on **Alice's person page**, connected, with Alice's costs and paybacks showing for both. With no accounts yet, People shows a **Set up your first account** hint (`NoticeBox`) that opens Transactions with the Add account form (`/accounts?add=account`). If connecting fails, the page says why and offers **Try again**. |
| Inviter | **Notifications** | "Jamie Chen @jamie **joined Frugal from your invite**". Jamie's person is now **Connected**, and what they split syncs both ways. |

**Nothing connects by itself.** Sessions are per browser, so a link opened in
another tab of a signed-in browser sees that login. The page only connects
when the person acts on it: signing up or logging in there, or
**Continue as …**. Nothing is stored between tabs. **The inviter opening
their own link** sees step 1 as the invitee will, with a note that it can't
be used while they're signed in.

If email confirmation is on, sign-up shows "check your email". The
confirmation link returns to `/invite/<token>`, signed in, where
**Continue as …** finishes.

A used link says so ("If that was you, Alice is in your People already"); a
replaced one asks for the new link.

**Copying works over plain http too.** The Clipboard API only exists on
https or localhost; `copyText` (`lib/clipboard.ts`) falls back to a hidden
textarea **inside the open dialog**. A modal `<dialog>` makes everything
outside it inert, so a textarea in `<body>` can't be selected and the copy
fails silently. Only if both fail does the link appear, selectable, to copy
by hand.

### Data and security

Migration `supabase/migrations/20261220120000_contact_invites.sql`; drizzle
`contactInvites` plus `connectionRequests.viaInvite`.

| Column / table | Meaning |
| --- | --- |
| `contact_invites` | `user_id` (the inviter), `contact_id`, `token` (32 url-safe characters, made by the API), `accepted_by`/`accepted_at`, `revoked_at`. At most one open invite per person. RLS: owner only. |
| `connection_requests.via_invite` | The accepted request recorded when someone joins from an invite (the Notifications update). |

- **The token is the capability.** It's single-use and revocable, and only its owner can read it.
- **`contact_invite_preview(token)`** (read-only, SECURITY DEFINER, `app_service` only) backs the **unauthenticated** `GET /api/invites/:token`. It never reads `current_app_user_id()`. It returns the inviter's name and username, the name they gave the person, the status, and (while open) the inviter's **split** shares on that person (at most 100, newest first, plus `totalCount`). Never payments, accounts, notes or anyone else on a cost.
- **`redeem_contact_invite(token, name)`** (SECURITY DEFINER, `app_service` only, called inside `runInTenantContext`) is **the one place where one user's action writes another user's row**. Both consented: the inviter by making the link, the caller by redeeming it. Its writes are exactly these:
  - link the invited contact to the caller;
  - create (or reuse) the caller's contact for the inviter, linked back;
  - mark the invite accepted;
  - accept the inviter's waiting request (or insert an accepted `via_invite` one) and cancel the caller's.

  It refuses your own invite, a used or revoked one, and an inviter who already has another person linked to you. Redeeming your own used invite again returns the same contact.
- Linking a plain-name person through the search (or accepting a request onto them) revokes their open invite.

### API

| Method | Path | Notes |
| --- | --- | --- |
| `POST` | `/api/contacts/:id/invite` | The open link, made if there isn't one (idempotent). 409 if the person is linked. |
| `POST` | `/api/contacts/:id/invite/renew` | Revokes the open link and makes a new one (not used by the web app; links expire instead). |
| `GET` | `/api/invites/:token` | **Public.** `InvitePreview`. 404 for an unknown token. |
| `POST` | `/api/invites/:token/accept` | `{ displayName? }` → `{ contactId }`. 404 / 409 with a sentence (`inviteErrorMessage`); `account_not_ready` (409) when the account has no row in this database (only possible on a preview). |

Shape changes: `Contact.invite` (the open link, `GET /contacts` only),
`NotificationItem.connection_answer.viaInvite`, `ContactInvite`, `InvitePreview`,
`AcceptInviteInput`, `AcceptInviteResult`.

### Design decisions

- **Links, not emails.** Frugal doesn't send email yet, and people split
  costs over chat anyway. The share message names the cost and the person's
  part, which is what gets the link opened.
- **Show before asking.** The invite page shows what was shared before
  asking for an account; the account is what keeps it in sync.
- **Joining is consent, so there's no second request.** Redeeming connects
  both sides at once, instead of sending the new user a request to accept.
- **Links expire after 30 days; users never manage them.** A link works
  once, for 30 days. Asking for a person's invite again (the Invite button)
  returns the open link, or a new one if it expired. There's no "reset" in
  the UI (owner review, 2026-12-13): a leaked link dies when it's used or
  after 30 days. `POST /contacts/:id/invite/renew` still exists for support.
- **One next step for new users: their first account.** Home, Transactions
  and Insights need an account first, so People shows a single hint
  (`NoticeBox`) for anyone without one, rather than a tour of features.
- **The message is personal and concrete.** It greets them by first name and
  says what was split and their part ("Hi Sam, I split Dinner at Lucia
  (US$90.00) with you on Frugal. Your part is US$30.00…"), or from the
  person page what's owed so far.
- **The invite page shows the full balance**: splits and paybacks, exactly
  the inviter's balance with that person. After joining, the inviter's
  paybacks appear for the invitee as "Only … recorded it" (§11), so both start out
  agreeing.

### Risks and follow-ups

- **Anyone holding an open link sees those splits** (descriptions, dates,
  amounts). That's what makes the page work, but a link pasted in a group
  chat can be opened by anyone in it, and the first person to join takes
  it, until it's used or expires (30 days). There's no rate limiting on the public preview
  (32-character tokens make guessing impractical).
- **Branch previews share main's auth.** A preview DB is a copy of main,
  but sign-ups always land in main's `auth.users`, so an account made after
  the preview was built has no profile there: its first request 401s and the
  app signs it out, and redeeming fails on a foreign key (`account_not_ready`,
  409). This is a preview-environment problem, not the feature's: production
  has one database. AgentHub is moving to a prod instance plus one dev
  instance with its own auth (2026-12-12), which removes it; test sign-up
  there.
- **Not done:** sending the invite by email or SMS from Frugal; inviting
  from the person list in bulk; showing pending invites in a list.

## 11. Shared reimbursements (2026-12-13)

Paybacks ("Someone paid you back", "You paid someone back", Settle up)
between connected people sync like splits, so both people's balances always
agree. Each person still imports their own bank, so the same money can be
recorded by both. The app helps them **match** the two, and a matched pair
counts once.

### Model

- A payback is still one person's own `transaction_shares` row
  (`kind = 'payment'`) on their own transaction. **Each user only writes
  their own rows**, as before; there's no shared mutable table.
- `counterpart_share_id`, set on *your* payback, points at the *other
  person's* payback of the same money. The first one recorded is the shared
  record; the second person links their transaction to it. Unique: a payback
  is matched with at most one other.
- **A pair counts once** (your own share; theirs is skipped). An unmatched
  payback from either side counts on its own. A pair exists if either side
  points at the other (`matchedPayments`).
- **Matching rules** (`canMatch`): the same currency and amount, the other
  side of it (one's +x is the other's −x), and theirs not matched yet.
- **Deleting** a transaction deletes its share. If it was matched, the other
  side's payback counts on its own again; nothing is lost.
- The other person's paybacks are read through
  `linked_incoming_payments()` (read-only SECURITY DEFINER, connected links
  only, `app_service` only), like their splits.
- **Existing data:** the migration paired paybacks already recorded on both
  sides (opposite sides, same currency and amount, within 7 days, closest
  first). The rest simply became visible to the other side.

### What the user sees

| Where | What |
| --- | --- |
| **Person page** | Everything syncs, so only **paybacks** carry a note: **Confirmed by both** (each of you has a transaction for it), **Only you recorded it**, or, on their unmatched paybacks, **Only *name* recorded it** (attention colour). Splits have no note. Unmatched paybacks already count in the balance. |
| **Opening any payback** | **One view for every payback** (`PaybackSheet`), the same for the payer and the payee, each from their side: the title says who paid whom back ("Alex paid you back" / "You paid Demo User back"); the subtitle has the date and the status (**Confirmed by both** / **Only you recorded it** / **Only Alex recorded it**); **Recorded by** lists **You** (your transaction, or "Not in your accounts yet") and **them** (their record, "Not recorded yet", or "Not on Frugal: only your record counts"), with amounts. On your own payback: **Not a payback** · **Change who paid**. On one only they recorded: **Link your transaction** (your side of the same money, closest date first; "Nothing to link yet" otherwise) · **Not now** · **Link transaction**. Splits keep *Who paid / How it's split*. |
| **Someone paid you back / You paid someone back** | Two steps, in the standard fixed wizard frame (its size never changes, and no caption appears or disappears with the selection). **1. Who:** the people the balance runs the right way with, plus anyone who recorded **this** payment (listed as "Recorded this payment · …"). Settled people with no such record aren't listed. **2. Their record** (only when the chosen person recorded it): **Link to *name*'s record** (preselected when within a week; then confirmed by both, counted once) or **Record as a new payment**. |
| **Invite page** | The inviter's paybacks are listed with the costs, and the status is the full balance (**You owe …**, **… owes you**, or **Settled up**). |

### API

| Method | Path | Notes |
| --- | --- | --- |
| `PUT` | `/api/shares/:transactionId` | Also takes `counterpartShareId`: match this payment with the other person's (validated: one connected person, a payment, `canMatch`). |
| `GET` | `/api/people/payments/open?transaction=` | Connected people's unmatched paybacks that are the same money as your transaction, across everyone (`contactId` says whose), closest first; `likely` within 7 days. |
| `GET` | `/api/people/:id/payments/:shareId/candidates` | Your transactions that could be your side of their payback. |

`PersonDetail` has `linkedPayments` (their unmatched paybacks) and each
`PersonShareItem.match` (`matched` / `recorded` / `null`). `SplitGroup.payback`
(`GET /shares/:id`) has `connected` and the other side's matched record, for
the payback view.

### Not done (v1)

- **Disputes** ("I didn't receive this"): only the person who recorded a
  payback can change or delete it.
- **Amounts that differ** (a fee): matching needs the same amount.
- ~~Inbox notice for a payback the other person recorded~~: done in
  Notifications ("Riley paid you back $60", opening their page).
- **Matching in Settle up:** Settle up records a new payback. If the other
  person recorded it already, their record has settled the balance, so
  there's usually nothing left to settle.


## 12. People are two-member ledgers (2026-12-25)

> **Owner decision:** "A peer-to-peer is simply a group of 2 people in the
> backend. The frontend can still look different." §2–§4 and §11 describe
> the model this replaced (shares, mirroring, `counterpart_share_id`). Where
> they disagree with this section, this section wins.

### Model

Migration `20261225120000_people_as_direct_ledgers.sql`; drizzle in
`apps/api/src/db/schema.ts`.

- **A person is an expense group** of `kind = 'direct'` with two members:
  the user and them (a Frugal user when connected, otherwise a name).
  `contacts.direct_group_id` points at it. `ensure_direct_ledger(contact)`
  (SECURITY DEFINER, caller's contact only) makes it on first use.
- **Connected people share one ledger.** Both contacts point at the same
  group, so whatever either records is the other's too, and balances agree by
  construction. There's no mirroring (`linked_incoming_*` are gone) and no
  matching (`counterpart_share_id` is gone with `transaction_shares`).
- **Entries.**
  - A split is a `cost` entry paid by the user: one entry per person, the
    whole transaction as the amount. The user's part includes everyone
    outside the pair; `outside_amount` says how much, for display only.
  - A payback is a `payment` entry, the whole amount, from the payer to the
    payee. It can be recorded with no transaction.
  - The rules are in `people/direct-ledger.ts`.
- **Links.** Each person links **their own** transaction to an entry
  (`expense_group_links`, one per entry and user): the payer their money
  out, the payee their money in, now or later. A payback with both people's
  transactions is *In both accounts*. A transaction can be on several
  entries (a split with several people), so `expense_group_links` lost its
  unique `transaction_id`.
- **Who writes what.** An entry is written only by whoever recorded it; a
  link only by its owner (the expense-group RLS). The only cross-user writes
  are:
  - the `contacts` trigger (`contacts_direct_ledgers`, SECURITY DEFINER, the
    pair only). Connecting merges the two ledgers (`direct_connect`: one
    moves into the other, its members mapped). Unlinking splits it
    (`direct_disconnect`): the contact that changed gets a new ledger with
    the entries its owner recorded, the old one stays with the other side
    with the owner as a plain name, and links across the two halves go
    (everyone's transactions stay in their accounts);
  - `redeem_contact_invite` (unchanged; the trigger does the rest).
- **Deleting a transaction** drops the splits the user recorded from it
  (`transactions_drop_direct_splits`). Payments stay; only the link goes.
- **Existing data:**
  - each share became an entry plus its owner's link;
  - a matched payback pair became one entry (the first recorded) with both
    links;
  - connected pairs' ledgers were merged.

  Then `transaction_shares` and `linked_incoming_shares()`,
  `linked_incoming_payments()` and `linked_share_notices()` were dropped.
  `contact_invite_preview()` reads the ledger (no category any more: it lived
  on the transaction).

### API (same contracts, new meaning)

| What | Now |
| --- | --- |
| `shareId` everywhere | An entry id |
| `PUT /shares/:transactionId` | Replaces the entries with people the transaction is on. Taking someone off deletes the user's own entry, or only the user's link on theirs. `counterpartShareId` links the transaction to their entry. |
| `GET /people/:id` | `shares`: entries the user recorded or has a transaction on (`recordedByYou`). `linkedShares` / `linkedPayments`: entries the person recorded that the user hasn't linked. `transactions`: the user's linked transactions. |
| `POST /people/:id/payments` | Records a payment (optionally linked straight away) |
| `GET /people/payments/:shareId` | Any payment with a person: who paid, `recordedByYou`, your `transaction`, `inTheirAccounts`, `theirs` |
| `PATCH` / `DELETE /people/payments/:shareId` | Whoever recorded it. Money is fixed once anyone has a transaction on it. |
| `GET …/candidates`, `PUT` / `DELETE …/transaction` | Your transactions of the same money; link / unlink **yours** |
| `GET /people/payments/open?transaction=` | Payments this transaction could be your side of: with people (`mine`: you recorded it), and in groups you paid or received (`group`: the group and the other member; `contactId` null) |
| Notifications | `shared_with_you` / `paid_you_back` come from entries the person recorded. Groups' notices skip people's ledgers. |
| Net worth | `loadGroupEvents` over every ledger (people's and groups'), counted once |

### What the user sees

| Where | What |
| --- | --- |
| **Person page** | **Record payment** is always in the hero, as in a group. The wizard asks **Who paid?**, then **Match a transaction**, **Add a new transaction** or **Just record it**. A payment with no transaction of yours is a card ("Not in your accounts"). The person's own paybacks you haven't linked are "Only *name* recorded it". |
| **Any payback** (`PaymentRecordModal`) | One view, whoever recorded it. **You**: your transaction, "Recorded here · not in your accounts", or "Not in your accounts yet". **Them**: in their accounts, recorded, or not yet. **Link your transaction** (`LinkTransactionSection`) or **Unlink transaction**. **Edit payment** / **Delete** only for whoever recorded it. Opening a payback from Transactions shows the same view. |
| **Someone paid you back / You paid someone back** | Step 2 offers the payments already in the ledger of the same money: "Link to the payment you recorded" or "Link to *name*'s record". Both link your transaction to that entry. Step 1 also lists **Recorded in a group**: payments of the same money in a group you paid or received ("Priya paid you · Lisbon trip"). Picking one links the transaction to that group entry straight away (2026-12-26). |

### One workflow for people and groups (2026-12-27)

| Where | What |
| --- | --- |
| **Someone paid you back / You paid someone back** | One step. **Already recorded** lists every payment of the same money: with a person (recorded by you or them) or in a group you paid or received. Each card is the same: "Priya paid you", then where (the group, or "With Sam"), who recorded it, the date, note and amount. The closest likely one is picked to start with, and **Link** puts this transaction on it. **Or a new payback** lists the people the balance runs the right way with. |
| **Opening any reimbursement** (`PaymentView`) | The same popup for a person's payback and a group's payment. **Title**: who paid whom. **Subtitle**: date, where, who recorded it. Then the status. **Who paid** / **Who got it** show each side: your own transaction (description, account, date) or "Not in your accounts yet"; for the other side, "In their accounts", "Not in their accounts yet" or "Not on Frugal". Their transaction itself is never shown: it's theirs, and RLS keeps it private. Then **Link your transaction** or **Unlink transaction**, and **Edit** / **Delete** for whoever recorded it. A group's costs keep *Who paid / How it's split*, with your own transaction on your row. |
| **The cue** (`accountsStatus`) | "In both accounts", "Only in your accounts", "Only in Sam's accounts", "Not in anyone's accounts yet". Someone not on Frugal can't link, so only the other side counts ("In your accounts"). The same words appear in the popup, on a person's payback cards and on a group's payment rows. |
| **Transactions → Real** | A shared transaction shows your part with the whole amount under it: "of $90.00". A reimbursement you received isn't income (Insights leave it out), so instead of disappearing it shows **$0.00**, with no caption: its **Shared** badge, the meta line ("From Sam", "In Lisbon trip") and the row's menu (*Open …*) say what it is. Since 2026-12-27 every row with people or in a group carries the same **Shared** pill (no more "Payment" or the group's name). A cost paid wholly for someone shows $0.00, "of $40.00 · all theirs". Only the Transactions list asks for these rows (`?uncounted=true`); Insights, charts and the flagged count are unchanged. |

### Trade-offs and not done

- A transaction on an entry (people or group) can't change amount or
  currency. Take the people off (or unlink it) first. Before, a split could
  change amount as long as the shares fit.
- Their category isn't shown on their splits and paybacks. It lived on their
  transaction, which you can't read.
- After an unlink and a relink, links across the halves have to be made
  again.
- If both people *record* the same cash payment as two entries, each counts.
  Delete one and link to the other.
