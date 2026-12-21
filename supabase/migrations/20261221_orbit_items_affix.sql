-- SUPERSEDED — DO NOT PASTE. Paste supabase/migrations/20261221_orbit_reset_epoch.sql instead (ONE file, includes this). Kept as history.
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
