-- Inviting people to Frugal through the costs you split with them.
--
-- A person who isn't on Frugal yet is a plain-name contact. Its owner (the
-- inviter) can make an invite link for it: /invite/<token>. Whoever opens the
-- link sees what the inviter split with that person, creates an account (or
-- logs in) and redeems it, which connects the two straight away:
--
--   * the inviter's contact gets linked to the new user;
--   * the new user gets a contact for the inviter, linked back;
--   * an accepted connection request (via_invite) tells the inviter, in
--     their Inbox, that the person joined.
--
-- The token is the capability: it is single-use, expires after 30 days
-- (INVITE_TTL_DAYS in apps/api/src/modules/people/invites.ts), and only its
-- owner can see it (RLS). Asking for a person's link again after it expired
-- makes a new one, so the user never manages links. Two SECURITY DEFINER functions, executable by
-- app_service only, do the cross-user work:
--
--   contact_invite_preview(token)  read-only, for the public invite page
--                                  (no signed-in user, so it never reads
--                                  current_app_user_id()).
--   redeem_contact_invite(token)   the one place where one user's action
--                                  writes another user's row (the inviter's
--                                  contact). Both consented: the inviter by
--                                  making the link, the caller by redeeming
--                                  it. The writes are exactly the ones above.

create table contact_invites (
  id uuid primary key default gen_random_uuid(),
  -- The inviter.
  user_id uuid not null references auth.users (id) on delete cascade,
  contact_id uuid not null references contacts (id) on delete cascade,
  token text not null check (token ~ '^[A-Za-z0-9_-]{24,64}$'),
  created_at timestamptz not null default now(),
  accepted_by uuid references auth.users (id) on delete set null,
  accepted_at timestamptz,
  revoked_at timestamptz
);

create unique index contact_invites_token_key on contact_invites (token);
-- At most one open invite per person.
create unique index contact_invites_one_open_key on contact_invites (contact_id) where accepted_at is null and revoked_at is null;

alter table contact_invites enable row level security;

create policy contact_invites_all_own on contact_invites
  for all using (user_id = current_app_user_id()) with check (user_id = current_app_user_id());

-- The Inbox tells the inviter "joined Frugal from your invite" instead of
-- "accepted your request".
alter table connection_requests add column via_invite boolean not null default false;

-- What the public invite page shows: who invited you, what they call you,
-- and (while the link is open) what makes your balance with them: the costs
-- they split with you and the reimbursements between you (kind), each with
-- date, description, category (name and icon), currency, total and your part.
-- Newest first, at most 100 (totalCount says how many there are in all).
-- Never accounts, notes, or anyone else on a cost.
-- status: open | used | revoked | expired; null when there is no such invite.
create or replace function contact_invite_preview(p_token text)
  returns jsonb
  language plpgsql stable security definer
  set search_path = public, pg_temp
  as $$
  declare
    inv contact_invites;
    inviter profiles;
    contact_name text;
    linked uuid;
    status text;
    items jsonb := '[]'::jsonb;
    total_count int := 0;
  begin
    select * into inv from contact_invites where token = p_token;
    if not found then
      return null;
    end if;
    select * into inviter from profiles where id = inv.user_id;
    select c.display_name, c.linked_user_id into contact_name, linked from contacts c where c.id = inv.contact_id;
    status := case
      when inv.revoked_at is not null then 'revoked'
      when inv.accepted_at is not null or linked is not null then 'used'
      when inv.created_at < now() - interval '30 days' then 'expired'
      else 'open'
    end;
    if status = 'open' then
      select coalesce(jsonb_agg(row_to_json(x) order by x.date desc, x.description), '[]'::jsonb) into items
      from (
        select t.date, coalesce(nullif(t.description, ''), 'Untitled') as description, t.currency_code as "currencyCode",
               abs(t.amount) as total, s.amount as "yourPart",
               c.name as "categoryName", c.icon as "categoryIcon", s.kind as kind
        from transaction_shares s
        join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
        left join categories c on c.id = t.category_id
        -- Splits (money out) and reimbursements either way: everything that makes the balance.
        where s.contact_id = inv.contact_id and s.user_id = inv.user_id and ((s.kind = 'split' and t.amount < 0) or s.kind = 'payment')
        order by t.date desc, t.description
        limit 100
      ) x;
      select count(*) into total_count from transaction_shares s
        join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
        where s.contact_id = inv.contact_id and s.user_id = inv.user_id and ((s.kind = 'split' and t.amount < 0) or s.kind = 'payment');
    end if;
    return jsonb_build_object(
      'status', status,
      'inviterName', coalesce(nullif(btrim(inviter.display_name), ''), inviter.username),
      'inviterUsername', inviter.username,
      'contactName', contact_name,
      'items', items,
      'totalCount', total_count
    );
  end;
  $$;

-- Redeems an invite as the caller: connects the caller and the inviter (see
-- the top of this file). Returns the caller's contact for the inviter.
-- Redeeming your own invite again is a no-op that returns the same contact.
-- Errors (P0001, message is the code): invite_not_found, invite_own,
-- invite_used, invite_expired, invite_already_connected.
create or replace function redeem_contact_invite(p_token text, p_display_name text)
  returns uuid
  language plpgsql security definer
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
    inv contact_invites;
    invited_link uuid;
    mine uuid;
    base text;
    candidate text;
    n int := 1;
    answered int;
  begin
    if me is null then
      raise exception 'no signed-in user' using errcode = '42501';
    end if;
    select * into inv from contact_invites where token = p_token for update;
    if not found or inv.revoked_at is not null then
      raise exception 'invite_not_found';
    end if;
    if inv.user_id = me then
      raise exception 'invite_own';
    end if;
    if inv.accepted_at is not null then
      if inv.accepted_by = me then
        select id into mine from contacts where user_id = me and linked_user_id = inv.user_id;
        if mine is not null then
          return mine;
        end if;
      end if;
      raise exception 'invite_used';
    end if;
    if inv.created_at < now() - interval '30 days' then
      raise exception 'invite_expired';
    end if;

    select linked_user_id into invited_link from contacts where id = inv.contact_id for update;
    if invited_link is not null and invited_link <> me then
      raise exception 'invite_used';
    end if;
    if exists (select 1 from contacts where user_id = inv.user_id and linked_user_id = me and id <> inv.contact_id) then
      raise exception 'invite_already_connected';
    end if;

    -- The inviter's side: the person they invited is now the caller.
    update contacts set linked_user_id = me where id = inv.contact_id;

    -- The caller's side: their person for the inviter (an existing one if
    -- they already link the inviter), named as asked or after the inviter.
    select id into mine from contacts where user_id = me and linked_user_id = inv.user_id;
    if mine is null then
      base := left(coalesce(
        nullif(btrim(p_display_name), ''),
        (select coalesce(nullif(btrim(p.display_name), ''), p.username) from profiles p where p.id = inv.user_id),
        'Frugal user'
      ), 76);
      candidate := base;
      while exists (select 1 from contacts where user_id = me and lower(display_name) = lower(candidate)) loop
        n := n + 1;
        candidate := base || ' ' || n;
      end loop;
      insert into contacts (user_id, display_name, linked_user_id) values (me, candidate, inv.user_id) returning id into mine;
    end if;

    update contact_invites set accepted_by = me, accepted_at = now() where id = inv.id;

    -- Requests between the two are settled: the inviter's waiting request is
    -- accepted (and becomes the Inbox notice); the caller's is moot.
    update connection_requests set status = 'accepted', responded_at = now(), via_invite = true
      where from_user_id = inv.user_id and to_user_id = me and status = 'pending';
    get diagnostics answered = row_count;
    update connection_requests set status = 'cancelled'
      where from_user_id = me and to_user_id = inv.user_id and status = 'pending';
    if answered = 0 then
      insert into connection_requests (from_user_id, to_user_id, status, responded_at, via_invite)
        values (inv.user_id, me, 'accepted', now(), true);
    end if;

    return mine;
  end;
  $$;

revoke all on function contact_invite_preview(text) from public, anon, authenticated;
revoke all on function redeem_contact_invite(text, text) from public, anon, authenticated;
grant execute on function contact_invite_preview(text) to app_service;
grant execute on function redeem_contact_invite(text, text) to app_service;
