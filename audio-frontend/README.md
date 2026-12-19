# Speakspace audio workspace

This is a standalone Next.js frontend and audio API. The existing application remains in `src/`.

## Run locally

1. Copy `env.example` to `.env.local` in this directory and fill in the Supabase URL, anon key, and service-role key. `SUPABASE_SERVICE_ROLE_KEY` is used only by server routes and must never be renamed with a `NEXT_PUBLIC_` prefix.
2. Enable anonymous sign-ins in your Supabase project's Auth settings.
3. Apply `supabase/migrations/20261219000000_audio_recordings.sql` to your Supabase project. It adds a new private bucket and an audio-only metadata table; it does not alter existing tables.
4. From the repository root, run `npm run dev`.

The existing application is still available using `npm run dev:legacy`. To restore it as the default `npm run dev` entry point, change the root script back to `next dev` and remove the audio-only script entries; all files under this workspace can remain for later use.

The app silently creates a Supabase anonymous user and keeps its session in this browser. Recordings are scoped to that anonymous user; clearing this browser's site data or using another device will not restore access to them. Uploads are limited to 50 MB and accept common audio formats. The Supabase service-role key is only read in server-side code.
