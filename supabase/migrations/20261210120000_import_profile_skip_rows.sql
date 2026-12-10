-- Some bank exports open with lines before the transactions (account
-- details, a title, a statement period). skip_rows is how many lines to
-- ignore before the column-name row (has_header) or the first transaction.
-- Blank lines aren't counted: files are read with empty lines dropped.
alter table import_profiles add column skip_rows integer not null default 0 check (skip_rows >= 0);
