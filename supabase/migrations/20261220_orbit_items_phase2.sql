-- ORBIT backend phase 2 — items in DB (catalog + player inventory + equip)
-- Guilherme / BimbitoPt/orbit · 2026-12-20 · ORBIT 0.10.5
--
-- HOW TO RUN: Supabase dashboard -> SQL Editor -> paste this whole file -> Run.
-- Safe to re-run: IF NOT EXISTS / CREATE OR REPLACE / catalog upsert.
-- Requires phase 1 (profiles, game_saves) already run.
--
-- SECURITY MODEL (safer choice: RPC-only writes)
-- * item_catalog is public-read (game data, no secrets). Only service role writes.
-- * player_items: owner can SELECT own rows only. NO direct client
--   insert/update/delete policies — grants and equips go through the
--   security-definer RPCs below, which validate ownership, slot match and
--   level requirement server-side. Editing client JS cannot mint a
--   Legendary or equip an item into the wrong slot / below its level.
-- * Equipped uniqueness is also enforced by a partial unique index:
--   one equipped item per (player, hero, slot).
-- * Guest/local play is untouched; DB sync only happens when signed in.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- catalog
create table if not exists public.item_catalog (
  id         text primary key,
  name       text not null,
  slot       text not null check (slot in ('weapon','armor','ring','amulet')),
  rarity     text not null check (rarity in ('Common','Rare','Epic','Legendary')),
  power      int  not null check (power >= 0),
  stats      jsonb not null default '{}'::jsonb,  -- {atk,def,hp,crit,spd}
  level_req  int  not null default 1 check (level_req >= 1),
  icon_key   text not null,
  set_name   text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.item_catalog is 'ORBIT item catalog (28 items, mirrors client ITEM_META)';

drop trigger if exists item_catalog_touch on public.item_catalog;
create trigger item_catalog_touch
  before update on public.item_catalog
  for each row execute function public.orbit_touch_updated_at();

insert into public.item_catalog (id,name,slot,rarity,power,stats,level_req,icon_key,set_name) values
  ('nebula_bow','Nebula Bow','weapon','Rare',18,'{"atk": 18, "def": 0, "hp": 0, "crit": 2, "spd": 0}'::jsonb,2,'assets/items/nebula_bow.png','Nebula Set'),
  ('comet_bow','Comet Bow','weapon','Rare',26,'{"atk": 26, "def": 0, "hp": 0, "crit": 3, "spd": 0}'::jsonb,3,'assets/items/comet_bow.png','Comet Set'),
  ('starfall_bow','Starfall','weapon','Legendary',55,'{"atk": 55, "def": 0, "hp": 0, "crit": 6, "spd": 0}'::jsonb,7,'assets/items/starfall_bow.png',null),
  ('quiver','Quiver','weapon','Common',10,'{"atk": 10, "def": 0, "hp": 0, "crit": 1, "spd": 0}'::jsonb,1,'assets/items/quiver.png','Nebula Set'),
  ('nebula_cloak','Nebula Cloak','armor','Common',16,'{"atk": 0, "def": 10, "hp": 128, "crit": 0, "spd": 0}'::jsonb,2,'assets/items/nebula_cloak.png','Nebula Set'),
  ('solar_robe','Solar Robe','armor','Rare',18,'{"atk": 0, "def": 11, "hp": 144, "crit": 0, "spd": 0}'::jsonb,2,'assets/items/solar_robe.png','Solar Set'),
  ('sun_staff','Sun Staff','weapon','Epic',30,'{"atk": 30, "def": 0, "hp": 0, "crit": 3, "spd": 0}'::jsonb,4,'assets/items/sun_staff.png','Solar Set'),
  ('void_sword','Void Sword','weapon','Epic',34,'{"atk": 34, "def": 0, "hp": 0, "crit": 3, "spd": 0}'::jsonb,4,'assets/items/void_sword.png','Void Set'),
  ('orbit_shield','Orbit Shield','armor','Rare',22,'{"atk": 0, "def": 13, "hp": 176, "crit": 0, "spd": 0}'::jsonb,3,'assets/items/orbit_shield.png','Void Set'),
  ('ring','Star Ring','ring','Common',12,'{"atk": 0, "def": 0, "hp": 0, "crit": 3, "spd": 1}'::jsonb,2,'assets/items/ring.png',null),
  ('amulet','Void Amulet','amulet','Rare',20,'{"atk": 10, "def": 0, "hp": 100, "crit": 2, "spd": 0}'::jsonb,2,'assets/items/amulet.png','Void Set'),
  ('treasure_chest','Chest','amulet','Common',0,'{"atk": 0, "def": 0, "hp": 0, "crit": 0, "spd": 0}'::jsonb,1,'assets/items/treasure_chest.png',null),
  ('core_key','Core Key','amulet','Common',0,'{"atk": 0, "def": 0, "hp": 0, "crit": 0, "spd": 0}'::jsonb,1,'assets/items/core_key.png',null),
  ('entropy_cloak','Entropy Cloak','armor','Epic',48,'{"atk": 0, "def": 29, "hp": 384, "crit": 0, "spd": 0}'::jsonb,6,'assets/items/entropy_cloak.png','Entropy Set'),
  ('black_hole_core','Hole Core','amulet','Legendary',60,'{"atk": 30, "def": 0, "hp": 300, "crit": 8, "spd": 0}'::jsonb,8,'assets/items/black_hole_core.png','Entropy Set'),
  ('galaxy_orb','Galaxy Orb','weapon','Epic',42,'{"atk": 42, "def": 0, "hp": 0, "crit": 4, "spd": 0}'::jsonb,5,'assets/items/galaxy_orb.png','Entropy Set'),
  ('boots','Comet Boots','armor','Common',14,'{"atk": 0, "def": 8, "hp": 112, "crit": 0, "spd": 0}'::jsonb,2,'assets/items/boots.png','Comet Set'),
  ('gloves','Star Gloves','armor','Common',15,'{"atk": 0, "def": 9, "hp": 120, "crit": 0, "spd": 0}'::jsonb,2,'assets/items/gloves.png',null),
  ('leather_armor','Leather Armor','armor','Rare',20,'{"atk": 0, "def": 12, "hp": 160, "crit": 0, "spd": 0}'::jsonb,2,'assets/items/leather_armor.png',null),
  ('knight_helmet','Knight Helm','armor','Rare',24,'{"atk": 0, "def": 14, "hp": 192, "crit": 0, "spd": 0}'::jsonb,3,'assets/items/knight_helmet.png',null),
  ('ranger_hood','Ranger Hood','armor','Rare',21,'{"atk": 0, "def": 13, "hp": 168, "crit": 0, "spd": 0}'::jsonb,3,'assets/items/ranger_hood.png',null),
  ('priest_headdress','Priest Crown','armor','Rare',23,'{"atk": 0, "def": 14, "hp": 184, "crit": 0, "spd": 0}'::jsonb,3,'assets/items/priest_headdress.png','Solar Set'),
  ('bracelet','Orbit Bracelet','ring','Common',17,'{"atk": 0, "def": 0, "hp": 0, "crit": 4, "spd": 2}'::jsonb,2,'assets/items/bracelet.png','Comet Set'),
  ('earring','Void Earring','ring','Rare',19,'{"atk": 0, "def": 0, "hp": 0, "crit": 5, "spd": 2}'::jsonb,2,'assets/items/earring.png',null),
  ('crystal_gem','Crystal Gem','amulet','Rare',28,'{"atk": 14, "def": 0, "hp": 140, "crit": 4, "spd": 0}'::jsonb,4,'assets/items/crystal_gem.png',null),
  ('rune_stone','Rune Stone','amulet','Epic',32,'{"atk": 16, "def": 0, "hp": 160, "crit": 4, "spd": 0}'::jsonb,4,'assets/items/rune_stone.png',null),
  ('golden_crown','Golden Crown','amulet','Epic',45,'{"atk": 22, "def": 0, "hp": 225, "crit": 6, "spd": 0}'::jsonb,6,'assets/items/golden_crown.png',null),
  ('satellite_egg','Satellite Egg','amulet','Epic',38,'{"atk": 19, "def": 0, "hp": 190, "crit": 5, "spd": 0}'::jsonb,5,'assets/items/satellite_egg.png',null)
on conflict (id) do update set
  name=excluded.name, slot=excluded.slot, rarity=excluded.rarity,
  power=excluded.power, stats=excluded.stats, level_req=excluded.level_req,
  icon_key=excluded.icon_key, set_name=excluded.set_name;

alter table public.item_catalog enable row level security;
drop policy if exists item_catalog_public_read on public.item_catalog;
create policy item_catalog_public_read on public.item_catalog
  for select using (true);

-- ---------------------------------------------------------------- inventory
create table if not exists public.player_items (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users (id) on delete cascade,
  item_id       text not null references public.item_catalog (id),
  equipped_hero text check (equipped_hero in
                  ('void_knight','solar_priest','nebula_ranger',
                   'star_sorcerer','comet_hunter','eclipse_slayer')),
  equipped_slot text check (equipped_slot in ('weapon','armor','ring','amulet')),
  source        text not null default 'chest'
                  check (source in ('chest','sync','grant','cube','watch')),
  obtained_at   timestamptz not null default now(),
  check ((equipped_hero is null) = (equipped_slot is null))
);
comment on table public.player_items is 'ORBIT player inventory rows (one row per owned copy)';
create index if not exists player_items_user_idx on public.player_items (user_id);
create unique index if not exists player_items_equipped_unique
  on public.player_items (user_id, equipped_hero, equipped_slot)
  where equipped_hero is not null;

alter table public.player_items enable row level security;
drop policy if exists player_items_owner_read on public.player_items;
create policy player_items_owner_read on public.player_items
  for select using (auth.uid() = user_id);
-- deliberately NO insert/update/delete policies: RPCs below are the only writes.

-- ---------------------------------------------------------------- RPCs
-- Grant one copy of a catalog item to the signed-in player.
create or replace function public.orbit_grant_item(p_item_id text, p_source text default 'chest')
returns public.player_items
language plpgsql security definer set search_path = public
as $$
declare v_row public.player_items;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_source not in ('chest','sync','grant','cube','watch') then
    raise exception 'bad source %', p_source;
  end if;
  if not exists (select 1 from public.item_catalog where id = p_item_id) then
    raise exception 'unknown item %', p_item_id;
  end if;
  insert into public.player_items (user_id, item_id, source)
  values (auth.uid(), p_item_id, p_source)
  returning * into v_row;
  return v_row;
end;
$$;

-- Equip an owned copy on a hero slot. Validates ownership, slot match and
-- level requirement (account level read from the cloud save). Whatever was
-- equipped in that hero/slot is unequipped first.
create or replace function public.orbit_equip_item(p_player_item_id uuid, p_hero text, p_slot text)
returns public.player_items
language plpgsql security definer set search_path = public
as $$
declare
  v_row public.player_items;
  v_cat public.item_catalog;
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
  select coalesce((save->>'level')::int, 1) into v_level
    from public.game_saves where user_id = auth.uid();
  if coalesce(v_level, 1) < v_cat.level_req then
    raise exception '% requires Lv % (you Lv %)', v_cat.name, v_cat.level_req, coalesce(v_level,1);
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

create or replace function public.orbit_unequip_item(p_player_item_id uuid)
returns public.player_items
language plpgsql security definer set search_path = public
as $$
declare v_row public.player_items;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  update public.player_items
     set equipped_hero = null, equipped_slot = null
   where id = p_player_item_id and user_id = auth.uid()
   returning * into v_row;
  if not found then raise exception 'item not owned'; end if;
  return v_row;
end;
$$;

revoke all on function public.orbit_grant_item(text,text) from public, anon;
revoke all on function public.orbit_equip_item(uuid,text,text) from public, anon;
revoke all on function public.orbit_unequip_item(uuid) from public, anon;
grant execute on function public.orbit_grant_item(text,text) to authenticated;
grant execute on function public.orbit_equip_item(uuid,text,text) to authenticated;
grant execute on function public.orbit_unequip_item(uuid) to authenticated;
