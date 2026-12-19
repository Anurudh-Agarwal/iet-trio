# Speakspace audio demo

The audio demo runs from the `src/` Next.js project root. Existing application files and APIs remain in the repository; the audio demo does not replace or delete them.

## Run locally

1. Copy `src/env.example` to `src/.env.local` and set the Supabase URL and service-role key. `SUPABASE_SERVICE_ROLE_KEY` is used only by server routes and must never be given a `NEXT_PUBLIC_` prefix.
2. Apply `src/supabase/migrations/20261219000000_audio_recordings.sql` to your Supabase project. It adds a new private bucket and audio metadata table without altering existing tables.
3. From the repository root, run `npm run dev`.

The audio demo is shared and does not ask visitors to sign in. Recordings can be listed, played, and deleted by any visitor, so do not upload private or sensitive audio. Uploads are limited to 50 MB and accept common audio formats.

The Supabase service-role key is only read in server-side code. The root `dev`, `build`, and `start` scripts target `src/`, matching the current app location.
