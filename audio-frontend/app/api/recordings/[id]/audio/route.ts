import { NextResponse } from "next/server";
import { isUuid, RECORDINGS_BUCKET } from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase";
import { getSupabaseUserId } from "@/lib/supabase-auth";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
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
    console.error("Could not look up audio recording for playback:", lookupError.message);
    return NextResponse.json({ error: "Could not play the recording." }, { status: 500 });
  }
  if (!recording) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const { data: signedUrl, error: signedUrlError } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .createSignedUrl(recording.storage_path, 60);

  if (signedUrlError) {
    console.error("Could not create an audio playback URL:", signedUrlError.message);
    return NextResponse.json({ error: "Could not load the audio file." }, { status: 502 });
  }

  return NextResponse.redirect(signedUrl.signedUrl);
}
