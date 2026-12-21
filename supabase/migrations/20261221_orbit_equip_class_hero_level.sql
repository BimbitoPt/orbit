-- SUPERSEDED — DO NOT PASTE. Paste supabase/migrations/20261221_orbit_reset_epoch.sql instead (ONE file, includes this). Kept as history.
-- ORBIT 0.14.0 — class-specific gear + hero-level equip gate (ONE paste, fully current)
-- Guilherme / BimbitoPt/orbit · 2026-12-21
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run. Requires phase 1 + items phase 2.
-- Supersedes 20261220_orbit_equip_hero_level.sql (you do NOT need to paste that
-- one separately — this file includes the hero-level check plus class checks).
--
-- WHAT: weapons/armor are class-locked (item_catalog.hero_class), rings/amulets
-- universal (hero_class null). Adds 4 new class items. orbit_equip_item now
-- validates slot + power + hero level (from cloud save heroLv) + class.
-- Until pasted, client enforces everything locally; only DB sync of an equip
-- could be rejected by the old RPC (client keeps the local equip).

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
  when 'boots' then 'comet_hunter'
  when 'gloves' then 'comet_hunter'
  when 'leather_armor' then 'comet_hunter'
  else null end
where id not in ('comet_crossbow','eclipse_blade','shadow_mantle','starweave_robe');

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
