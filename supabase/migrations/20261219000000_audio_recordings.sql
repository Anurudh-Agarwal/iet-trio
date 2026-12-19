create table if not exists public.audio_recordings (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  file_url text not null,
  storage_path text not null unique,
  file_size bigint not null check (file_size > 0 and file_size <= 52428800),
  recorded_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists audio_recordings_user_recorded_at_idx
  on public.audio_recordings (user_id, recorded_at desc);

alter table public.audio_recordings enable row level security;

do $$
begin
  if exists (
    select 1
    from storage.buckets
    where id = 'iet-trio-english-audio'
      and public
  ) then
    raise exception 'The iet-trio-english-audio bucket already exists and is public.';
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values (
    'iet-trio-english-audio',
    'iet-trio-english-audio',
    false,
    52428800,
    array[
      'audio/webm',
      'audio/ogg',
      'audio/wav',
      'audio/x-wav',
      'audio/mpeg',
      'audio/mp4',
      'audio/aac',
      'audio/flac'
    ]
  )
  on conflict (id) do nothing;
end
$$;
