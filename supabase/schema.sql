-- =========================================================
-- Event attendance schema. Run once in Supabase SQL Editor.
-- =========================================================

create table if not exists profiles (
  id uuid primary key references auth.users on delete cascade,
  participant_no text unique not null,
  full_name text not null,
  email text not null,
  role text not null default 'participant'
    check (role in ('participant', 'staff', 'admin')),
  is_paid boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function next_participant_no() returns text
language plpgsql security definer set search_path = public as $$
declare candidate text;
begin
  perform pg_advisory_xact_lock(hashtext('public.profiles.participant_no'));

  if (
    select count(*)
    from profiles
    where participant_no ~ '^P-[0-9]{4}$'
      and substring(participant_no from 3)::integer between 1 and 9999
  ) >= 9999 then
    raise exception 'No four-digit participant numbers are available';
  end if;

  loop
    candidate := 'P-' || lpad((floor(random() * 9999)::integer + 1)::text, 4, '0');
    exit when not exists (
      select 1 from profiles where participant_no = candidate
    );
    if (
      select count(*)
      from profiles
      where participant_no ~ '^P-[0-9]{4}$'
        and substring(participant_no from 3)::integer between 1 and 9999
    ) >= 9999 then
      raise exception 'No four-digit participant numbers are available';
    end if;
  end loop;

  return candidate;
end $$;

alter table profiles
  alter column participant_no set default next_participant_no();

create table if not exists attendance_logs (
  id bigint generated always as identity primary key,
  participant_id uuid not null references profiles(id) on delete cascade,
  event_day smallint not null check (event_day between 1 and 3),
  session text not null check (session in ('morning', 'afternoon')),
  action text not null check (action in ('time_in', 'time_out')),
  scanned_at timestamptz not null default now(),
  scanned_by uuid default auth.uid(),
  -- one record per person, day, session and action: blocks double scans
  unique (participant_id, event_day, session, action)
);

create index if not exists attendance_logs_scanned_at_idx
  on attendance_logs (scanned_at desc);

-- Create a profile automatically when someone signs up
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''), new.email);
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function handle_new_user();

-- Role helper (security definer avoids RLS recursion)
create or replace function my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

-- Scan by participant number (staff and admin only)
create or replace function record_scan(
  p_no text, p_day smallint, p_session text, p_action text
) returns json
language plpgsql security definer set search_path = public as $$
declare p profiles;
begin
  if my_role() not in ('staff', 'admin') then
    return json_build_object('ok', false, 'error', 'Not authorized');
  end if;

  select * into p from profiles
   where participant_no = upper(trim(p_no)) and role = 'participant';

  if not found then
    return json_build_object('ok', false, 'error', 'Participant not found');
  end if;

  insert into attendance_logs (participant_id, event_day, session, action)
  values (p.id, p_day, p_session, p_action);

  return json_build_object('ok', true, 'name', p.full_name,
                           'no', p.participant_no, 'paid', p.is_paid);
exception when unique_violation then
  return json_build_object('ok', false, 'error', 'Already recorded',
                           'name', p.full_name, 'no', p.participant_no);
end $$;

-- Row Level Security
alter table profiles enable row level security;
alter table attendance_logs enable row level security;

drop policy if exists "read profiles" on profiles;
create policy "read profiles" on profiles for select
  using (id = auth.uid() or my_role() in ('staff', 'admin'));

drop policy if exists "admin updates profiles" on profiles;
create policy "admin updates profiles" on profiles for update
  using (my_role() = 'admin') with check (my_role() = 'admin');

drop policy if exists "read logs" on attendance_logs;
create policy "read logs" on attendance_logs for select
  using (participant_id = auth.uid() or my_role() in ('staff', 'admin'));

-- Realtime: live updates for scans, sign-ups and payment changes
alter publication supabase_realtime add table attendance_logs, profiles;

-- =========================================================
-- After you sign up once, make yourself admin:
--   update profiles set role = 'admin' where email = 'you@example.com';
-- Scanner volunteers: set role = 'staff' the same way.
-- =========================================================
