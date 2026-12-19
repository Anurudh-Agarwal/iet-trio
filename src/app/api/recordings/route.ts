import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ALLOWED_AUDIO_MIME_TYPES,
  apiError,
  DEMO_USER_ID,
  getAudioExtension,
  isSameOriginRequest,
  MAX_RECORDING_BYTES,
  RECORDINGS_BUCKET,
} from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

const RECORDING_FIELDS =
  "id,user_id,file_url,file_size,recorded_at,created_at";

export async function GET() {
  try {
    const supabase = createAdminSupabaseClient();
    const { data, error } = await supabase
      .from("audio_recordings")
      .select(RECORDING_FIELDS)
      .eq("user_id", DEMO_USER_ID)
      .order("recorded_at", { ascending: false })
      .limit(100);

    if (error) {
      console.error("Could not list audio recordings:", error.message);
      return apiError("Could not load recordings from Supabase.", 502);
    }

    return NextResponse.json({ recordings: data ?? [] });
  } catch (error) {
    console.error("Could not list audio recordings:", error);
    return apiError(
      error instanceof Error ? error.message : "Could not load recordings.",
      500,
    );
  }
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) {
    return apiError("This upload request is not allowed.", 403);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_RECORDING_BYTES + 1024 * 1024) {
    return apiError("Recordings must be 50 MB or smaller.", 413);
  }

  let uploadedPath: string | null = null;

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const recordedAtValue = formData.get("recordedAt");

    if (!(file instanceof File)) {
      return apiError("Choose an audio recording to upload.", 400);
    }
    if (file.size === 0) {
      return apiError("The selected recording is empty.", 400);
    }
    if (file.size > MAX_RECORDING_BYTES) {
      return apiError("Recordings must be 50 MB or smaller.", 413);
    }

    const mimeType = file.type.split(";")[0].trim().toLowerCase();
    const extension = getAudioExtension(mimeType);
    if (!extension || !ALLOWED_AUDIO_MIME_TYPES.includes(mimeType)) {
      return apiError("This audio format is not supported.", 415);
    }

    if (typeof recordedAtValue !== "string" || !Number.isFinite(Date.parse(recordedAtValue))) {
      return apiError("The recording timestamp is invalid.", 400);
    }

    const recordedAt = new Date(recordedAtValue).toISOString();
    const id = randomUUID();
    uploadedPath = `${DEMO_USER_ID}/${id}.${extension}`;
    const fileUrl = `/api/recordings/${id}/audio`;
    const supabase = createAdminSupabaseClient();

    const { error: uploadError } = await supabase.storage
      .from(RECORDINGS_BUCKET)
      .upload(uploadedPath, file, {
        cacheControl: "3600",
        contentType: mimeType,
        upsert: false,
      });

    if (uploadError) {
      console.error("Could not upload audio recording:", uploadError.message);
      return apiError("Supabase could not store this recording.", 502);
    }

    const { data, error: insertError } = await supabase
      .from("audio_recordings")
      .insert({
        id,
        user_id: DEMO_USER_ID,
        file_url: fileUrl,
        storage_path: uploadedPath,
        file_size: file.size,
        recorded_at: recordedAt,
      })
      .select(RECORDING_FIELDS)
      .single();

    if (insertError) {
      const { error: cleanupError } = await supabase.storage
        .from(RECORDINGS_BUCKET)
        .remove([uploadedPath]);
      if (cleanupError) {
        console.error("Could not clean up an unrecorded upload:", cleanupError.message);
      }
      console.error("Could not save audio recording metadata:", insertError.message);
      return apiError("Supabase could not save the recording details.", 502);
    }

    return NextResponse.json({ recording: data }, { status: 201 });
  } catch (error) {
    console.error("Could not upload audio recording:", error);
    return apiError(
      error instanceof Error ? error.message : "Could not upload recording.",
      500,
    );
  }
}
