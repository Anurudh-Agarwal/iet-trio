import { NextResponse } from "next/server";
import { isSameOriginRequest, isUuid, RECORDINGS_BUCKET } from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase";
import { getSupabaseUserId } from "@/lib/supabase-auth";

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(_request)) {
    return NextResponse.json({ error: "Request origin was not accepted." }, { status: 403 });
  }

  const userId = await getSupabaseUserId(_request);
  if (!userId) {
    return NextResponse.json({ error: "A valid anonymous session is required." }, { status: 401 });
  }

  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const supabase = createAdminSupabaseClient();
  const { data: recording, error: lookupError } = await supabase
    .from("audio_recordings")
    .select("storage_path")
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (lookupError) {
    console.error("Could not look up audio recording for deletion:", lookupError.message);
    return NextResponse.json({ error: "Could not delete the recording." }, { status: 500 });
  }
  if (!recording) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const { error: storageError } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .remove([recording.storage_path]);
  if (storageError) {
    console.error("Could not delete audio object:", storageError.message);
    return NextResponse.json({ error: "Could not delete the audio file." }, { status: 502 });
  }

  const { error: deleteError } = await supabase
    .from("audio_recordings")
    .delete()
    .eq("id", id)
    .eq("user_id", userId);

  if (deleteError) {
    console.error("Could not delete audio recording metadata:", deleteError.message);
    return NextResponse.json(
      { error: "The audio file was removed, but its details could not be deleted." },
      { status: 500 },
    );
  }

  return NextResponse.json({ success: true });
}
