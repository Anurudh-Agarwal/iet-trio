import { NextResponse } from "next/server";
import {
  extensionForMimeType,
  isSameOriginRequest,
  MAX_RECORDING_BYTES,
  RECORDING_MIME_TYPES,
  RECORDINGS_BUCKET,
} from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase";
import { getSupabaseUserId } from "@/lib/supabase-auth";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const userId = await getSupabaseUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "A valid anonymous session is required." }, { status: 401 });
  }

  const supabase = createAdminSupabaseClient();
  const { data, error } = await supabase
    .from("audio_recordings")
    .select("id, user_id, file_url, file_size, recorded_at, created_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: false });

  if (error) {
    console.error("Could not fetch audio recordings:", error.message);
    return NextResponse.json(
      { error: "Could not load recordings. Check the audio database setup." },
      { status: 500 },
    );
  }

  return NextResponse.json({ recordings: data });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Request origin was not accepted." }, { status: 403 });
  }

  const userId = await getSupabaseUserId(request);
  if (!userId) {
    return NextResponse.json({ error: "A valid anonymous session is required." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_RECORDING_BYTES + 1024 * 1024) {
    return NextResponse.json(
      { error: "Recordings must be non-empty and 50 MB or smaller." },
      { status: 413 },
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  const recordedAt = formData.get("recordedAt");

  if (!(file instanceof File) || typeof recordedAt !== "string") {
    return NextResponse.json(
      { error: "A recording file and recording timestamp are required." },
      { status: 400 },
    );
  }

  const mimeType = file.type.split(";")[0].toLowerCase();
  const timestamp = new Date(recordedAt);
  if (!RECORDING_MIME_TYPES.has(mimeType)) {
    return NextResponse.json({ error: "This audio format is not supported." }, { status: 415 });
  }
  if (file.size === 0 || file.size > MAX_RECORDING_BYTES) {
    return NextResponse.json(
      { error: "Recordings must be non-empty and 50 MB or smaller." },
      { status: 413 },
    );
  }
  if (Number.isNaN(timestamp.getTime())) {
    return NextResponse.json({ error: "The recording timestamp is invalid." }, { status: 400 });
  }

  const id = crypto.randomUUID();
  const storagePath = `${userId}/${id}.${extensionForMimeType(mimeType)}`;
  const supabase = createAdminSupabaseClient();
  const { error: uploadError } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
    });

  if (uploadError) {
    console.error("Could not upload audio recording:", uploadError.message);
    return NextResponse.json(
      { error: "Could not upload the recording. Check the storage bucket setup." },
      { status: 502 },
    );
  }

  const fileUrl = `/api/recordings/${id}/audio`;
  const { data, error: insertError } = await supabase
    .from("audio_recordings")
    .insert({
      id,
      user_id: userId,
      file_url: fileUrl,
      storage_path: storagePath,
      file_size: file.size,
      recorded_at: timestamp.toISOString(),
    })
    .select("id, user_id, file_url, file_size, recorded_at, created_at")
    .single();

  if (insertError) {
    const { error: cleanupError } = await supabase.storage
      .from(RECORDINGS_BUCKET)
      .remove([storagePath]);
    if (cleanupError) {
      console.error("Could not clean up an unindexed recording:", cleanupError.message);
    }
    console.error("Could not save audio recording metadata:", insertError.message);
    return NextResponse.json(
      { error: "The audio uploaded, but its details could not be saved." },
      { status: 500 },
    );
  }

  return NextResponse.json({ recording: data }, { status: 201 });
}
