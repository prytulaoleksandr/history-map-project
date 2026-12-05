-- =====================================================================
--  Історична карта — класи, учні, матеріали, результати
--  Вставте весь файл у Supabase → SQL Editor → Run (один раз).
-- =====================================================================

-- ---------- Таблиці ----------
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 80),
  role       text not null check (role in ('teacher', 'student')),
  created_at timestamptz not null default now()
);

create table if not exists public.classes (
  id           uuid primary key default gen_random_uuid(),
  teacher_id   uuid not null references public.profiles(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 80),
  code         text not null unique,
  pack         jsonb not null default '{}'::jsonb,   -- матеріали, які бачать учні цього класу
  pack_version int  not null default 0,
  pack_updated timestamptz,
  created_at   timestamptz not null default now()
);

create table if not exists public.class_members (
  class_id   uuid not null references public.classes(id)  on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  viewed     jsonb not null default '{}'::jsonb,      -- які події учень переглянув
  last_seen  timestamptz,
  joined_at  timestamptz not null default now(),
  primary key (class_id, student_id)
);

create table if not exists public.results (
  id         uuid primary key default gen_random_uuid(),
  class_id   uuid not null references public.classes(id)  on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind in ('quiz', 'lesson')),
  topic      int,
  ok         int not null default 0,
  total      int not null default 0,
  payload    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists results_class_idx on public.results (class_id, student_id, created_at);

-- ---------- Профіль створюється автоматично при реєстрації ----------
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, role)
  values (
    new.id,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Без імені'), 80),
    case when new.raw_user_meta_data->>'role' = 'teacher' then 'teacher' else 'student' end
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Допоміжні функції (обходять RLS, щоб політики не зациклювались) ----------
create or replace function public.is_teacher_of(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.classes where id = cid and teacher_id = auth.uid());
$$;

create or replace function public.is_member_of(cid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.class_members where class_id = cid and student_id = auth.uid());
$$;

create or replace function public.can_see_profile(pid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select pid = auth.uid() or exists (
    select 1
    from public.class_members m
    join public.classes c on c.id = m.class_id
    where (c.teacher_id = auth.uid() and m.student_id = pid)   -- викладач бачить своїх учнів
       or (m.student_id = auth.uid() and c.teacher_id = pid)   -- учень бачить свого викладача
  );
$$;

-- ---------- Приєднання до класу за кодом ----------
create or replace function public.join_class(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select id into cid from public.classes where code = upper(trim(p_code));
  if cid is null then raise exception 'class_not_found'; end if;
  insert into public.class_members (class_id, student_id) values (cid, auth.uid())
  on conflict do nothing;
  return cid;
end $$;

-- ---------- Права доступу (RLS) ----------
alter table public.profiles      enable row level security;
alter table public.classes       enable row level security;
alter table public.class_members enable row level security;
alter table public.results       enable row level security;

revoke all on public.profiles, public.classes, public.class_members, public.results from anon;

-- profiles
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (public.can_see_profile(id));
drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());
revoke update on public.profiles from authenticated;
grant update (name) on public.profiles to authenticated;     -- роль змінити не можна

-- classes: бачить викладач-власник і учні класу; змінює лише власник
drop policy if exists classes_select on public.classes;
create policy classes_select on public.classes for select to authenticated
  using (teacher_id = auth.uid() or public.is_member_of(id));
drop policy if exists classes_insert on public.classes;
create policy classes_insert on public.classes for insert to authenticated
  with check (teacher_id = auth.uid()
              and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'teacher'));
drop policy if exists classes_update on public.classes;
create policy classes_update on public.classes for update to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
revoke update on public.classes from authenticated;
grant update (name, pack, pack_version, pack_updated) on public.classes to authenticated;
drop policy if exists classes_delete on public.classes;
create policy classes_delete on public.classes for delete to authenticated
  using (teacher_id = auth.uid());

-- class_members: додаються лише через join_class(); учень може вийти, викладач — прибрати учня
drop policy if exists members_select on public.class_members;
create policy members_select on public.class_members for select to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(class_id));
drop policy if exists members_update on public.class_members;
create policy members_update on public.class_members for update to authenticated
  using (student_id = auth.uid()) with check (student_id = auth.uid());
revoke update on public.class_members from authenticated;
grant update (viewed, last_seen) on public.class_members to authenticated;
drop policy if exists members_delete on public.class_members;
create policy members_delete on public.class_members for delete to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(class_id));
revoke insert on public.class_members from authenticated;

-- results: учень пише й бачить свої, викладач бачить результати свого класу
drop policy if exists results_select on public.results;
create policy results_select on public.results for select to authenticated
  using (student_id = auth.uid() or public.is_teacher_of(class_id));
drop policy if exists results_insert on public.results;
create policy results_insert on public.results for insert to authenticated
  with check (student_id = auth.uid() and public.is_member_of(class_id));
drop policy if exists results_delete on public.results;
create policy results_delete on public.results for delete to authenticated
  using (public.is_teacher_of(class_id));

grant execute on function public.join_class(text) to authenticated;
