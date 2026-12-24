-- Opt-in guest sharing for the existing Mealio household. No household is enabled by default.
create schema if not exists mealio_guest;
revoke all on schema mealio_guest from public, anon, authenticated;
grant usage on schema mealio_guest to anon;

create table mealio_guest.shared_households (
  household_id uuid primary key references public.households(id) on delete cascade
);
alter table mealio_guest.shared_households enable row level security;
revoke all on mealio_guest.shared_households from public, anon, authenticated;

-- Private implementation: explicit field projection, no account IDs or member data,
-- no dynamic SQL and no client-supplied household identifier.
create function mealio_guest.read_archive() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'ingredients', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.name) order by i.name)
      from public.ingredients i
      join mealio_guest.shared_households s on s.household_id=i.household_id
      where exists (select 1 from public.meal_ingredients mi where mi.household_id=i.household_id and mi.ingredient_id=i.id)
    ), '[]'::jsonb),
    'meals', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', m.name, 'instructions', m.instructions, 'photoPath', m.photo_path,
        'ingredientIds', coalesce((select jsonb_agg(mi.ingredient_id order by mi.ingredient_id)
           from public.meal_ingredients mi where mi.household_id=m.household_id and mi.meal_id=m.id), '[]'::jsonb)
      ) order by m.name)
      from public.meals m join mealio_guest.shared_households s on s.household_id=m.household_id
    ), '[]'::jsonb)
  );
$$;
revoke all on function mealio_guest.read_archive() from public, anon, authenticated;
grant execute on function mealio_guest.read_archive() to anon;

-- Exposed invoker wrapper; the data projection is deliberately read-only.
create function public.guest_archive() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select mealio_guest.read_archive();
$$;
revoke all on function public.guest_archive() from public, anon, authenticated;
grant execute on function public.guest_archive() to anon;

-- Permit reading only images attached to a shared recipe. The bucket remains private.
create function mealio_guest.is_shared_photo(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.meals m join mealio_guest.shared_households s on s.household_id=m.household_id where m.photo_path=object_name);
$$;
revoke all on function mealio_guest.is_shared_photo(text) from public, anon, authenticated;
grant execute on function mealio_guest.is_shared_photo(text) to anon;

create policy "Guests can read referenced shared recipe photos"
on storage.objects for select to anon
using (bucket_id = 'meal-photos' and mealio_guest.is_shared_photo(name));
-- No guest INSERT, UPDATE, DELETE, member-role or account grants.
