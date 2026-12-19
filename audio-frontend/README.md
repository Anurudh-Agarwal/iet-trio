# Speakspace audio workspace

This is a standalone Next.js frontend and audio API. The existing application remains in `src/`.

## Run locally

1. Copy `env.example` to `.env.local` in this directory and fill in the Supabase URL and service-role key. `SUPABASE_SERVICE_ROLE_KEY` is used only by server routes and must never be renamed with a `NEXT_PUBLIC_` prefix.
2. Apply `supabase/migrations/20261219000000_audio_recordings.sql` to your Supabase project. It adds a new private bucket and an audio-only metadata table; it does not alter existing tables.
3. From the repository root, run `npm run dev`.

The existing application remains available using `npm run dev:legacy`, `npm run build:legacy`, and `npm run start:legacy`. To restore it as the default, change the root `dev`, `build`, and `start` scripts back to `next dev`, `next build`, and `next start`.

The root `npm run build` and `npm run start` commands target this workspace, so Vercel's default build command builds the audio app rather than type-checking it with the legacy app's TypeScript aliases.

This is a shared, unauthenticated demo: recordings can be listed, played, and deleted by any visitor. Do not upload private or sensitive audio. Uploads are limited to 50 MB and accept common audio formats. The Supabase service-role key is only read in server-side code.
