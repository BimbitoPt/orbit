-- SUPERSEDED — DO NOT PASTE. Paste supabase/migrations/20261221_orbit_reset_epoch.sql instead (ONE file, includes this). Kept as history.
-- ORBIT 0.13.4 — gear equip gates on the WEARING HERO's level, not party level
-- Guilherme / BimbitoPt/orbit · 2026-12-20
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run (CREATE OR REPLACE). Requires phase 1 + items phase 2.
--
-- WHY: party level is mastery-only now (maps ungated in 0.13.4). Item reqs are
-- Lv1-8 and check the hero wearing the item. Client already enforces this
-- locally; this updates the server RPC to match, reading the hero's level from
-- the cloud save (save.heroLv, keyed by hero index:
-- 0 void_knight, 1 solar_priest, 2 nebula_ranger, 3 star_sorcerer,
-- 4 comet_hunter, 5 eclipse_slayer).
-- Until this is pasted, the old RPC still checks party level server-side:
-- local equip works, only the DB sync of an equip could be rejected when
-- party level < item req <= hero level (client keeps the local equip).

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
