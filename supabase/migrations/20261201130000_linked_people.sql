-- Linked people: a person in your People list can be another Frugal user.
--
-- A contact with linked_user_id is "linked" to that app user. Links are
-- two-sided: when A links a contact to B, B automatically gets a contact for
-- A, linked back (link_back). A link is *active* while both sides point at
-- each other; unlinking on either side clears both (unlink_other_side).
--
-- Over an active link both users see one balance, mirrored:
--
--   my balance with them = Σ my shares on my contact for them
--                        − Σ their shares on their contact for me
--                          (except those matched to one of my shares)
--
-- A payment between linked users is usually recorded twice — money out in
-- the payer's ledger, money in in the payee's — so two whole-transaction
-- shares that are equal and opposite can be paired with
-- counterpart_share_id; a matched pair counts once. Matching runs in the API
-- (apps/api/src/modules/people/linked-shares.ts). The pointer is written by
-- the user who owns the row only; the other share is never touched.
--
-- Tenant isolation is unchanged: RLS on contacts / transaction_shares is
-- still user_id = current_app_user_id(). Everything cross-tenant goes through
-- the SECURITY DEFINER functions below, each scoped to the caller
-- (current_app_user_id()) and executable by app_service only.

alter table contacts
  add column linked_user_id uuid references auth.users (id) on delete set null;

-- Who the contact was linked to before an unlink, so linking the same two
-- people again reconnects the same contacts (and their history) instead of
-- creating new ones.
alter table contacts
  add column unlinked_user_id uuid references auth.users (id) on delete set null;

alter table contacts
  add constraint contacts_not_linked_to_self check (linked_user_id is null or linked_user_id <> user_id);

-- One contact per linked user, per owner.
create unique index contacts_user_linked_user_key on contacts (user_id, linked_user_id) where linked_user_id is not null;
create index contacts_linked_user_idx on contacts (linked_user_id) where linked_user_id is not null;

alter table transaction_shares
  add column counterpart_share_id uuid references transaction_shares (id) on delete set null;

-- A share pairs with at most one other share.
create unique index transaction_shares_counterpart_key on transaction_shares (counterpart_share_id) where counterpart_share_id is not null;

-- ── Display name of a user, as others see it ────────────────────────────────

create or replace function frugal_display_name(target uuid) returns text
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select left(coalesce(nullif(btrim(p.display_name), ''), nullif(split_part(u.email, '@', 1), ''), 'Frugal user'), 70)
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.id = target
  $$;

-- ── Find a Frugal user by exact email (never yourself) ──────────────────────

create or replace function find_frugal_user(lookup_email text)
  returns table (user_id uuid, display_name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select u.id, public.frugal_display_name(u.id)
    from auth.users u
    where current_app_user_id() is not null
      and lower(u.email) = lower(btrim(lookup_email))
      and u.id <> current_app_user_id()
    limit 1
  $$;

-- ── Give the other user a contact for the caller, linked back ───────────────
--
-- Only once the caller has a contact linked to other_user. If the other user
-- already has a contact linked to the caller, nothing happens; if they have
-- one that was linked to the caller before an unlink, it's linked again.
-- Otherwise a new one is created, named after the caller's display name,
-- numbered when the other user already has someone by that name (their own
-- text contact is never taken over).

create or replace function link_back(other_user uuid) returns void
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
    base_name text;
    candidate text;
    n int := 1;
  begin
    if me is null or other_user is null or other_user = me then
      raise exception 'invalid link' using errcode = '22023';
    end if;
    if not exists (select 1 from contacts where user_id = me and linked_user_id = other_user) then
      raise exception 'link the contact first' using errcode = '42501';
    end if;
    if exists (select 1 from contacts where user_id = other_user and linked_user_id = me) then
      return;
    end if;
    update contacts set linked_user_id = me, unlinked_user_id = null
    where id = (
      select id from contacts
      where user_id = other_user and unlinked_user_id = me and linked_user_id is null
      order by created_at
      limit 1
    );
    if found then
      return;
    end if;
    base_name := coalesce(public.frugal_display_name(me), 'Frugal user');
    candidate := base_name;
    while exists (select 1 from contacts where user_id = other_user and lower(display_name) = lower(candidate)) loop
      n := n + 1;
      candidate := base_name || ' ' || n;
    end loop;
    insert into contacts (user_id, display_name, linked_user_id) values (other_user, candidate, me);
  end;
  $$;

-- ── Unlink: the other user's contact for the caller becomes a plain name ────

create or replace function unlink_other_side(other_user uuid) returns void
  language sql security definer
  set search_path = public, pg_temp
  as $$
    update contacts set linked_user_id = null, unlinked_user_id = current_app_user_id()
    where current_app_user_id() is not null
      and user_id = other_user
      and linked_user_id = current_app_user_id()
  $$;

-- ── The caller's linked contacts: is the link active, and who is it ─────────

create or replace function linked_contact_status()
  returns table (contact_id uuid, linked_user_id uuid, linked_back boolean, their_name text)
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select
      mine.id,
      mine.linked_user_id,
      exists (select 1 from contacts theirs where theirs.user_id = mine.linked_user_id and theirs.linked_user_id = mine.user_id),
      public.frugal_display_name(mine.linked_user_id)
    from contacts mine
    where mine.user_id = current_app_user_id()
      and mine.linked_user_id is not null
  $$;

-- ── Shares linked users made with the caller, over active links ─────────────
--
-- Only what the caller needs to see their balance: the share, the date,
-- description, currency and total of the transaction. Never its account,
-- category or anything else.

create or replace function linked_incoming_shares()
  returns table (
    share_id uuid,
    my_contact_id uuid,
    from_user_id uuid,
    amount numeric,
    counterpart_share_id uuid,
    transaction_date date,
    currency_code text,
    description text,
    transaction_amount numeric
  )
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, mine.id, s.user_id, s.amount, s.counterpart_share_id, t.date, t.currency_code, t.description, t.amount
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id
    join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
  $$;

-- Only the API may call these (PostgREST must not expose them to anon/authenticated).
revoke all on function frugal_display_name(uuid) from public, anon, authenticated;
revoke all on function find_frugal_user(text) from public, anon, authenticated;
revoke all on function link_back(uuid) from public, anon, authenticated;
revoke all on function unlink_other_side(uuid) from public, anon, authenticated;
revoke all on function linked_contact_status() from public, anon, authenticated;
revoke all on function linked_incoming_shares() from public, anon, authenticated;

grant execute on function frugal_display_name(uuid) to app_service;
grant execute on function find_frugal_user(text) to app_service;
grant execute on function link_back(uuid) to app_service;
grant execute on function unlink_other_side(uuid) to app_service;
grant execute on function linked_contact_status() to app_service;
grant execute on function linked_incoming_shares() to app_service;
