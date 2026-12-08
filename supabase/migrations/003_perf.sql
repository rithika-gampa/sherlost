-- Indexes for the hot read paths, plus the foreign keys that deletes cascade through
-- (deleting a space cascades to its accounts, items, matches, claims, events and messages;
-- without an index on each FK column Postgres scans the whole child table per deleted row).
-- Additive and idempotent. Apply after 002:
--   npm run db:apply -- supabase/migrations/003_perf.sql
-- At hackathon data sizes the planner may still prefer seq scans; these matter once tables grow
-- and for cascading deletes. They do not change any result.

-- items --------------------------------------------------------------------------------------
-- Matching candidates: kind + status within a set of spaces. (items_space_idx from 001 already
-- covers (space_id, kind, status).) Newest-first lists per space and per reporter:
create index if not exists items_space_created_idx    on items (space_id, created_at desc);
create index if not exists items_reporter_created_idx on items (reporter_id, created_at desc);

-- notifications --------------------------------------------------------------------------------
-- Header bell: where user_id = ? order by created_at desc limit 12.
create index if not exists notifications_user_created_idx on notifications (user_id, created_at desc);
-- Unread badge: where user_id = ? and not read.
create index if not exists notifications_user_unread_idx  on notifications (user_id) where not read;

-- matches --------------------------------------------------------------------------------------
-- Owner's list: where lost_id = ? and state in ('strong','possible') and status <> 'rejected'.
-- The unique (lost_id, found_id) index covers lookups by lost_id alone; these add state filtering
-- and cover found_id-side lookups.
create index if not exists matches_lost_state_idx  on matches (lost_id, state, status);
create index if not exists matches_found_state_idx on matches (found_id, state, status);

-- claims ---------------------------------------------------------------------------------------
create index if not exists claims_found_status_idx      on claims (found_id, status);
create index if not exists claims_claimant_created_idx  on claims (claimant_id, created_at desc);
create index if not exists claims_match_idx             on claims (match_id);

-- agent_events ---------------------------------------------------------------------------------
-- Activity per item / claim / match (eventsFor, the "Checking for matches…" poll), and FK cascades.
create index if not exists agent_events_item_created_idx  on agent_events (item_id, created_at);
create index if not exists agent_events_claim_created_idx on agent_events (claim_id, created_at);
create index if not exists agent_events_match_idx         on agent_events (match_id);

-- spaces / members -----------------------------------------------------------------------------
create index if not exists spaces_created_by_idx on spaces (created_by);
create index if not exists spaces_parent_idx     on spaces (parent_id);

-- Tables and columns added by 002 (skipped if 002 has not been applied yet) --------------------
do $$
begin
  if exists (select 1 from information_schema.columns where table_name = 'profiles' and column_name = 'space_id') then
    -- Members per space (admin dashboard counts) and sign-in by name within a space.
    execute 'create index if not exists profiles_space_idx on profiles (space_id)';
  end if;
  if to_regclass('public.device_sessions') is not null then
    -- Lookups by token hash use the primary key (token_hash, profile_id); this one serves
    -- "sessions of this account" and the cascade when an account is deleted.
    execute 'create index if not exists device_sessions_profile_idx on device_sessions (profile_id)';
  end if;
  if to_regclass('public.messages') is not null then
    execute 'create index if not exists messages_sender_idx on messages (sender_id)';
  end if;
end $$;

-- Refresh planner statistics so the new indexes are considered right away.
analyze items;
analyze notifications;
analyze matches;
analyze claims;
analyze agent_events;
analyze spaces;
analyze profiles;
