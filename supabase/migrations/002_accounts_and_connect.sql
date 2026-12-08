-- Accounts (per-space attendees, global admins), device sign-in, peer-to-peer verification + chat.
-- Additive except for constraint swaps. Apply with:
--   npm run db:apply -- supabase/migrations/002_accounts_and_connect.sql

-- ---------------------------------------------------------------------------
-- Accounts
--   attendee: role 'student', space_id set, name unique within the space, password
--   admin:    role 'admin', space_id null, email unique, password
-- ---------------------------------------------------------------------------
alter table profiles add column if not exists space_id      text references spaces(id) on delete cascade;
alter table profiles add column if not exists email         text;
alter table profiles add column if not exists password_hash text;   -- scrypt, see src/lib/auth/password.ts
create unique index if not exists profiles_space_name_idx on profiles (space_id, lower(name)) where space_id is not null;
create unique index if not exists profiles_email_idx      on profiles (lower(email)) where email is not null;

-- A device is a random token in a long-lived httpOnly cookie (lf_device). We store only its hash.
-- One device can hold several accounts (one per space, plus an admin account).
create table if not exists device_sessions (
  token_hash    text not null,
  profile_id    text not null references profiles(id) on delete cascade,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  primary key (token_hash, profile_id)
);
alter table device_sessions enable row level security;

-- ---------------------------------------------------------------------------
-- Deleting a space removes its accounts, items and everything hanging off them.
-- ---------------------------------------------------------------------------
alter table items drop constraint if exists items_space_id_fkey;
alter table items add constraint items_space_id_fkey foreign key (space_id) references spaces(id) on delete cascade;
alter table items drop constraint if exists items_reporter_id_fkey;
alter table items add constraint items_reporter_id_fkey foreign key (reporter_id) references profiles(id) on delete set null;
alter table claims drop constraint if exists claims_claimant_id_fkey;
alter table claims add constraint claims_claimant_id_fkey foreign key (claimant_id) references profiles(id) on delete cascade;
alter table spaces drop constraint if exists spaces_created_by_fkey;
alter table spaces add constraint spaces_created_by_fkey foreign key (created_by) references profiles(id) on delete set null;

-- ---------------------------------------------------------------------------
-- Peer-to-peer claims: location question first, then hidden-detail questions,
-- then the finder decides, then both are connected in a chat.
-- ---------------------------------------------------------------------------
alter table claims add column if not exists location_answer jsonb;      -- { places: string[], unsure: boolean, last_seen_at?: string }
alter table claims add column if not exists location_ok     boolean;    -- null = not answered yet
alter table claims add column if not exists finder_decision text check (finder_decision in ('accepted', 'declined'));
alter table claims add column if not exists connected_at    timestamptz;
alter table claims add column if not exists returned_at     timestamptz;

alter table claims drop constraint if exists claims_status_check;
alter table claims add constraint claims_status_check check (status in (
  'awaiting_location',   -- step 1: where did you lose it?
  'awaiting_answers',    -- step 2: hidden-detail questions
  'finder_review',       -- step 3: finder sees the answers and accepts / declines
  'connected',           -- step 4: both agreed, chat open
  'returned',            -- step 5: handed over
  'rejected',            -- failed verification or finder declined
  -- legacy (admin-approval flow), kept so old rows stay valid
  'review', 'escalated', 'approved', 'recovered'
));
alter table claims alter column status set default 'awaiting_location';

create table if not exists messages (
  id          uuid primary key default gen_random_uuid(),
  claim_id    uuid not null references claims(id) on delete cascade,
  sender_id   text not null references profiles(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 1000),
  created_at  timestamptz not null default now()
);
create index if not exists messages_claim_idx on messages (claim_id, created_at);
alter table messages enable row level security;

create index if not exists profiles_space_idx on profiles (space_id);
create index if not exists items_reporter_idx on items (reporter_id);
create index if not exists claims_claimant_idx on claims (claimant_id);
