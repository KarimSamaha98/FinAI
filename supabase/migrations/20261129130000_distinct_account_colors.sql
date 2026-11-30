-- Distinct account colours. Accounts are now marked by a solid square in
-- their colour (on tiles, pickers and every transaction row), so the default
-- palette moves from muted bank-card finishes, three of them greys that
-- couldn't be told apart, to eight clearly different hues (see
-- CARD_COLOR_PALETTE in shared-types). Accounts on an old default move to the
-- nearest new hue; custom colours people picked themselves are left alone.

alter table accounts alter column card_color set default '#2563eb';

update accounts
set card_color = case card_color
  when '#1e3a5f' then '#2563eb' -- navy      → blue
  when '#1f4d3a' then '#15803d' -- forest    → green
  when '#48484a' then '#7c3aed' -- graphite  → violet
  when '#7a5c3a' then '#a16207' -- bronze    → amber
  when '#2f4858' then '#0f766e' -- slate     → teal
  when '#6e7781' then '#db2777' -- platinum  → pink
  when '#6b1d2a' then '#dc2626' -- maroon    → red
  when '#1c1c1e' then '#475569' -- black     → slate
end
where card_color in ('#1e3a5f', '#1f4d3a', '#48484a', '#7a5c3a', '#2f4858', '#6e7781', '#6b1d2a', '#1c1c1e');
