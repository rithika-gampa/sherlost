-- Event spaces + QR join. Additive: keeps all existing data.
-- Apply with:  npm run db:apply -- supabase/migrations/001_spaces.sql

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
