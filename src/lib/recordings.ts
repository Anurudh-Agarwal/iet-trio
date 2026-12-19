import { NextResponse } from "next/server";

export const DEMO_USER_ID = "demo";
export const RECORDINGS_BUCKET = "iet-trio-english-audio";
export const MAX_RECORDING_BYTES = 50 * 1024 * 1024;
export const SIGNED_URL_SECONDS = 60 * 10;

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/aac": "aac",
  "audio/flac": "flac",
};

export const ALLOWED_AUDIO_MIME_TYPES = Object.keys(AUDIO_EXTENSIONS);

export function getAudioExtension(mimeType: string) {
  const normalizedType = mimeType.split(";")[0].trim().toLowerCase();
  return AUDIO_EXTENSIONS[normalizedType] ?? null;
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function isSameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const host = request.headers.get("host");

  if (!origin || !host) return false;

  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function apiError(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}
