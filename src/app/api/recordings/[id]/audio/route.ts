import { NextResponse } from "next/server";
import {
  apiError,
  DEMO_USER_ID,
  isUuid,
  RECORDINGS_BUCKET,
  SIGNED_URL_SECONDS,
} from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) return apiError("Recording not found.", 404);

  try {
    const supabase = createAdminSupabaseClient();
    const { data: recording, error: findError } = await supabase
      .from("audio_recordings")
      .select("storage_path")
      .eq("id", id)
      .eq("user_id", DEMO_USER_ID)
      .maybeSingle();

    if (findError) {
      console.error("Could not find audio for playback:", findError.message);
      return apiError("Could not load this recording.", 502);
    }
    if (!recording) return apiError("Recording not found.", 404);

    const { data, error } = await supabase.storage
      .from(RECORDINGS_BUCKET)
      .createSignedUrl(recording.storage_path, SIGNED_URL_SECONDS);

    if (error) {
      console.error("Could not create recording playback link:", error.message);
      return apiError("Supabase could not prepare this recording for playback.", 502);
    }

    const response = NextResponse.redirect(data.signedUrl);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    console.error("Could not load audio for playback:", error);
    return apiError(
      error instanceof Error ? error.message : "Could not load recording.",
      500,
    );
  }
}
