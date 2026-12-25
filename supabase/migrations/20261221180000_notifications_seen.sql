-- The Inbox becomes Notifications: requests to answer, and updates (news,
-- nothing to do). Updates are "new" until the user opens Notifications; one
-- watermark per user records how far they've seen, for every kind of update.

-- ── Seen watermark ──────────────────────────────────────────────────────────

-- Existing users start "seen up to now", so past activity isn't news.
alter table profiles add column notifications_seen_at timestamptz not null default now();

comment on column profiles.notifications_seen_at is
  'Updates up to this time have been seen (the user opened Notifications).';

-- Answers to the user's requests are seen through the watermark now, not
-- dismissed one by one.
alter table connection_requests drop column sender_dismissed_at;

-- Same rules as before, minus dismissing.
create or replace function connection_requests_guard() returns trigger
  language plpgsql
  set search_path = public, pg_temp
  as $$
  declare
    me uuid := current_app_user_id();
  begin
    if new.id <> old.id or new.from_user_id <> old.from_user_id or new.to_user_id <> old.to_user_id or new.created_at <> old.created_at then
      raise exception 'connection request fields are fixed' using errcode = '42501';
    end if;
    if new.status is distinct from old.status then
      if old.status <> 'pending' then
        raise exception 'request already answered' using errcode = '42501';
      end if;
      if new.status in ('accepted', 'declined') and me is distinct from old.to_user_id then
        raise exception 'only the recipient can answer' using errcode = '42501';
      end if;
      if new.status = 'cancelled' and me is distinct from old.from_user_id then
        raise exception 'only the sender can cancel' using errcode = '42501';
      end if;
    end if;
    return new;
  end;
  $$;

-- ── Cross-user read: shares connected users made with the caller ───────────

-- What connected users recorded with the caller, newest first (at most
-- `max_rows`; only older than `before` when given, for "Show more"), for
-- Notifications: a split of money they paid out (it syncs:
-- the caller owes their part), or a payment of money they paid out to the
-- caller (they paid the caller back; payments don't sync, so the caller may
-- want to record it). Connected links only (each links the other). Only what
-- the notice shows: who, the share, and the transaction's description, date,
-- currency and total.
create or replace function linked_share_notices(max_rows integer, before timestamptz default null)
  returns table (
    share_id uuid,
    kind text,
    from_user_id uuid,
    my_contact_id uuid,
    amount numeric,
    currency_code text,
    description text,
    transaction_date date,
    transaction_amount numeric,
    created_at timestamptz
  )
  language sql stable security definer
  set search_path = public, pg_temp
  as $$
    select s.id, s.kind, theirs.user_id, mine.id, s.amount, t.currency_code, t.description, t.date, t.amount, s.created_at
    from contacts theirs
    join contacts mine on mine.user_id = current_app_user_id() and mine.linked_user_id = theirs.user_id
    join transaction_shares s on s.contact_id = theirs.id and s.user_id = theirs.user_id
    join transactions t on t.id = s.transaction_id and t.user_id = s.user_id
    where current_app_user_id() is not null
      and theirs.linked_user_id = current_app_user_id()
      and t.amount < 0
      and (before is null or s.created_at < before)
    order by s.created_at desc, s.id
    limit least(greatest(max_rows, 0), 500)
  $$;

revoke all on function linked_share_notices(integer, timestamptz) from public, anon, authenticated;
grant execute on function linked_share_notices(integer, timestamptz) to app_service;
