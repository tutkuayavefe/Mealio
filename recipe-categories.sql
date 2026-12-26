-- Apply after mealio.sql and guest-access.sql. Existing recipes remain shared.
begin;
alter table public.meals
  add column if not exists category text not null default 'archive' check (category in ('archive','to_try')),
  add column if not exists photo_inline text check (
    photo_inline is null or (length(photo_inline) <= 1500000 and photo_inline ~ '^data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}$')
  );

-- Private imports do not appear in the existing shared guest archive, including
-- ingredient names linked only to a private recipe and referenced storage photos.
create or replace function mealio_guest.read_archive() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name) order by i.name)
      from public.ingredients i
      join mealio_guest.shared_households s on s.household_id=i.household_id
      where exists (
        select 1 from public.meal_ingredients mi join public.meals m
          on m.household_id=mi.household_id and m.id=mi.meal_id
        where mi.household_id=i.household_id and mi.ingredient_id=i.id and m.category='archive'
      )
    ), '[]'::jsonb),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'instructions', m.instructions, 'photoPath', m.photo_path,
        'photoInline', case when m.photo_path is null then m.photo_inline else null end,
        'category', m.category,
        'ingredientIds', coalesce((select jsonb_agg(mi.ingredient_id order by mi.ingredient_id)
           from public.meal_ingredients mi where mi.household_id=m.household_id and mi.meal_id=m.id), '[]'::jsonb)
      ) order by m.name)
      from public.meals m join mealio_guest.shared_households s on s.household_id=m.household_id
      where m.category='archive'
    ), '[]'::jsonb)
  );
$$;

create or replace function mealio_guest.is_shared_photo(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meals m join mealio_guest.shared_households s
    on s.household_id=m.household_id where m.photo_path=object_name and m.category='archive');
$$;

-- V2 reuses the established membership-checked save, in one transaction. Keep
-- the old RPC for clients still cached on the previous deployment.
create schema if not exists mealio_recipe;
revoke all on schema mealio_recipe from public, anon, authenticated;
grant usage on schema mealio_recipe to authenticated;

create or replace function mealio_recipe.save_meal_v2(
  target_household_id uuid, target_meal_id uuid, meal_name text,
  meal_normalized_name text, meal_instructions text, ingredient_ids uuid[], target_photo_path text,
  target_source_local_id text, target_category text, clear_inline_photo boolean
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare saved_id uuid;
begin
  if not public.is_household_member(target_household_id) then raise exception 'Household access denied'; end if;
  if target_category is null or target_category not in ('archive','to_try') then raise exception 'Invalid category'; end if;
  saved_id := public.save_household_meal(target_household_id,target_meal_id,meal_name,
    meal_normalized_name,meal_instructions,ingredient_ids,target_photo_path,target_source_local_id);
  update public.meals set category=target_category,
    photo_inline=case when clear_inline_photo or target_photo_path is not null then null else photo_inline end
  where household_id=target_household_id and id=saved_id;
  return saved_id;
end;
$$;
revoke all on function mealio_recipe.save_meal_v2(uuid,uuid,text,text,text,uuid[],text,text,text,boolean) from public, anon, authenticated;
grant execute on function mealio_recipe.save_meal_v2(uuid,uuid,text,text,text,uuid[],text,text,text,boolean) to authenticated;

create or replace function public.save_household_meal_v2(
  target_household_id uuid, target_meal_id uuid, meal_name text,
  meal_normalized_name text, meal_instructions text, ingredient_ids uuid[], target_photo_path text,
  target_source_local_id text, target_category text, clear_inline_photo boolean
) returns uuid
language sql security invoker set search_path = '' as $$
  select mealio_recipe.save_meal_v2(target_household_id,target_meal_id,meal_name,
    meal_normalized_name,meal_instructions,ingredient_ids,target_photo_path,target_source_local_id,target_category,clear_inline_photo);
$$;
revoke all on function public.save_household_meal_v2(uuid,uuid,text,text,text,uuid[],text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.save_household_meal_v2(uuid,uuid,text,text,text,uuid[],text,text,text,boolean) to authenticated;
commit;
