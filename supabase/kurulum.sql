-- Hayatım: veritabanı kurulumu
-- Supabase > SQL Editor'e bu dosyanın tamamını yapıştırıp "Run" deyin.

-- Kullanıcı profilleri (ileride aile üyelerinin birbirini bulması için)
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text,
  created_at timestamptz default now()
);

-- Günlük: yaptıklarım ve yapmak istediklerim
create table if not exists public.entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('yaptim', 'yapacagim')),
  text text not null,
  tag text check (tag in ('is', 'sanat', 'spor', 'diger')),
  day date not null default current_date,
  done boolean not null default false,
  created_at timestamptz default now()
);
create index if not exists entries_user_day on public.entries (user_id, day desc);

-- Listeler: filmler, kitaplar, yerler
create table if not exists public.list_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  list text not null check (list in ('film', 'kitap', 'yer')),
  title text not null,
  status text not null default 'istiyorum' check (status in ('istiyorum', 'tamam')),
  rating int check (rating between 1 and 5),
  note text,
  done_on date,
  created_at timestamptz default now()
);
create index if not exists list_items_user_list on public.list_items (user_id, list);

-- Güvenlik: herkes yalnızca kendi kayıtlarını görür ve değiştirir
alter table public.profiles enable row level security;
alter table public.entries enable row level security;
alter table public.list_items enable row level security;

drop policy if exists "kendi profilim" on public.profiles;
create policy "kendi profilim" on public.profiles
  for all using (auth.uid() = id) with check (auth.uid() = id);

drop policy if exists "kendi gunlugum" on public.entries;
create policy "kendi gunlugum" on public.entries
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "kendi listelerim" on public.list_items;
create policy "kendi listelerim" on public.list_items
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Yeni kayıt olan herkese otomatik profil aç
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Giriş yapmış kullanıcılara tablo izinleri (satırları yine yukarıdaki kurallar sınırlar)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.entries, public.list_items to authenticated;

-- Gezi planları
create table if not exists public.trips (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  place text not null,
  country text,
  country_code text,
  geo_id bigint,
  is_country boolean not null default false,
  lat double precision,
  lon double precision,
  start_date date,
  end_date date,
  people int not null default 1,
  budget numeric,
  activities jsonb not null default '[]'::jsonb,
  notes text,
  created_at timestamptz default now()
);
alter table public.trips enable row level security;
drop policy if exists "kendi gezilerim" on public.trips;
create policy "kendi gezilerim" on public.trips
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.trips to authenticated;

-- İş projeleri (her pazartesi bilgisayardaki DURUM.md dosyalarından güncellenir)
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  slug text not null,
  name text not null,
  folder text,
  status text not null default 'aktif',
  summary text,
  current text,
  done jsonb not null default '[]'::jsonb,
  next_steps jsonb not null default '[]'::jsonb,
  updated_on date,
  synced_at timestamptz default now(),
  sort int not null default 0,
  unique (user_id, slug)
);
alter table public.projects enable row level security;
drop policy if exists "kendi projelerim" on public.projects;
create policy "kendi projelerim" on public.projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.projects to authenticated;

-- Çalışmalar sitesinden atanan işler
create table if not exists public.work_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ext_no int not null, title text not null, priority text, type text, status text, share text,
  hours text, planned_end text, due text, note text, url text, sort int not null default 0,
  synced_at timestamptz default now(), unique (user_id, ext_no)
);
alter table public.work_tasks enable row level security;
drop policy if exists "kendi islerim" on public.work_tasks;
create policy "kendi islerim" on public.work_tasks for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.work_tasks to authenticated;
create table if not exists public.work_summary (
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  line text, synced_at timestamptz default now()
);
alter table public.work_summary enable row level security;
drop policy if exists "kendi ozetim" on public.work_summary;
create policy "kendi ozetim" on public.work_summary for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.work_summary to authenticated;

-- Düzenli işler listesi ve iş güncelleme takibi
alter table public.list_items drop constraint if exists list_items_list_check;
alter table public.list_items add constraint list_items_list_check check (list in ('film', 'kitap', 'yer', 'rutin'));
alter table public.work_tasks add column if not exists first_seen_at timestamptz default now();
alter table public.work_tasks add column if not exists changed_at timestamptz;
