# Speakspace

Speakspace keeps the original Next.js audio recorder and includes a separate
`/conversation` page. Voice turns are uploaded through
`POST /api/recordings`, and the page polls
`GET /api/ai-responses/[recordingId]` for the n8n-generated result.

## Configure Supabase

Set the server-only `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
Never add the service-role key to a `NEXT_PUBLIC_` variable or browser code.

The existing recorder uses its original `audio_recordings` table and
`iet-trio-english-audio` bucket.

The AI response route reads the existing `ai_responses` table and the private
`ai-replies` bucket. The table should use `recording_id`,
`student_transcript`, `reply_text`, `audio_path`, and `created_at`.

## Configure the Next.js server

Copy `.env.example` to `.env.local` only if you do not already have that file.
Add `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to `.env.local`.
Do not expose either value through a `NEXT_PUBLIC_` variable.

## Configure n8n

The repository does not show whether n8n starts from a Supabase database trigger
or an HTTP webhook. Do not guess:

- If Supabase triggers n8n, configure the trigger on `audio_recordings` or your
  existing integration and insert rows into `ai_responses`.
- If n8n requires a webhook, set `N8N_WEBHOOK_URL` server-side. The webhook URL
  and any webhook secret must remain outside browser code.

## Run locally (PowerShell)

Install the frontend dependencies:

```powershell
npm install
```

Run the app:

```powershell
npm run dev
```

Open `http://localhost:3000`. The existing recorder remains at `/`; the voice
conversation is available at `/conversation`.

## Validate

```powershell
npm run lint
npm run build
npx tsc --noEmit
```

## Demo privacy

There is no login. Conversation audio is stored in private Supabase buckets and
served through short-lived signed URLs where needed. The original audio library
remains a shared demo; anyone with access may listen to or delete recordings.
Avoid uploading private or sensitive audio. Microphone access requires HTTPS,
except on localhost.
