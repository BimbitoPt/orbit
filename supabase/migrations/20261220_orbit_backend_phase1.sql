-- ORBIT backend phase 1 — accounts, cloud save, Watch Points design
-- Guilherme / BimbitoPt/orbit · 2026-12-20 · ORBIT 0.10.1
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run: tables/indexes use IF NOT EXISTS, policies are dropped and
-- recreated, functions use CREATE OR REPLACE.
--
-- SECURITY MODEL
-- * The anon key shipped in the app is PUBLIC by design. Row Level Security
--   (RLS) below is what protects data: a signed-in player can only read/write
--   their own profile + save, and can only READ their own Watch Points ledger.
-- * Watch Points are NEVER inserted by the client. Ledger rows are written by
--   security-definer RPCs (server-side, phase 2) or the service-role key
--   (server only, never in the app). This stops point farming by editing JS.
-- * Creators are public-readable (partner list); only service role writes them.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- helpers
create or replace function public.orbit_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------- profiles
create table if not exists public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  username    text not null unique
              check (char_length(username) between 3 and 24),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
comment on table public.profiles is 'ORBIT player profile, 1:1 with auth.users';

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch
  before update on public.profiles
  for each row execute function public.orbit_touch_updated_at();

-- ---------------------------------------------------------------- game saves
-- One cloud save per player. `save` is the exact client save object (S).
-- save_version lets future clients migrate old cloud saves safely.
create table if not exists public.game_saves (
  user_id      uuid primary key references auth.users (id) on delete cascade,
  save         jsonb not null default '{}'::jsonb,
  save_version int not null default 3,
  device_label text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
comment on table public.game_saves is 'ORBIT cloud save (client save object as jsonb)';

drop trigger if exists game_saves_touch on public.game_saves;
create trigger game_saves_touch
  before update on public.game_saves
  for each row execute function public.orbit_touch_updated_at();

-- ---------------------------------------------------------------- creators
-- Partnered streamers for the Watch tab. Designed now, populated in phase 2/3.
create table if not exists public.creators (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null,
  platform      text not null check (platform in ('twitch', 'kick', 'youtube', 'other')),
  channel_url   text not null,
  referral_code text not null unique,
  is_partner    boolean not null default false,
  is_active     boolean not null default true,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.creators is 'Partnered ORBIT creators (Watch tab + referral codes)';

drop trigger if exists creators_touch on public.creators;
create trigger creators_touch
  before update on public.creators
  for each row execute function public.orbit_touch_updated_at();

-- ---------------------------------------------------------------- referrals
-- One referral per player: which creator code they redeemed, and when.
create table if not exists public.referrals (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  creator_id  uuid not null references public.creators (id) on delete restrict,
  code        text not null,
  redeemed_at timestamptz not null default now()
);
comment on table public.referrals is 'Creator referral redeemed by a player (once per player)';

create index if not exists referrals_creator_idx on public.referrals (creator_id);

-- ---------------------------------------------------------------- watch points
-- Append-only ledger: balance = sum(delta). Earn rows are positive, redeem
-- rows negative. Clients can read their own rows, never write them.
create table if not exists public.watch_points_ledger (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  delta      int not null check (delta <> 0),
  reason     text not null check (reason in (
               'watch', 'referral_bonus', 'daily_quest',
               'redeem_chest', 'redeem_shards', 'redeem_stardust',
               'redeem_skin_voucher', 'admin_adjust')),
  creator_id uuid references public.creators (id) on delete set null,
  meta       jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
comment on table public.watch_points_ledger is 'Append-only Watch Points ledger; server/RPC writes only';

create index if not exists wp_ledger_user_time_idx
  on public.watch_points_ledger (user_id, created_at desc);

-- Balance view (security invoker: RLS on the ledger still applies).
create or replace view public.watch_points_balance
with (security_invoker = true) as
select user_id, coalesce(sum(delta), 0)::int as balance
from public.watch_points_ledger
group by user_id;

-- ---------------------------------------------------------------- RLS
alter table public.profiles            enable row level security;
alter table public.game_saves          enable row level security;
alter table public.creators            enable row level security;
alter table public.referrals           enable row level security;
alter table public.watch_points_ledger enable row level security;

-- profiles: owner only
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (auth.uid() = id);
drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (auth.uid() = id);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- game_saves: owner only (select/insert/update; no client delete)
drop policy if exists game_saves_select_own on public.game_saves;
create policy game_saves_select_own on public.game_saves
  for select using (auth.uid() = user_id);
drop policy if exists game_saves_insert_own on public.game_saves;
create policy game_saves_insert_own on public.game_saves
  for insert with check (auth.uid() = user_id);
drop policy if exists game_saves_update_own on public.game_saves;
create policy game_saves_update_own on public.game_saves
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- creators: public partner list, writes are service-role only (no policy = denied)
drop policy if exists creators_select_active on public.creators;
create policy creators_select_active on public.creators
  for select using (is_active = true);

-- referrals: player reads own; redemption goes through RPC (phase 2) so the
-- +30 WP bonus and the referral row land atomically. No client insert policy.
drop policy if exists referrals_select_own on public.referrals;
create policy referrals_select_own on public.referrals
  for select using (auth.uid() = user_id);

-- watch points: player reads own ledger; NO insert/update/delete policies.
-- Writes happen only via the security-definer RPCs below or service role.
drop policy if exists wp_ledger_select_own on public.watch_points_ledger;
create policy wp_ledger_select_own on public.watch_points_ledger
  for select using (auth.uid() = user_id);

-- ---------------------------------------------------------------- RPC stubs
-- Phase 2 implements real watch-session verification inside these functions.
-- They exist now so the schema + grants are settled and the client contract
-- is fixed. Until phase 2 they raise, so no points can be minted early.
create or replace function public.orbit_award_watch_points(
  p_minutes int,
  p_creator_id uuid default null
)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  -- TODO phase 2: verify watch session, enforce 1 WP/min + 120 WP/day cap,
  -- insert ledger row (reason='watch'), return new balance.
  raise exception 'watch points server award not live yet (phase 2)';
end;
$$;

create or replace function public.orbit_redeem_watch_points(
  p_reward text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  -- TODO phase 2: price lookup (chest 30 / shards 60 / stardust 20 /
  -- skin voucher 100), check balance, insert negative ledger row atomically.
  raise exception 'watch points server redeem not live yet (phase 2)';
end;
$$;

create or replace function public.orbit_redeem_referral_code(
  p_code text
)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  -- TODO phase 2: look up creator by upper(p_code), insert referrals row
  -- (PK blocks double-redeem), insert +30 WP ledger row, return balance.
  raise exception 'referral server redeem not live yet (phase 2)';
end;
$$;

revoke all on function public.orbit_award_watch_points(int, uuid) from public;
revoke all on function public.orbit_redeem_watch_points(text) from public;
revoke all on function public.orbit_redeem_referral_code(text) from public;
grant execute on function public.orbit_award_watch_points(int, uuid) to authenticated;
grant execute on function public.orbit_redeem_watch_points(text) to authenticated;
grant execute on function public.orbit_redeem_referral_code(text) to authenticated;
