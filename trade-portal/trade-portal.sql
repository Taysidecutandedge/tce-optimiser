-- Trade portal (Media Walls Scotland first). Trade users are NOT Supabase Auth users:
-- most TCE tables let any signed-in Supabase user read everything (pricing, customers, quotes),
-- so trade logins live in their own tables and only the tce-trade-portal edge function (service role) touches them.
-- RLS on with no policies = anon/authenticated keys can't read or write these tables at all.

create table if not exists public.tce_trade_accounts (
  id          uuid primary key default gen_random_uuid(),
  created_at  timestamptz not null default now(),
  company     text not null,              -- shows in the portal and on THEIR labels
  ref_prefix  text not null default 'TP', -- order refs: MWS-0001
  range_key   text not null default 'media-wall', -- which locked range the portal shows
  active      boolean not null default true,
  notes       text
);

create table if not exists public.tce_trade_users (
  id            uuid primary key default gen_random_uuid(),
  created_at    timestamptz not null default now(),
  account_id    uuid not null references public.tce_trade_accounts(id) on delete cascade,
  email         text not null unique check (email = lower(email)),
  name          text,
  pw_hash       text,                     -- bcrypt (pgcrypto crypt/gen_salt('bf'))
  setup_hash    text,                     -- sha256 of a one-time "set your password" link token
  setup_expires timestamptz,
  failed_count  int not null default 0,
  locked_until  timestamptz,
  last_login    timestamptz,
  active        boolean not null default true
);

create table if not exists public.tce_trade_sessions (
  token_hash  text primary key,           -- sha256 of the browser's token; the token itself is never stored
  user_id     uuid not null references public.tce_trade_users(id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

create table if not exists public.tce_trade_orders (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  ref         text unique,
  account_id  uuid not null references public.tce_trade_accounts(id),
  user_id     uuid references public.tce_trade_users(id),
  walls       jsonb not null,             -- what they picked per wall (lets them reorder, lets TCE rebuild)
  wall_count  int not null default 0,
  part_count  int not null default 0,
  notes       text,
  tce_job_id  bigint                       -- the Cloud Jobs row it created
);

alter table public.tce_trade_accounts enable row level security;
alter table public.tce_trade_users    enable row level security;
alter table public.tce_trade_sessions enable row level security;
alter table public.tce_trade_orders   enable row level security;
revoke all on public.tce_trade_accounts, public.tce_trade_users, public.tce_trade_sessions, public.tce_trade_orders from anon, authenticated;
revoke all on sequence public.tce_trade_orders_id_seq from anon, authenticated;

-- password helpers (bcrypt in the database), callable by the service role only
create or replace function public.tce_trade_check_pw(p_email text, p_pw text)
returns uuid language sql security definer set search_path = public, extensions as $$
  select id from public.tce_trade_users
   where email = lower(trim(p_email)) and active and pw_hash is not null
     and pw_hash = extensions.crypt(p_pw, pw_hash)
$$;
create or replace function public.tce_trade_set_pw(p_user uuid, p_pw text)
returns void language sql security definer set search_path = public, extensions as $$
  update public.tce_trade_users
     set pw_hash = extensions.crypt(p_pw, extensions.gen_salt('bf', 10)),
         setup_hash = null, setup_expires = null, failed_count = 0, locked_until = null
   where id = p_user
$$;
-- Rob/Claude run this to add a user or re-send a set-password link (also the password reset).
-- Returns the one-time token; the link is <portal page>#setup=<token>, valid 7 days.
create or replace function public.tce_trade_invite(p_company text, p_email text, p_name text default null, p_prefix text default 'TP')
returns text language plpgsql security definer set search_path = public, extensions as $$
declare a uuid; tok text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  select id into a from public.tce_trade_accounts where lower(company) = lower(trim(p_company)) limit 1;
  if a is null then
    insert into public.tce_trade_accounts(company, ref_prefix) values (trim(p_company), upper(p_prefix)) returning id into a;
  end if;
  insert into public.tce_trade_users(account_id, email, name, setup_hash, setup_expires)
  values (a, lower(trim(p_email)), p_name, encode(extensions.digest(tok, 'sha256'), 'hex'), now() + interval '7 days')
  on conflict (email) do update set setup_hash = excluded.setup_hash, setup_expires = excluded.setup_expires, active = true;
  return tok;
end $$;
revoke all on function public.tce_trade_check_pw(text, text), public.tce_trade_set_pw(uuid, text),
  public.tce_trade_invite(text, text, text, text) from public, anon, authenticated;
grant execute on function public.tce_trade_check_pw(text, text), public.tce_trade_set_pw(uuid, text),
  public.tce_trade_invite(text, text, text, text) to service_role;

-- 16 Dec 2026: the order being built is kept per account (draft), so it follows the user and TCE can load walls in.
alter table public.tce_trade_accounts add column if not exists draft jsonb, add column if not exists draft_at timestamptz;

-- 16 Dec 2026: activity log for TCE (sign-ins, draft edits with before/after, orders) and TCE logins that can see it.
alter table public.tce_trade_users add column if not exists is_admin boolean not null default false;
create table if not exists public.tce_trade_events (
  id bigserial primary key,
  account_id uuid references public.tce_trade_accounts(id) on delete cascade,
  user_id uuid references public.tce_trade_users(id) on delete set null,
  kind text not null, at timestamptz not null default now(), started_at timestamptz not null default now(),
  before jsonb, after jsonb, note text);
create index if not exists tce_trade_events_at on public.tce_trade_events(at desc);
alter table public.tce_trade_events enable row level security;
revoke all on public.tce_trade_events from anon, authenticated;
