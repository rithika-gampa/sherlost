-- Campus Lost & Found — schema
-- Paste into Supabase → SQL Editor → Run. Safe to re-run (drops and recreates).

drop table if exists agent_events cascade;
drop table if exists notifications cascade;
drop table if exists claims cascade;
drop table if exists matches cascade;
drop table if exists items cascade;
drop table if exists profiles cascade;
drop table if exists space_members cascade;
drop table if exists spaces cascade;

create table profiles (
  id          text primary key,
  name        text not null,
  role        text not null check (role in ('student', 'admin')),
  department  text,
  created_at  timestamptz not null default now()
);

create table items (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('lost', 'found')),
  status           text not null default 'open'
                   check (status in ('open', 'matched', 'claimed', 'recovered', 'closed')),
  reporter_id      text references profiles(id),
  title            text not null,
  description      text,
  category         text not null,
  color            text,
  brand            text,
  material         text,
  public_features  jsonb not null default '[]',   -- safe to show anyone
  private_features jsonb not null default '[]',   -- hidden: used only for verification
  location         text not null,                 -- key from src/lib/campus.ts
  occurred_at      timestamptz not null,          -- when lost / when found
  custody          text,                          -- found items: where it is held now
  image_url        text,
  sensitive        boolean not null default false,
  missing_info     jsonb not null default '[]',
  created_at       timestamptz not null default now()
);

create table matches (
  id          uuid primary key default gen_random_uuid(),
  lost_id     uuid not null references items(id) on delete cascade,
  found_id    uuid not null references items(id) on delete cascade,
  score       numeric not null,
  breakdown   jsonb not null default '{}',
  state       text not null check (state in ('strong', 'possible', 'weak', 'rejected')),
  evidence    jsonb not null default '{}',        -- { supporting, conflicting, missing }
  status      text not null default 'pending'
              check (status in ('pending', 'verifying', 'approved', 'rejected', 'recovered')),
  created_at  timestamptz not null default now(),
  unique (lost_id, found_id)
);

create table claims (
  id                       uuid primary key default gen_random_uuid(),
  found_id                 uuid not null references items(id) on delete cascade,
  match_id                 uuid references matches(id) on delete set null,
  claimant_id              text not null references profiles(id),
  questions                jsonb not null default '[]',
  answers                  jsonb not null default '[]',
  evaluation               jsonb,
  status                   text not null default 'awaiting_answers'
                           check (status in ('awaiting_answers', 'review', 'escalated',
                                             'approved', 'rejected', 'recovered')),
  collection_instructions  text,
  handover                 jsonb,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create table notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     text not null references profiles(id) on delete cascade,
  title       text not null,
  body        text,
  link        text,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Every agent decision is logged here: powers the activity feed + audit trail.
create table agent_events (
  id          uuid primary key default gen_random_uuid(),
  agent       text not null check (agent in ('intake', 'matching', 'verification', 'system', 'admin')),
  item_id     uuid references items(id) on delete cascade,
  match_id    uuid references matches(id) on delete cascade,
  claim_id    uuid references claims(id) on delete cascade,
  message     text not null,
  data        jsonb,
  created_at  timestamptz not null default now()
);

create index on items (kind, status);
create index on matches (lost_id);
create index on matches (found_id);
create index on claims (found_id);
create index on notifications (user_id, read);
create index on agent_events (created_at desc);

-- Row Level Security: ON with no policies = the public anon key can read nothing.
-- All access goes through Next.js route handlers using the service-role key, which
-- strip private_features before anything reaches a non-admin browser.
alter table profiles      enable row level security;
alter table items         enable row level security;
alter table matches       enable row level security;
alter table claims        enable row level security;
alter table notifications enable row level security;
alter table agent_events  enable row level security;

-- Photo bucket (public read; uploads only via server).
insert into storage.buckets (id, name, public)
values ('item-photos', 'item-photos', true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Event spaces (same as supabase/migrations/001_spaces.sql)
-- ---------------------------------------------------------------------------
create table if not exists spaces (
  id          text primary key,                   -- slug, e.g. 'campus', 'hackfest-26'
  name        text not null,
  kind        text not null check (kind in ('campus', 'event')),
  parent_id   text references spaces(id) on delete cascade,
  venue       text,                               -- campus location key (src/lib/campus.ts)
  custody     text,                               -- where found items are held, e.g. the event help desk
  starts_at   timestamptz,
  ends_at     timestamptz,
  join_code   text unique,
  created_by  text references profiles(id),
  created_at  timestamptz not null default now()
);

create table if not exists space_members (
  space_id    text not null references spaces(id) on delete cascade,
  user_id     text not null references profiles(id) on delete cascade,
  role        text not null default 'member' check (role in ('member', 'organiser')),
  created_at  timestamptz not null default now(),
  primary key (space_id, user_id)
);

insert into spaces (id, name, kind) values ('campus', 'Campus', 'campus') on conflict (id) do nothing;

alter table items add column if not exists space_id text not null default 'campus' references spaces(id);
create index if not exists items_space_idx on items (space_id, kind, status);
create index if not exists space_members_user_idx on space_members (user_id);

alter table spaces        enable row level security;
alter table space_members enable row level security;
