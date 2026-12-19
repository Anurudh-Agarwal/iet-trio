import { NextResponse } from "next/server";
import {
  apiError,
  DEMO_USER_ID,
  isSameOriginRequest,
  isUuid,
  RECORDINGS_BUCKET,
} from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return apiError("This delete request is not allowed.", 403);
  }

  const { id } = await params;
  if (!isUuid(id)) return apiError("Recording not found.", 404);

  try {
    const supabase = createAdminSupabaseClient();
    const { data: recording, error: findError } = await supabase
      .from("audio_recordings")
      .select("id,storage_path")
      .eq("id", id)
      .eq("user_id", DEMO_USER_ID)
      .maybeSingle();

    if (findError) {
      console.error("Could not find audio recording:", findError.message);
      return apiError("Could not find this recording.", 502);
    }
    if (!recording) return apiError("Recording not found.", 404);

    const { error: storageError } = await supabase.storage
      .from(RECORDINGS_BUCKET)
      .remove([recording.storage_path]);

    if (storageError) {
      console.error("Could not remove audio file:", storageError.message);
      return apiError("Supabase could not delete the audio file.", 502);
    }

    const { error: deleteError } = await supabase
      .from("audio_recordings")
      .delete()
      .eq("id", id)
      .eq("user_id", DEMO_USER_ID);

    if (deleteError) {
      console.error("Could not delete audio metadata:", deleteError.message);
      return apiError("The audio file was removed, but its details could not be deleted.", 502);
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Could not delete audio recording:", error);
    return apiError(
      error instanceof Error ? error.message : "Could not delete recording.",
      500,
    );
  }
}
