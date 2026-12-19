# Speakspace audio demo

A no-login English-speaking practice demo built with Next.js, React, TypeScript, Tailwind CSS, and Supabase. Visitors can record audio, preview it, upload it to private Supabase Storage, and replay or delete items from a shared library.

## Run locally

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env.local` and set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.
3. Apply `supabase/migrations/20261219000000_audio_recordings.sql` to your Supabase project.
4. Start the app with `npm run dev`.

The service-role key is used only by server-side API routes. Do not expose it to browser code or use a `NEXT_PUBLIC_` prefix.

## Demo privacy

This is a shared, unauthenticated demo. Anyone can list, play, or delete recordings, so do not upload private or sensitive audio. Uploads are limited to 50 MB and supported audio formats. Microphone access requires a secure context (HTTPS), except on localhost.
