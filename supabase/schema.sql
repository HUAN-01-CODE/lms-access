-- ============================================================================
-- ACCESS+ HARDENED SUPABASE SCHEMA, RLS POLICIES, INDEXES & PRIVATE STORAGE
-- Aligned with Supabase & PostgreSQL best practices:
--   - Private schema for SECURITY DEFINER helpers & triggers (not API-exposed)
--   - Explicit TO authenticated + (select auth.uid()) initPlan RLS policies
--   - Full foreign-key & query-path indexes
--   - Announcements + per-user read receipts synced in Postgres
--   - Safe UUID path parsing for private storage buckets
-- ============================================================================

-- 0. Private internal schema (never exposed via PostgREST Data API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Safe UUID parser so malformed storage object paths never crash RLS evaluation
create or replace function private.try_uuid(input text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return input::uuid;
exception when invalid_text_representation then
  return null;
end;
$$;
revoke all on function private.try_uuid(text) from public, anon;
grant execute on function private.try_uuid(text) to authenticated;

-- ============================================================================
-- 1. PROFILES & ROLES
-- ============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null,
  role text not null check (role in ('admin', 'teacher', 'student')) default 'student',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Safe admin helper (private schema + SECURITY DEFINER + empty search_path)
create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;
revoke all on function private.is_admin() from public, anon;
grant execute on function private.is_admin() to authenticated;

-- Auto-create profile row on auth.users signup.
-- Always defaults to 'student' so clients cannot self-escalate to 'admin'/'teacher'.
-- To promote your first admin after signup, run:
--   update public.profiles set role = 'admin' where email = 'you@campus.edu';
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(coalesce(new.email, 'User'), '@', 1)),
    'student'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ============================================================================
-- 2. ROOMS & MEMBERSHIPS
-- ============================================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text unique not null,
  description text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  role_in_room text not null check (role_in_room in ('teacher', 'student')),
  assigned_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (room_id, user_id)
);

-- Room membership helpers (private schema, prevents RLS recursion)
create or replace function private.is_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_room_id is not null and exists (
    select 1 from public.room_members
    where room_id = target_room_id and user_id = (select auth.uid())
  );
$$;
revoke all on function private.is_room_member(uuid) from public, anon;
grant execute on function private.is_room_member(uuid) to authenticated;

create or replace function private.is_room_teacher(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select target_room_id is not null and exists (
    select 1 from public.room_members
    where room_id = target_room_id
      and user_id = (select auth.uid())
      and role_in_room = 'teacher'
  );
$$;
revoke all on function private.is_room_teacher(uuid) from public, anon;
grant execute on function private.is_room_teacher(uuid) to authenticated;

-- ============================================================================
-- 3. MODULES, REVIEWERS, DECKS, CARDS & FSRS PROGRESS
-- ============================================================================
create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade not null,
  uploaded_by uuid references public.profiles(id) on delete set null,
  title text not null,
  file_path text not null,
  file_type text not null check (file_type in ('pdf', 'docx', 'pptx')),
  total_pages integer not null default 1,
  notes_text text,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.reviewers (
  id uuid primary key default gen_random_uuid(),
  module_id uuid references public.modules(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  title text not null,
  content jsonb not null default '[]'::jsonb,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique (module_id, user_id)
);

create table if not exists public.decks (
  id uuid primary key default gen_random_uuid(),
  module_id uuid references public.modules(id) on delete cascade not null,
  user_id uuid references public.profiles(id) on delete cascade not null,
  title text not null,
  is_official boolean default false not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.cards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid references public.decks(id) on delete cascade not null,
  front text not null,
  back text not null,
  page_number integer,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.card_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade not null,
  card_id uuid references public.cards(id) on delete cascade not null,
  due_date timestamp with time zone default timezone('utc'::text, now()) not null,
  stability real default 0.0 not null,
  difficulty real default 0.0 not null,
  elapsed_days integer default 0 not null,
  scheduled_days integer default 0 not null,
  reps integer default 0 not null,
  lapses integer default 0 not null,
  state integer default 0 not null,
  last_review timestamp with time zone,
  unique (user_id, card_id)
);

-- ============================================================================
-- 4. ASSIGNMENTS, SUBMISSIONS & PRIVATE COMMENTS
-- ============================================================================
create table if not exists public.assignments (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade not null,
  created_by uuid references public.profiles(id) on delete set null,
  title text not null,
  instructions text not null default '',
  due_at timestamp with time zone not null,
  max_score numeric check (max_score is null or max_score > 0) default 100,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.assignment_submissions (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references public.assignments(id) on delete cascade not null,
  student_id uuid references public.profiles(id) on delete cascade not null,
  content text not null default '',
  attachments jsonb not null default '[]'::jsonb,
  student_feeling text check (student_feeling is null or student_feeling in ('confident', 'tricky', 'needs_review')),
  submitted_at timestamp with time zone,
  grade text,
  remarks text not null default '',
  graded_by uuid references public.profiles(id) on delete set null,
  graded_at timestamp with time zone,
  unique (assignment_id, student_id)
);

create table if not exists public.assignment_comments (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid references public.assignments(id) on delete cascade not null,
  student_id uuid references public.profiles(id) on delete cascade not null,
  author_id uuid references public.profiles(id) on delete set null,
  author_role text not null check (author_role in ('student', 'teacher', 'admin')),
  body text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Prevent students from setting or tampering with their own grade or remarks
create or replace function private.guard_assignment_submission_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  target_room uuid;
begin
  select room_id into target_room from public.assignments where id = new.assignment_id;
  if private.is_admin() or private.is_room_teacher(target_room) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.grade := null;
    new.remarks := '';
    new.graded_by := null;
    new.graded_at := null;
  else
    new.grade := old.grade;
    new.remarks := old.remarks;
    new.graded_by := old.graded_by;
    new.graded_at := old.graded_at;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_assignment_submission_grade() from public, anon, authenticated;

drop trigger if exists trg_guard_assignment_submission_grade on public.assignment_submissions;
create trigger trg_guard_assignment_submission_grade
  before insert or update on public.assignment_submissions
  for each row execute function private.guard_assignment_submission_grade();

-- Ensure assignment comment author_role always reflects the author's real profile role
create or replace function private.enforce_comment_author_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  real_role text;
begin
  if new.author_id is not null then
    select role into real_role from public.profiles where id = new.author_id;
    if real_role is not null then
      new.author_role := real_role;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.enforce_comment_author_role() from public, anon, authenticated;

drop trigger if exists trg_enforce_comment_author_role on public.assignment_comments;
create trigger trg_enforce_comment_author_role
  before insert on public.assignment_comments
  for each row execute function private.enforce_comment_author_role();

-- ============================================================================
-- 5. ANNOUNCEMENTS & PER-USER READ RECEIPTS
-- ============================================================================
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'teacher')),
  title text not null,
  body text not null,
  pinned boolean default false not null,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists public.announcement_reads (
  user_id uuid references public.profiles(id) on delete cascade not null,
  announcement_id uuid references public.announcements(id) on delete cascade not null,
  read_at timestamp with time zone default timezone('utc'::text, now()) not null,
  primary key (user_id, announcement_id)
);

-- Populate author_name and author_role from public.profiles so clients cannot spoof them
create or replace function private.populate_announcement_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_name text;
  p_role text;
begin
  if new.author_id is not null then
    select full_name, role into p_name, p_role from public.profiles where id = new.author_id;
    if p_name is not null then
      new.author_name := p_name;
    end if;
    if p_role in ('admin', 'teacher') then
      new.author_role := p_role;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.populate_announcement_author() from public, anon, authenticated;

drop trigger if exists trg_populate_announcement_author on public.announcements;
create trigger trg_populate_announcement_author
  before insert on public.announcements
  for each row execute function private.populate_announcement_author();

-- ============================================================================
-- 5b. PROFILE UPDATE GUARD & ROOM LIVE CHAT
-- ============================================================================
create or replace function private.guard_profile_role_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    new.role := old.role;
    new.email := old.email;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_profile_role_change() from public, anon, authenticated;

drop trigger if exists trg_guard_profile_role_change on public.profiles;
create trigger trg_guard_profile_role_change
  before update on public.profiles
  for each row execute function private.guard_profile_role_change();

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete cascade not null,
  author_id uuid references public.profiles(id) on delete set null,
  author_name text not null,
  author_role text not null check (author_role in ('admin', 'teacher', 'student')),
  body text not null check (length(trim(body)) > 0),
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create or replace function private.populate_message_author()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p_name text;
  p_role text;
begin
  if new.author_id is not null then
    select full_name, role into p_name, p_role from public.profiles where id = new.author_id;
    if p_name is not null then
      new.author_name := p_name;
    end if;
    if p_role is not null then
      new.author_role := p_role;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.populate_message_author() from public, anon, authenticated;

drop trigger if exists trg_populate_message_author on public.room_messages;
create trigger trg_populate_message_author
  before insert on public.room_messages
  for each row execute function private.populate_message_author();

-- ============================================================================
-- 6. INDEXES FOR FOREIGN KEYS, RLS LOOKUPS & COMMON QUERIES
-- ============================================================================
create index if not exists idx_rooms_created_by on public.rooms (created_by);
create index if not exists idx_room_members_user_id on public.room_members (user_id);
create index if not exists idx_modules_room_id on public.modules (room_id);
create index if not exists idx_modules_uploaded_by on public.modules (uploaded_by);
create index if not exists idx_reviewers_user_id on public.reviewers (user_id);
create index if not exists idx_decks_module_id on public.decks (module_id);
create index if not exists idx_decks_user_id on public.decks (user_id);
create index if not exists idx_cards_deck_id on public.cards (deck_id);
create index if not exists idx_card_progress_card_id on public.card_progress (card_id);
create index if not exists idx_card_progress_user_due on public.card_progress (user_id, due_date);
create index if not exists idx_assignments_room_due on public.assignments (room_id, due_at);
create index if not exists idx_assignments_created_by on public.assignments (created_by);
create index if not exists idx_submissions_student_id on public.assignment_submissions (student_id);
create index if not exists idx_submissions_graded_by on public.assignment_submissions (graded_by);
create index if not exists idx_comments_assignment_student on public.assignment_comments (assignment_id, student_id, created_at);
create index if not exists idx_comments_student_id on public.assignment_comments (student_id);
create index if not exists idx_comments_author_id on public.assignment_comments (author_id);
create index if not exists idx_announcements_room_feed on public.announcements (room_id, pinned desc, created_at desc);
create index if not exists idx_announcements_author_id on public.announcements (author_id);
create index if not exists idx_announcement_reads_announcement_id on public.announcement_reads (announcement_id);
create index if not exists idx_room_messages_room_created on public.room_messages (room_id, created_at);
create index if not exists idx_room_messages_author_id on public.room_messages (author_id);

-- ============================================================================
-- 7. ENABLE & FORCE ROW LEVEL SECURITY ON EVERY PUBLIC TABLE
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.rooms enable row level security;
alter table public.rooms force row level security;
alter table public.room_members enable row level security;
alter table public.room_members force row level security;
alter table public.modules enable row level security;
alter table public.modules force row level security;
alter table public.reviewers enable row level security;
alter table public.reviewers force row level security;
alter table public.decks enable row level security;
alter table public.decks force row level security;
alter table public.cards enable row level security;
alter table public.cards force row level security;
alter table public.card_progress enable row level security;
alter table public.card_progress force row level security;
alter table public.assignments enable row level security;
alter table public.assignments force row level security;
alter table public.assignment_submissions enable row level security;
alter table public.assignment_submissions force row level security;
alter table public.assignment_comments enable row level security;
alter table public.assignment_comments force row level security;
alter table public.announcements enable row level security;
alter table public.announcements force row level security;
alter table public.announcement_reads enable row level security;
alter table public.announcement_reads force row level security;
alter table public.room_messages enable row level security;
alter table public.room_messages force row level security;

-- Drop any legacy policies cleanly so this script is idempotent
drop policy if exists "profiles_select_own_or_admin" on public.profiles;
drop policy if exists "profiles_update_admin" on public.profiles;
drop policy if exists "profiles_delete_admin" on public.profiles;
drop policy if exists "rooms_select_member_or_admin" on public.rooms;
drop policy if exists "rooms_insert_admin" on public.rooms;
drop policy if exists "rooms_update_admin" on public.rooms;
drop policy if exists "rooms_delete_admin" on public.rooms;
drop policy if exists "room_members_select_own_or_admin" on public.room_members;
drop policy if exists "room_members_insert_admin" on public.room_members;
drop policy if exists "room_members_update_admin" on public.room_members;
drop policy if exists "room_members_delete_admin" on public.room_members;
drop policy if exists "modules_select_room_member" on public.modules;
drop policy if exists "modules_insert_room_teacher" on public.modules;
drop policy if exists "modules_update_room_teacher" on public.modules;
drop policy if exists "modules_delete_room_teacher" on public.modules;
drop policy if exists "reviewers_select_own" on public.reviewers;
drop policy if exists "reviewers_insert_own" on public.reviewers;
drop policy if exists "reviewers_update_own" on public.reviewers;
drop policy if exists "reviewers_delete_own" on public.reviewers;
drop policy if exists "decks_select_own_or_official" on public.decks;
drop policy if exists "decks_insert_own" on public.decks;
drop policy if exists "decks_update_own" on public.decks;
drop policy if exists "decks_delete_own" on public.decks;
drop policy if exists "cards_select_own_or_official" on public.cards;
drop policy if exists "cards_insert_own_deck" on public.cards;
drop policy if exists "cards_update_own_deck" on public.cards;
drop policy if exists "cards_delete_own_deck" on public.cards;
drop policy if exists "card_progress_select_own" on public.card_progress;
drop policy if exists "card_progress_insert_own" on public.card_progress;
drop policy if exists "card_progress_update_own" on public.card_progress;
drop policy if exists "card_progress_delete_own" on public.card_progress;
drop policy if exists "assignments_select_room_member" on public.assignments;
drop policy if exists "assignments_insert_room_teacher" on public.assignments;
drop policy if exists "assignments_update_room_teacher" on public.assignments;
drop policy if exists "assignments_delete_room_teacher" on public.assignments;
drop policy if exists "submissions_select_own_or_teacher" on public.assignment_submissions;
drop policy if exists "submissions_insert_student_or_teacher" on public.assignment_submissions;
drop policy if exists "submissions_update_student_or_teacher" on public.assignment_submissions;
drop policy if exists "submissions_delete_teacher_or_admin" on public.assignment_submissions;
drop policy if exists "comments_select_own_or_teacher" on public.assignment_comments;
drop policy if exists "comments_insert_own_or_teacher" on public.assignment_comments;
drop policy if exists "announcements_select_member_or_campus" on public.announcements;
drop policy if exists "announcements_insert_admin_or_teacher" on public.announcements;
drop policy if exists "announcements_update_author_or_admin" on public.announcements;
drop policy if exists "announcements_delete_author_or_admin" on public.announcements;
drop policy if exists "announcement_reads_select_own" on public.announcement_reads;
drop policy if exists "announcement_reads_insert_own" on public.announcement_reads;
drop policy if exists "announcement_reads_delete_own" on public.announcement_reads;
drop policy if exists "room_messages_select_member" on public.room_messages;
drop policy if exists "room_messages_insert_member" on public.room_messages;
drop policy if exists "room_messages_delete_author_or_teacher" on public.room_messages;

-- Profiles
create policy "profiles_select_own_or_admin" on public.profiles
  for select to authenticated
  using (
    (select auth.uid()) = id
    or (select private.is_admin())
    or exists (
      select 1 from public.room_members rm
      where rm.user_id = profiles.id and private.is_room_teacher(rm.room_id)
    )
    or exists (
      select 1 from public.room_members rm
      where rm.user_id = profiles.id
        and rm.role_in_room = 'teacher'
        and private.is_room_member(rm.room_id)
    )
  );
create policy "profiles_update_admin" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id or (select private.is_admin()))
  with check ((select auth.uid()) = id or (select private.is_admin()));
create policy "profiles_delete_admin" on public.profiles
  for delete to authenticated
  using ((select private.is_admin()));

-- Rooms
create policy "rooms_select_member_or_admin" on public.rooms
  for select to authenticated
  using ((select private.is_admin()) or private.is_room_member(id));
create policy "rooms_insert_admin" on public.rooms
  for insert to authenticated
  with check ((select private.is_admin()));
create policy "rooms_update_admin" on public.rooms
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy "rooms_delete_admin" on public.rooms
  for delete to authenticated
  using ((select private.is_admin()));

-- Room Members
create policy "room_members_select_own_or_admin" on public.room_members
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.is_admin())
    or private.is_room_teacher(room_id)
    or (role_in_room = 'teacher' and private.is_room_member(room_id))
  );
create policy "room_members_insert_admin" on public.room_members
  for insert to authenticated
  with check ((select private.is_admin()));
create policy "room_members_update_admin" on public.room_members
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));
create policy "room_members_delete_admin" on public.room_members
  for delete to authenticated
  using ((select private.is_admin()));

-- Modules
create policy "modules_select_room_member" on public.modules
  for select to authenticated
  using ((select private.is_admin()) or private.is_room_member(room_id));
create policy "modules_insert_room_teacher" on public.modules
  for insert to authenticated
  with check ((select private.is_admin()) or private.is_room_teacher(room_id));
create policy "modules_update_room_teacher" on public.modules
  for update to authenticated
  using ((select private.is_admin()) or private.is_room_teacher(room_id))
  with check ((select private.is_admin()) or private.is_room_teacher(room_id));
create policy "modules_delete_room_teacher" on public.modules
  for delete to authenticated
  using ((select private.is_admin()) or private.is_room_teacher(room_id));

-- Reviewers
create policy "reviewers_select_own" on public.reviewers
  for select to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "reviewers_insert_own" on public.reviewers
  for insert to authenticated
  with check ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "reviewers_update_own" on public.reviewers
  for update to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()))
  with check ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "reviewers_delete_own" on public.reviewers
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

-- Decks
create policy "decks_select_own_or_official" on public.decks
  for select to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_admin())
    or (
      is_official = true and exists (
        select 1 from public.modules m
        where m.id = decks.module_id and private.is_room_member(m.room_id)
      )
    )
  );
create policy "decks_insert_own" on public.decks
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      is_official = false
      or (select private.is_admin())
      or exists (
        select 1 from public.modules m
        where m.id = decks.module_id and private.is_room_teacher(m.room_id)
      )
    )
  );
create policy "decks_update_own" on public.decks
  for update to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()))
  with check ((select auth.uid()) = user_id or (select private.is_admin()));
create policy "decks_delete_own" on public.decks
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

-- Cards
create policy "cards_select_own_or_official" on public.cards
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.decks d
      left join public.modules m on m.id = d.module_id
      where d.id = cards.deck_id
        and (
          d.user_id = (select auth.uid())
          or (d.is_official = true and private.is_room_member(m.room_id))
        )
    )
  );
create policy "cards_insert_own_deck" on public.cards
  for insert to authenticated
  with check (
    (select private.is_admin())
    or exists (select 1 from public.decks d where d.id = cards.deck_id and d.user_id = (select auth.uid()))
  );
create policy "cards_update_own_deck" on public.cards
  for update to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.decks d where d.id = cards.deck_id and d.user_id = (select auth.uid()))
  )
  with check (
    (select private.is_admin())
    or exists (select 1 from public.decks d where d.id = cards.deck_id and d.user_id = (select auth.uid()))
  );
create policy "cards_delete_own_deck" on public.cards
  for delete to authenticated
  using (
    (select private.is_admin())
    or exists (select 1 from public.decks d where d.id = cards.deck_id and d.user_id = (select auth.uid()))
  );

-- Card Progress (strictly isolated per student)
create policy "card_progress_select_own" on public.card_progress
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "card_progress_insert_own" on public.card_progress
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "card_progress_update_own" on public.card_progress
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
create policy "card_progress_delete_own" on public.card_progress
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Assignments
create policy "assignments_select_room_member" on public.assignments
  for select to authenticated
  using ((select private.is_admin()) or private.is_room_member(room_id));
create policy "assignments_insert_room_teacher" on public.assignments
  for insert to authenticated
  with check ((select private.is_admin()) or private.is_room_teacher(room_id));
create policy "assignments_update_room_teacher" on public.assignments
  for update to authenticated
  using ((select private.is_admin()) or private.is_room_teacher(room_id))
  with check ((select private.is_admin()) or private.is_room_teacher(room_id));
create policy "assignments_delete_room_teacher" on public.assignments
  for delete to authenticated
  using ((select private.is_admin()) or private.is_room_teacher(room_id));

-- Assignment Submissions
create policy "submissions_select_own_or_teacher" on public.assignment_submissions
  for select to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_submissions.assignment_id and private.is_room_teacher(a.room_id)
    )
  );
create policy "submissions_insert_student_or_teacher" on public.assignment_submissions
  for insert to authenticated
  with check (
    (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_submissions.assignment_id
        and (
          private.is_room_teacher(a.room_id)
          or ((select auth.uid()) = student_id and private.is_room_member(a.room_id))
        )
    )
  );
create policy "submissions_update_student_or_teacher" on public.assignment_submissions
  for update to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_submissions.assignment_id and private.is_room_teacher(a.room_id)
    )
  )
  with check (
    (select auth.uid()) = student_id
    or (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_submissions.assignment_id and private.is_room_teacher(a.room_id)
    )
  );
create policy "submissions_delete_teacher_or_admin" on public.assignment_submissions
  for delete to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_submissions.assignment_id and private.is_room_teacher(a.room_id)
    )
  );

-- Assignment Comments (private per student + room teacher + admin)
create policy "comments_select_own_or_teacher" on public.assignment_comments
  for select to authenticated
  using (
    (select auth.uid()) = student_id
    or (select private.is_admin())
    or exists (
      select 1 from public.assignments a
      where a.id = assignment_comments.assignment_id and private.is_room_teacher(a.room_id)
    )
  );
create policy "comments_insert_own_or_teacher" on public.assignment_comments
  for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and (
      (select private.is_admin())
      or exists (
        select 1 from public.assignments a
        where a.id = assignment_comments.assignment_id
          and (
            private.is_room_teacher(a.room_id)
            or ((select auth.uid()) = student_id and private.is_room_member(a.room_id))
          )
      )
    )
  );

-- Announcements
create policy "announcements_select_member_or_campus" on public.announcements
  for select to authenticated
  using (
    room_id is null
    or (select private.is_admin())
    or private.is_room_member(room_id)
  );
create policy "announcements_insert_admin_or_teacher" on public.announcements
  for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and (
      (select private.is_admin())
      or (room_id is not null and private.is_room_teacher(room_id))
    )
  );
create policy "announcements_update_author_or_admin" on public.announcements
  for update to authenticated
  using ((select private.is_admin()) or (select auth.uid()) = author_id)
  with check (
    (select private.is_admin())
    or ((select auth.uid()) = author_id and room_id is not null and private.is_room_teacher(room_id))
  );
create policy "announcements_delete_author_or_admin" on public.announcements
  for delete to authenticated
  using ((select private.is_admin()) or (select auth.uid()) = author_id);

-- Announcement Reads (strictly isolated per user)
create policy "announcement_reads_select_own" on public.announcement_reads
  for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "announcement_reads_insert_own" on public.announcement_reads
  for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "announcement_reads_delete_own" on public.announcement_reads
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- Room Messages (Live Chat)
create policy "room_messages_select_member" on public.room_messages
  for select to authenticated
  using ((select private.is_admin()) or private.is_room_member(room_id));
create policy "room_messages_insert_member" on public.room_messages
  for insert to authenticated
  with check (
    (select auth.uid()) = author_id
    and ((select private.is_admin()) or private.is_room_member(room_id))
  );
create policy "room_messages_delete_author_or_teacher" on public.room_messages
  for delete to authenticated
  using (
    (select private.is_admin())
    or (select auth.uid()) = author_id
    or private.is_room_teacher(room_id)
  );

-- Enable Supabase Realtime for live chat & workspace sync
alter publication supabase_realtime add table
  public.room_messages,
  public.announcements,
  public.modules,
  public.assignments,
  public.assignment_submissions,
  public.assignment_comments;

-- ============================================================================
-- 8. PRIVATE STORAGE BUCKETS & SAFE RLS POLICIES
-- ============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'modules',
  'modules',
  false,
  26214400,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'submissions',
  'submissions',
  false,
  15728640,
  array[
    'application/pdf',
    'image/png',
    'image/jpeg',
    'image/webp',
    'text/plain',
    'application/zip',
    'application/x-zip-compressed',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  ]
)
on conflict (id) do nothing;

drop policy if exists "storage_modules_select_member" on storage.objects;
drop policy if exists "storage_modules_insert_teacher" on storage.objects;
drop policy if exists "storage_modules_delete_teacher" on storage.objects;
drop policy if exists "storage_submissions_select" on storage.objects;
drop policy if exists "storage_submissions_insert_student" on storage.objects;
drop policy if exists "storage_submissions_delete_student_or_teacher" on storage.objects;

-- Modules bucket ({room_id}/{uuid}.{pdf|docx|pptx})
create policy "storage_modules_select_member" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'modules'
    and (
      (select private.is_admin())
      or private.is_room_member(private.try_uuid((storage.foldername(name))[1]))
    )
  );

create policy "storage_modules_insert_teacher" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'modules'
    and (
      (select private.is_admin())
      or private.is_room_teacher(private.try_uuid((storage.foldername(name))[1]))
    )
  );

create policy "storage_modules_delete_teacher" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'modules'
    and (
      (select private.is_admin())
      or private.is_room_teacher(private.try_uuid((storage.foldername(name))[1]))
    )
  );

-- Submissions bucket ({room_id}/{assignment_id}/{student_id}/{uuid}.{ext})
create policy "storage_submissions_select" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'submissions'
    and (
      (select private.is_admin())
      or private.try_uuid((storage.foldername(name))[3]) = (select auth.uid())
      or private.is_room_teacher(private.try_uuid((storage.foldername(name))[1]))
    )
  );

create policy "storage_submissions_insert_student" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'submissions'
    and private.try_uuid((storage.foldername(name))[3]) = (select auth.uid())
    and private.is_room_member(private.try_uuid((storage.foldername(name))[1]))
  );

create policy "storage_submissions_delete_student_or_teacher" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'submissions'
    and (
      (select private.is_admin())
      or private.try_uuid((storage.foldername(name))[3]) = (select auth.uid())
      or private.is_room_teacher(private.try_uuid((storage.foldername(name))[1]))
    )
  );
