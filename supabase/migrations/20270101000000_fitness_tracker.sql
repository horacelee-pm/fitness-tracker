-- People are profiles inside the tracker, not logins. The app signs in as one shared
-- Supabase Auth user whose password is the passcode. Only logins listed in
-- private.members can reach the data, so signing up does not grant access.

create schema if not exists private;

create table private.members (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table private.members enable row level security;

create function private.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.members where user_id = (select auth.uid()));
$$;
revoke all on function private.is_member() from public;
grant usage on schema private to authenticated;
grant execute on function private.is_member() to authenticated;

create table public.people (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index people_name_key on public.people (lower(name));

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null references public.people (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  unit text not null check (unit in ('reps', 'steps', 'minutes', 'hours', 'miles')),
  created_at timestamptz not null default now()
);
create unique index exercises_person_name_key on public.exercises (person_id, lower(name));

create table public.goals (
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  year integer not null check (year between 2000 and 9999),
  target numeric(12, 2) not null check (target > 0),
  primary key (exercise_id, year)
);

create table public.entries (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  date date not null,
  amount numeric(10, 2) not null check (amount > 0),
  created_at timestamptz not null default now()
);
create index entries_exercise_date_idx on public.entries (exercise_id, date desc);

alter table public.people enable row level security;
alter table public.exercises enable row level security;
alter table public.goals enable row level security;
alter table public.entries enable row level security;

create policy "Members only" on public.people for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "Members only" on public.exercises for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "Members only" on public.goals for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
create policy "Members only" on public.entries for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));

revoke all on public.people, public.exercises, public.goals, public.entries from anon, authenticated;
grant select, insert, update, delete
  on public.people, public.exercises, public.goals, public.entries to authenticated;

-- The app always needs someone to show.
create function private.keep_one_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.people) then
    raise exception 'There must be at least one person';
  end if;
  return null;
end;
$$;
revoke all on function private.keep_one_person() from public;
create trigger keep_one_person after delete on public.people
  for each statement execute function private.keep_one_person();

-- Saves an exercise and its goal for the year together, so one never lands without the other.
-- Leave p_id null to create one.
create function public.save_exercise(
  p_id uuid, p_person_id uuid, p_name text, p_unit text, p_year integer, p_target numeric
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_id is null then
    insert into public.exercises (person_id, name, unit)
    values (p_person_id, p_name, p_unit) returning id into v_id;
  else
    update public.exercises set name = p_name, unit = p_unit where id = p_id returning id into v_id;
    if v_id is null then
      raise exception 'Exercise no longer exists';
    end if;
  end if;
  insert into public.goals (exercise_id, year, target) values (v_id, p_year, p_target)
  on conflict (exercise_id, year) do update set target = excluded.target;
  return v_id;
end;
$$;
revoke all on function public.save_exercise(uuid, uuid, text, text, integer, numeric) from public, anon;
grant execute on function public.save_exercise(uuid, uuid, text, text, integer, numeric) to authenticated;

insert into public.people (name) values ('Me');
