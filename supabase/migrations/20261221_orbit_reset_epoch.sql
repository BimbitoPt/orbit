-- ORBIT 0.20.0 — ONE PASTE: item affixes + RESET ALL PROGRESS (epoch) +
-- Beatriz TEST PARTNER Watch server ledger
-- Guilherme / BimbitoPt/orbit · 2026-12-21
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this WHOLE file -> Run.
-- This is the ONLY migration to paste now. Safe to re-run (idempotent design:
-- IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT throughout). Requires
-- phase 1 (20261220_orbit_backend_phase1.sql) + items phase 2
-- (20261220_orbit_items_phase2.sql), both already live.
-- SUPERSEDES (do NOT paste separately):
--   20261220_orbit_equip_hero_level.sql
--   20261221_orbit_equip_class_hero_level.sql
--   20261221_orbit_items_affix.sql  (included verbatim as Part A below)
--
-- PART A: item affixes + class/hero-level equip gate (verbatim 0.16.0 file).
-- PART B: orbit_reset_progress RPC — server side of the one-time 0.20.0
--   progress reset (epoch 1). Until pasted, the client still resets locally,
--   overwrites the cloud save with the fresh save, and keeps server
--   items/Watch sync gated with a paste reminder.
-- PART C: Watch server ledger + Beatriz test partner seed (kick.com/beatriz,
--   code BEATRIZ, partner_kind='test', is_partner=false — NO deal, NOT paid).
--   Heartbeat/claim/redeem/referral RPCs enforce rate/cap/idempotency
--   server-side; viewing itself is NOT verified, by design and by honesty.

-- ============================================================================
-- PART A — item affixes + class/hero-level equip (verbatim)
-- ============================================================================

-- ORBIT 0.16.0 — item instances: affixes + class/hero-level equip gate (ONE paste, fully current)
-- Guilherme / BimbitoPt/orbit · 2026-12-21
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run. Requires phase 1 + items phase 2.
-- SUPERSEDES 20261220_orbit_equip_hero_level.sql AND
-- 20261221_orbit_equip_class_hero_level.sql (do NOT paste those separately —
-- this file includes hero-level + class checks, plus the 0.16 affix columns).
--
-- WHAT:
-- * item_catalog.hero_class (weapons/armor class-locked, rings/amulets universal),
--   including ranger_hood + priest_headdress (missed by the previous file) and
--   the Nebula Set fix (earring replaces quiver so the 3-piece is wearable).
-- * player_items gains per-instance columns: rarity, affixes (jsonb array of
--   {key,tier}, max 2), temper_charges, locked, client_uid (local instance id).
-- * orbit_grant_item accepts optional affix payload; old 2-arg calls still work
--   via defaults. orbit_equip_item validates slot + power + class + hero level.
-- Until pasted, the client enforces everything locally and loot stays
-- local-safe; only DB sync of affixes/equips is skipped or rejected.

-- ---------------------------------------------------------------- catalog class
alter table public.item_catalog add column if not exists hero_class text
  check (hero_class is null or hero_class in
    ('void_knight','solar_priest','nebula_ranger','star_sorcerer','comet_hunter','eclipse_slayer'));

insert into public.item_catalog (id,name,slot,rarity,power,stats,level_req,icon_key,set_name,hero_class) values
  ('comet_crossbow','Comet Crossbow','weapon','Epic',32,'{"atk": 32, "def": 0, "hp": 0, "crit": 5, "spd": 1}'::jsonb,4,'assets/items/comet_crossbow.png','Comet Set','comet_hunter'),
  ('eclipse_blade','Eclipse Blade','weapon','Epic',40,'{"atk": 40, "def": 0, "hp": 0, "crit": 6, "spd": 0}'::jsonb,5,'assets/items/eclipse_blade.png',null,'eclipse_slayer'),
  ('shadow_mantle','Shadow Mantle','armor','Epic',34,'{"atk": 4, "def": 16, "hp": 220, "crit": 3, "spd": 0}'::jsonb,4,'assets/items/shadow_mantle.png',null,'eclipse_slayer'),
  ('starweave_robe','Starweave Robe','armor','Epic',30,'{"atk": 8, "def": 13, "hp": 200, "crit": 2, "spd": 0}'::jsonb,4,'assets/items/starweave_robe.png',null,'star_sorcerer')
on conflict (id) do update set
  name=excluded.name, slot=excluded.slot, rarity=excluded.rarity,
  power=excluded.power, stats=excluded.stats, level_req=excluded.level_req,
  icon_key=excluded.icon_key, set_name=excluded.set_name, hero_class=excluded.hero_class;

update public.item_catalog set hero_class = case id
  when 'void_sword' then 'void_knight'
  when 'orbit_shield' then 'void_knight'
  when 'knight_helmet' then 'void_knight'
  when 'sun_staff' then 'solar_priest'
  when 'solar_robe' then 'solar_priest'
  when 'priest_headdress' then 'solar_priest'
  when 'nebula_bow' then 'nebula_ranger'
  when 'comet_bow' then 'nebula_ranger'
  when 'starfall_bow' then 'nebula_ranger'
  when 'quiver' then 'nebula_ranger'
  when 'nebula_cloak' then 'nebula_ranger'
  when 'ranger_hood' then 'nebula_ranger'
  when 'galaxy_orb' then 'star_sorcerer'
  when 'entropy_cloak' then 'star_sorcerer'
  when 'starweave_robe' then 'star_sorcerer'
  when 'comet_crossbow' then 'comet_hunter'
  when 'boots' then 'comet_hunter'
  when 'gloves' then 'comet_hunter'
  when 'leather_armor' then 'comet_hunter'
  when 'eclipse_blade' then 'eclipse_slayer'
  when 'shadow_mantle' then 'eclipse_slayer'
  else null end;

-- Nebula Set 3-piece was unwearable (bow + quiver share the weapon slot):
-- earring joins the set, quiver leaves it. Matches client 0.16.0.
update public.item_catalog set set_name = case id
  when 'earring' then 'Nebula Set'
  when 'quiver' then null
  else set_name end
where id in ('earring','quiver');

-- ---------------------------------------------------------------- instance columns
alter table public.player_items add column if not exists rarity text
  check (rarity is null or rarity in ('Common','Uncommon','Rare','Epic','Legendary'));
alter table public.player_items add column if not exists affixes jsonb not null default '[]'::jsonb;
alter table public.player_items add column if not exists temper_charges int not null default 2
  check (temper_charges >= 0 and temper_charges <= 3);
alter table public.player_items add column if not exists locked boolean not null default false;
alter table public.player_items add column if not exists client_uid text;

-- client drop sources grew in 0.14-0.16 (kill/elite/boss/forge); widen the check
alter table public.player_items drop constraint if exists player_items_source_check;
alter table public.player_items add constraint player_items_source_check
  check (source in ('chest','sync','grant','cube','watch','kill','elite','boss','forge','drop'));

create unique index if not exists player_items_user_client_uid
  on public.player_items (user_id, client_uid) where client_uid is not null;

-- ---------------------------------------------------------------- grant (affix-aware)
drop function if exists public.orbit_grant_item(text, text);
create or replace function public.orbit_grant_item(
  p_item_id text,
  p_source text default 'chest',
  p_rarity text default null,
  p_affixes jsonb default '[]'::jsonb,
  p_temper int default 2,
  p_client_uid text default null)
returns public.player_items
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.player_items;
  v_cat public.item_catalog;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into v_cat from public.item_catalog where id = p_item_id;
  if not found then raise exception 'unknown item %', p_item_id; end if;
  if p_rarity is not null and p_rarity not in ('Common','Uncommon','Rare','Epic','Legendary') then
    raise exception 'bad rarity %', p_rarity;
  end if;
  if jsonb_typeof(coalesce(p_affixes,'[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p_affixes,'[]'::jsonb)) > 2 then
    raise exception 'affixes must be an array of at most 2 {key,tier}';
  end if;
  if p_client_uid is not null then
    select * into v_row from public.player_items
     where user_id = auth.uid() and client_uid = p_client_uid;
    if found then return v_row; end if;  -- idempotent re-grant of same instance
  end if;
  insert into public.player_items
    (user_id, item_id, source, rarity, affixes, temper_charges, client_uid)
  values
    (auth.uid(), p_item_id, case when coalesce(p_source,'chest') in ('chest','sync','grant','cube','watch','kill','elite','boss','forge','drop')
          then coalesce(p_source,'chest') else 'grant' end,
     coalesce(p_rarity, v_cat.rarity), coalesce(p_affixes,'[]'::jsonb),
     least(3, greatest(0, coalesce(p_temper,2))), p_client_uid)
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.orbit_grant_item(text,text,text,jsonb,int,text) from public, anon;
grant execute on function public.orbit_grant_item(text,text,text,jsonb,int,text) to authenticated;

-- ---------------------------------------------------------------- equip (slot+class+hero level)
create or replace function public.orbit_equip_item(p_player_item_id uuid, p_hero text, p_slot text)
returns public.player_items
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.player_items;
  v_cat public.item_catalog;
  v_hero_idx text;
  v_level int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into v_row from public.player_items
   where id = p_player_item_id and user_id = auth.uid();
  if not found then raise exception 'item not owned'; end if;
  select * into v_cat from public.item_catalog where id = v_row.item_id;
  if v_cat.slot <> p_slot then
    raise exception '% is a % item, cannot go in % slot', v_cat.name, v_cat.slot, p_slot;
  end if;
  if v_cat.power <= 0 then raise exception '% cannot be equipped', v_cat.name; end if;
  if v_cat.hero_class is not null and v_cat.hero_class <> p_hero then
    raise exception '% is % gear — % cannot equip it', v_cat.name, v_cat.hero_class, p_hero;
  end if;
  v_hero_idx := case p_hero
    when 'void_knight' then '0'
    when 'solar_priest' then '1'
    when 'nebula_ranger' then '2'
    when 'star_sorcerer' then '3'
    when 'comet_hunter' then '4'
    when 'eclipse_slayer' then '5'
    else null end;
  if v_hero_idx is null then raise exception 'unknown hero %', p_hero; end if;
  select coalesce((save->'heroLv'->>v_hero_idx)::int, 1) into v_level
    from public.game_saves where user_id = auth.uid();
  if coalesce(v_level, 1) < v_cat.level_req then
    raise exception '% requires hero Lv % (% is Lv %)', v_cat.name, v_cat.level_req, p_hero, coalesce(v_level,1);
  end if;
  update public.player_items
     set equipped_hero = null, equipped_slot = null
   where user_id = auth.uid() and equipped_hero = p_hero and equipped_slot = p_slot
     and id <> p_player_item_id;
  update public.player_items
     set equipped_hero = p_hero, equipped_slot = p_slot
   where id = p_player_item_id
   returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.orbit_equip_item(uuid,text,text) from public, anon;
grant execute on function public.orbit_equip_item(uuid,text,text) to authenticated;

-- ============================================================================
-- PART B — 0.20.0 RESET ALL PROGRESS (save epoch)
-- orbit_reset_progress: one RPC that makes the server match a fresh epoch-1
-- save: deletes the player's server items, zeroes the Watch ledger with an
-- admin_adjust row (append-only, auditable), deletes their referral (so the
-- BEATRIZ test code is redeemable fresh), and upserts the fresh cloud save
-- at save_version 4. Idempotent: if the cloud save is already at >= p_epoch
-- and p_force is false it changes NOTHING and returns already_reset=true,
-- so a second device that already reset + progressed is never overwritten.
-- p_force=true is the explicit override (manual RESET / save import).
-- Every statement is scoped to auth.uid(); security definer + revoked from
-- public/anon, granted to authenticated only.
-- ============================================================================

-- Heartbeat sessions live here because the reset RPC clears them too.
-- RLS on, NO policies: clients can never read/write it directly; only the
-- security-definer RPCs below touch it.
create table if not exists public.watch_heartbeats (
  user_id            uuid primary key references auth.users (id) on delete cascade,
  creator_id         uuid references public.creators (id) on delete set null,
  session_started_at timestamptz not null default now(),
  last_heartbeat_at  timestamptz not null default now(),
  last_award_at      timestamptz,
  updated_at         timestamptz not null default now()
);
comment on table public.watch_heartbeats is 'Watch heartbeat sessions; RPC-only, no client policies';
alter table public.watch_heartbeats enable row level security;

create or replace function public.orbit_reset_progress(
  p_epoch int,
  p_save jsonb,
  p_force boolean default false)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_cloud_epoch int;
  v_deleted_items int := 0;
  v_watch_balance int := 0;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_epoch is null or p_epoch < 1 then
    raise exception 'bad epoch %', p_epoch;
  end if;
  if p_save is null or jsonb_typeof(p_save) <> 'object'
     or jsonb_typeof(p_save -> 'coins') <> 'number' then
    raise exception 'p_save must be a save object with numeric coins';
  end if;
  if coalesce((p_save ->> 'epoch')::int, 0) <> p_epoch then
    raise exception 'save epoch % does not match p_epoch %',
      coalesce((p_save ->> 'epoch')::int, 0), p_epoch;
  end if;
  perform pg_advisory_xact_lock(hashtext('orbit_reset:' || v_uid::text));

  select coalesce((save ->> 'epoch')::int, 0) into v_cloud_epoch
    from public.game_saves where user_id = v_uid;
  if v_cloud_epoch is not null and v_cloud_epoch >= p_epoch
     and not coalesce(p_force, false) then
    return jsonb_build_object('already_reset', true, 'epoch', v_cloud_epoch);
  end if;

  delete from public.player_items where user_id = v_uid;
  get diagnostics v_deleted_items = row_count;

  select coalesce(sum(delta), 0)::int into v_watch_balance
    from public.watch_points_ledger where user_id = v_uid;
  if v_watch_balance <> 0 then
    insert into public.watch_points_ledger (user_id, delta, reason, meta)
    values (v_uid, -v_watch_balance, 'admin_adjust',
            jsonb_build_object('reset_epoch', p_epoch, 'source', 'orbit_reset_progress'));
  end if;

  delete from public.referrals where user_id = v_uid;
  delete from public.watch_heartbeats where user_id = v_uid;

  insert into public.game_saves (user_id, save, save_version)
  values (v_uid, p_save, 4)
  on conflict (user_id) do update
    set save = excluded.save, save_version = 4;

  return jsonb_build_object(
    'already_reset', false,
    'epoch', p_epoch,
    'deleted_items', v_deleted_items,
    'watch_zeroed', v_watch_balance);
end;
$$;

revoke all on function public.orbit_reset_progress(int, jsonb, boolean) from public, anon;
grant execute on function public.orbit_reset_progress(int, jsonb, boolean) to authenticated;

-- ============================================================================
-- PART C — Watch server ledger + Beatriz TEST PARTNER
-- Honest model: this does NOT verify viewing. It only enforces, server-side,
-- that points mint at <= 1 WP per 55s of heartbeat session, cap 120 WP per
-- Europe/Lisbon day, redeem prices, one referral bonus per account, and
-- idempotent redeems. Beatriz has NO deal and is NOT paid: partner_kind
-- 'test', is_partner=false. Local (guest) WP is never migrated server-side.
-- ============================================================================

alter table public.creators add column if not exists partner_kind text
  check (partner_kind is null or partner_kind in ('partner', 'test'));
update public.creators
   set partner_kind = case when is_partner then 'partner' else 'test' end
 where partner_kind is null;

insert into public.creators
  (display_name, platform, channel_url, referral_code, is_partner, is_active, partner_kind)
values
  ('Beatriz', 'kick', 'https://kick.com/beatriz', 'BEATRIZ', false, true, 'test')
on conflict (referral_code) do update set
  display_name = excluded.display_name,
  platform = excluded.platform,
  channel_url = excluded.channel_url,
  is_partner = false,
  is_active = true,
  partner_kind = 'test';

-- Idempotent redeems: one ledger row per (user, idempotency_key), ever.
create unique index if not exists wp_ledger_idempotency_idx
  on public.watch_points_ledger (user_id, (meta ->> 'idempotency_key'))
  where meta ? 'idempotency_key';

-- Phase-1 stubs returned int and raised; replace with real jsonb RPCs.
drop function if exists public.orbit_award_watch_points(int, uuid);
drop function if exists public.orbit_redeem_watch_points(text);
drop function if exists public.orbit_redeem_referral_code(text);

-- p_minutes: 0 = heartbeat start/refresh, 1 = claim one minute.
create or replace function public.orbit_award_watch_points(
  p_minutes int,
  p_creator_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_creator public.creators;
  v_hb public.watch_heartbeats;
  v_now timestamptz := now();
  v_today int;
  v_awarded int := 0;
  v_note text := 'ok';
  v_balance int; v_earned int; v_redeemed int;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_minutes is null or p_minutes not in (0, 1) then
    raise exception 'p_minutes must be 0 (heartbeat) or 1 (claim)';
  end if;
  select * into v_creator from public.creators
   where id = p_creator_id and is_active = true
     and (is_partner = true or partner_kind = 'test');
  if not found then raise exception 'unknown or inactive creator'; end if;
  perform pg_advisory_xact_lock(hashtext('orbit_watch:' || v_uid::text));

  select * into v_hb from public.watch_heartbeats where user_id = v_uid;
  if not found
     or v_hb.creator_id is distinct from p_creator_id
     or v_hb.last_heartbeat_at < v_now - interval '180 seconds' then
    -- new session: first sight, creator switch, or >180s gap
    insert into public.watch_heartbeats
      (user_id, creator_id, session_started_at, last_heartbeat_at, last_award_at, updated_at)
    values (v_uid, p_creator_id, v_now, v_now, null, v_now)
    on conflict (user_id) do update set
      creator_id = excluded.creator_id,
      session_started_at = excluded.session_started_at,
      last_heartbeat_at = excluded.last_heartbeat_at,
      last_award_at = null,
      updated_at = excluded.updated_at;
    v_note := 'session_started';
    select * into v_hb from public.watch_heartbeats where user_id = v_uid;
  else
    update public.watch_heartbeats
       set last_heartbeat_at = v_now, updated_at = v_now
     where user_id = v_uid;
  end if;

  if p_minutes = 1 then
    select coalesce(sum(delta), 0)::int into v_today
      from public.watch_points_ledger
     where user_id = v_uid and reason = 'watch'
       and (created_at at time zone 'Europe/Lisbon')::date
         = (v_now at time zone 'Europe/Lisbon')::date;
    if v_today >= 120 then
      v_note := 'daily_cap';
    elsif v_hb.last_award_at is not null
          and v_hb.last_award_at > v_now - interval '55 seconds' then
      v_note := 'too_soon';
    elsif v_hb.last_award_at is null
          and v_hb.session_started_at > v_now - interval '55 seconds' then
      v_note := 'too_soon';
    else
      insert into public.watch_points_ledger (user_id, delta, reason, creator_id, meta)
      values (v_uid, 1, 'watch', p_creator_id,
              jsonb_build_object('source', 'heartbeat_claim'));
      update public.watch_heartbeats
         set last_award_at = v_now, last_heartbeat_at = v_now, updated_at = v_now
       where user_id = v_uid;
      v_awarded := 1;
    end if;
  end if;

  select coalesce(sum(delta), 0)::int,
         coalesce(sum(delta) filter (where delta > 0 and reason in ('watch', 'referral_bonus')), 0)::int,
         coalesce(-sum(delta) filter (where reason like 'redeem%'), 0)::int
    into v_balance, v_earned, v_redeemed
    from public.watch_points_ledger where user_id = v_uid;
  select coalesce(sum(delta), 0)::int into v_today
    from public.watch_points_ledger
   where user_id = v_uid and reason = 'watch'
     and (created_at at time zone 'Europe/Lisbon')::date
       = (v_now at time zone 'Europe/Lisbon')::date;

  return jsonb_build_object(
    'balance', v_balance, 'today', v_today, 'cap', 120,
    'earned_total', v_earned, 'redeemed_total', v_redeemed,
    'awarded', v_awarded, 'note', v_note,
    'day', to_char(v_now at time zone 'Europe/Lisbon', 'YYYY-MM-DD'));
end;
$$;

create or replace function public.orbit_redeem_watch_points(
  p_reward text,
  p_idempotency_key text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_price int; v_reason text;
  v_balance int; v_today int; v_earned int; v_redeemed int;
  v_duplicate boolean := false;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  v_price := case p_reward
    when 'chest' then 30 when 'shards' then 60
    when 'dust' then 20 when 'skin' then 100 else null end;
  v_reason := case p_reward
    when 'chest' then 'redeem_chest' when 'shards' then 'redeem_shards'
    when 'dust' then 'redeem_stardust' when 'skin' then 'redeem_skin_voucher'
    else null end;
  if v_price is null then raise exception 'unknown reward %', p_reward; end if;
  if p_idempotency_key is null
     or char_length(p_idempotency_key) < 8
     or char_length(p_idempotency_key) > 128 then
    raise exception 'bad idempotency key';
  end if;
  perform pg_advisory_xact_lock(hashtext('orbit_watch:' || v_uid::text));

  if exists (select 1 from public.watch_points_ledger
              where user_id = v_uid
                and meta ->> 'idempotency_key' = p_idempotency_key) then
    v_duplicate := true;  -- already debited once; grant-side reconciles
  else
    select coalesce(sum(delta), 0)::int into v_balance
      from public.watch_points_ledger where user_id = v_uid;
    if v_balance < v_price then
      raise exception 'insufficient watch points: have %, need %', v_balance, v_price;
    end if;
    insert into public.watch_points_ledger (user_id, delta, reason, meta)
    values (v_uid, -v_price, v_reason,
            jsonb_build_object('idempotency_key', p_idempotency_key, 'reward', p_reward));
  end if;

  select coalesce(sum(delta), 0)::int,
         coalesce(sum(delta) filter (where delta > 0 and reason in ('watch', 'referral_bonus')), 0)::int,
         coalesce(-sum(delta) filter (where reason like 'redeem%'), 0)::int
    into v_balance, v_earned, v_redeemed
    from public.watch_points_ledger where user_id = v_uid;
  select coalesce(sum(delta), 0)::int into v_today
    from public.watch_points_ledger
   where user_id = v_uid and reason = 'watch'
     and (created_at at time zone 'Europe/Lisbon')::date
       = (now() at time zone 'Europe/Lisbon')::date;

  return jsonb_build_object(
    'balance', v_balance, 'today', v_today, 'cap', 120,
    'earned_total', v_earned, 'redeemed_total', v_redeemed,
    'duplicate', v_duplicate, 'reward', p_reward, 'price', v_price,
    'day', to_char(now() at time zone 'Europe/Lisbon', 'YYYY-MM-DD'));
end;
$$;

create or replace function public.orbit_redeem_referral_code(p_code text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_creator public.creators;
  v_balance int; v_today int; v_earned int; v_redeemed int;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  perform pg_advisory_xact_lock(hashtext('orbit_watch:' || v_uid::text));
  select * into v_creator from public.creators
   where referral_code = upper(trim(coalesce(p_code, '')))
     and is_active = true
     and (is_partner = true or partner_kind = 'test');
  if not found then raise exception 'unknown code'; end if;
  if exists (select 1 from public.referrals where user_id = v_uid) then
    raise exception 'already redeemed a creator code on this account';
  end if;
  insert into public.referrals (user_id, creator_id, code)
  values (v_uid, v_creator.id, v_creator.referral_code);
  insert into public.watch_points_ledger (user_id, delta, reason, creator_id, meta)
  values (v_uid, 30, 'referral_bonus', v_creator.id,
          jsonb_build_object('code', v_creator.referral_code,
                             'partner_kind', v_creator.partner_kind));

  select coalesce(sum(delta), 0)::int,
         coalesce(sum(delta) filter (where delta > 0 and reason in ('watch', 'referral_bonus')), 0)::int,
         coalesce(-sum(delta) filter (where reason like 'redeem%'), 0)::int
    into v_balance, v_earned, v_redeemed
    from public.watch_points_ledger where user_id = v_uid;
  select coalesce(sum(delta), 0)::int into v_today
    from public.watch_points_ledger
   where user_id = v_uid and reason = 'watch'
     and (created_at at time zone 'Europe/Lisbon')::date
       = (now() at time zone 'Europe/Lisbon')::date;

  return jsonb_build_object(
    'balance', v_balance, 'today', v_today, 'cap', 120,
    'earned_total', v_earned, 'redeemed_total', v_redeemed,
    'code', v_creator.referral_code,
    'day', to_char(now() at time zone 'Europe/Lisbon', 'YYYY-MM-DD'));
end;
$$;

revoke all on function public.orbit_award_watch_points(int, uuid) from public, anon;
revoke all on function public.orbit_redeem_watch_points(text, text) from public, anon;
revoke all on function public.orbit_redeem_referral_code(text) from public, anon;
grant execute on function public.orbit_award_watch_points(int, uuid) to authenticated;
grant execute on function public.orbit_redeem_watch_points(text, text) to authenticated;
grant execute on function public.orbit_redeem_referral_code(text) to authenticated;
