import { NextResponse } from "next/server";
import { isUuid } from "@/lib/recordings";
import { createAdminSupabaseClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

export const AI_REPLIES_BUCKET = "ai-replies";
export const AI_REPLY_SIGNED_URL_SECONDS = 60 * 10;

function isValidHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ recordingId: string }> },
) {
  const { recordingId } = await params;

  if (!isUuid(recordingId)) {
    return NextResponse.json({ error: "Recording not found." }, { status: 404 });
  }

  try {
    const supabase = createAdminSupabaseClient();
    const { data: recording, error: recordingError } = await supabase
      .from("audio_recordings")
      .select("id")
      .eq("id", recordingId)
      .maybeSingle();

    if (recordingError) {
      console.error("Could not verify the recording:", recordingError.message);
      return NextResponse.json(
        { error: "Could not verify this recording." },
        { status: 502 },
      );
    }
    if (!recording) {
      return NextResponse.json({ error: "Recording not found." }, { status: 404 });
    }

    const { data: responseRow, error: responseError } = await supabase
      .from("ai_responses")
      .select(
        "recording_id,student_transcript,reply_text,audio_path,created_at",
      )
      .eq("recording_id", recordingId)
      .maybeSingle();

    if (responseError) {
      console.error("Could not load the AI response:", responseError.message);
      return NextResponse.json(
        { error: "Could not load the AI response." },
        { status: 502 },
      );
    }
    if (!responseRow) {
      return NextResponse.json({ status: "processing" }, { status: 202 });
    }

    let audioUrl: string | null = null;
    if (typeof responseRow.audio_path === "string" && responseRow.audio_path) {
      if (isValidHttpUrl(responseRow.audio_path)) {
        audioUrl = responseRow.audio_path;
      } else {
        const audioPath = responseRow.audio_path.replace(
  /^ai-replies\//,
  "",
);

const { data: signedUrl, error: signedUrlError } =
  await supabase.storage
    .from(AI_REPLIES_BUCKET)
    .createSignedUrl(
      audioPath,
      AI_REPLY_SIGNED_URL_SECONDS,
    );

        if (signedUrlError) {
          console.error(
            "Could not create the AI audio playback URL:",
            signedUrlError.message,
          );
          return NextResponse.json(
            { error: "Could not prepare the AI audio for playback." },
            { status: 502 },
          );
        }
        audioUrl = signedUrl.signedUrl;
      }
    }

    return NextResponse.json({
      status: "completed",
      response: {
        recording_id: responseRow.recording_id,
        student_transcript: responseRow.student_transcript,
        reply_text: responseRow.reply_text,
        audio_url: audioUrl,
        created_at: responseRow.created_at,
      },
    });
  } catch (error) {
    console.error("Could not retrieve the AI response:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not retrieve the AI response.",
      },
      { status: 500 },
    );
  }
}
