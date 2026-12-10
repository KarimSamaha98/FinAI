-- Clean-up page: when the user says a duplicate set is "not duplicates", its
-- transactions are stamped so the set isn't offered again. A new identical
-- transaction (unstamped) brings the set back.
alter table transactions add column duplicate_reviewed_at timestamptz;
