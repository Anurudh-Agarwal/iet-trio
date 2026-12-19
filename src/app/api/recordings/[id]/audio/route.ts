import { NextResponse } from "next/server";
import { isUuid, RECORDINGS_BUCKET } from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase";

const DEMO_USER_ID = "demo";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isUuid(id)) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  const supabase = createAdminSupabaseClient();
  const { data: recording, error: lookupError } = await supabase
    .from("audio_recordings")
    .select("storage_path")
    .eq("id", id)
    .eq("user_id", DEMO_USER_ID)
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
