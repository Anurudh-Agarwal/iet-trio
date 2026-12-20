
"use client";

import { AudioLines, LoaderCircle, Mic, Square, Volume2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

type ApiResponse = {
  status?: "processing" | "completed";
  response?: {
    recording_id: string;
    student_transcript: string | null;
    reply_text: string | null;
    audio_url: string | null;
    created_at?: string | null;
  };
  error?: string;
};

type UploadResponse = {
  recording?: {
    id?: string;
  };
  error?: string;
};

export default function ConversationPage() {
  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isStartingMicrophone, setIsStartingMicrophone] = useState(false);
  const [isPlayingReply, setIsPlayingReply] = useState(false);
  const [replyAudioUrl, setReplyAudioUrl] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("Tap the orb and start speaking.");

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const replyAudioRef = useRef<HTMLAudioElement | null>(null);
  const pollingRef = useRef(false);
  const cancelledRef = useRef(false);
  const activeRequestRef = useRef<AbortController | null>(null);
  const startingMicrophoneRef = useRef(false);
  const uploadStartedRef = useRef(false);
  const recordingFailedRef = useRef(false);

  useEffect(() => {
    cancelledRef.current = false;

    return () => {
      cancelledRef.current = true;
      pollingRef.current = false;
      activeRequestRef.current?.abort();
      replyAudioRef.current?.pause();
      replyAudioRef.current = null;

      if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state !== "inactive"
      ) {
        try {
          mediaRecorderRef.current.stop();
        } catch (caught) {
          console.error(
            "[conversation] Recorder cleanup failed:",
            caught
          );
        }
      }

      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, []);

  async function startRecording() {
    if (
      isRecording ||
      isProcessing ||
      isStartingMicrophone ||
      startingMicrophoneRef.current
    ) {
      return;
    }

    startingMicrophoneRef.current = true;
    recordingFailedRef.current = false;
    uploadStartedRef.current = false;

    setError("");
    setStatus("Requesting microphone access...");

    if (
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      setError(
        "Your browser does not support microphone recording. Use HTTPS or localhost."
      );
      setStatus("Microphone unavailable.");
      startingMicrophoneRef.current = false;
      return;
    }

    setIsStartingMicrophone(true);

    try {
      console.info("[conversation] Requesting microphone.");

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });

      streamRef.current = stream;
      chunksRef.current = [];

      const supportedTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];

      const mimeType = supportedTypes.find((type) =>
        MediaRecorder.isTypeSupported(type)
      );

      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined
      );

      mediaRecorderRef.current = recorder;

      console.info("[conversation] Recorder initialized:", {
        mimeType: recorder.mimeType,
      });

      recorder.ondataavailable = (event) => {
        console.info("[conversation] Audio chunk:", {
          size: event.data.size,
          type: event.data.type,
        });

        if (event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = (event) => {
        recordingFailedRef.current = true;

        console.error("[conversation] Recorder error:", event);

        setError("Recording failed. Check your microphone and try again.");
        setStatus("Recording failed.");
        setIsRecording(false);
        setIsProcessing(false);

        stream.getTracks().forEach((track) => track.stop());

        if (recorder.state !== "inactive") {
          try {
            recorder.stop();
          } catch (caught) {
            console.error(caught);
          }
        }
      };

      recorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        console.info("[conversation] Final audio:", {
          size: audioBlob.size,
          type: audioBlob.type,
          chunks: chunksRef.current.length,
        });

        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        mediaRecorderRef.current = null;

        if (recordingFailedRef.current) {
          setIsRecording(false);
          setIsProcessing(false);
          return;
        }

        if (!cancelledRef.current) {
          void uploadRecording(audioBlob);
        }
      };

      recorder.start(250);

      setIsRecording(true);
      setStatus("Listening... Tap the orb when you are finished.");
    } catch (caught) {
      console.error("[conversation] Microphone error:", caught);

      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;

      setError(
        caught instanceof Error
          ? caught.message
          : "Could not access your microphone."
      );

      setStatus("Microphone unavailable.");
    } finally {
      startingMicrophoneRef.current = false;
      setIsStartingMicrophone(false);
    }
  }

  function stopRecording() {
    const recorder = mediaRecorderRef.current;

    if (!recorder || recorder.state === "inactive") {
      setError("The recorder is not active. Please try again.");
      setIsRecording(false);
      setIsProcessing(false);
      return;
    }

    try {
      console.info("[conversation] Stopping recording.");

      setIsRecording(false);
      setIsProcessing(true);
      setStatus("Finishing your voice message...");

      recorder.stop();
    } catch (caught) {
      console.error("[conversation] Stop error:", caught);

      setError("Could not stop recording. Please try again.");
      setIsRecording(false);
      setIsProcessing(false);
    }
  }

  async function uploadRecording(audioBlob: Blob) {
    if (uploadStartedRef.current) {
      console.warn("[conversation] Duplicate upload prevented.");
      return;
    }

    uploadStartedRef.current = true;
    setError("");

    if (audioBlob.size === 0) {
      console.error("[conversation] Empty audio detected.");

      setError("No audio was recorded. Please try again.");
      setStatus("Tap the orb and start speaking.");
      setIsProcessing(false);
      uploadStartedRef.current = false;
      return;
    }

    try {
      setIsProcessing(true);

      const formData = new FormData();

      const extension = audioBlob.type.includes("mp4")
        ? "m4a"
        : audioBlob.type.includes("ogg")
          ? "ogg"
          : "webm";

      const audioFile = new File(
        [audioBlob],
        `conversation.${extension}`,
        {
          type: audioBlob.type || "audio/webm",
        }
      );

      formData.append("file", audioFile);
      formData.append("recordedAt", new Date().toISOString());

      console.info("[conversation] Uploading audio:", {
        size: audioFile.size,
        type: audioFile.type,
        name: audioFile.name,
      });

      let uploadResponse: Response;

      try {
        uploadResponse = await fetch("/api/recordings", {
          method: "POST",
          body: formData,
        });
      } catch (caught) {
        console.error("[conversation] Upload network error:", caught);
        throw new Error(
          "Failed to connect to the recording API. Check your backend server."
        );
      }

      console.info("[conversation] Upload HTTP status:", {
        status: uploadResponse.status,
        ok: uploadResponse.ok,
      });

      const uploadText = await uploadResponse.text();

      console.info("[conversation] Upload response:", uploadText);

      let uploadData: UploadResponse;

      try {
        uploadData = JSON.parse(uploadText);
      } catch {
        throw new Error(
          "Recording API returned invalid JSON: " + uploadText
        );
      }

      if (!uploadResponse.ok) {
        throw new Error(
          uploadData.error || "Could not upload your recording."
        );
      }

      const recordingId = uploadData.recording?.id;

      if (typeof recordingId !== "string") {
        throw new Error(
          "Upload succeeded, but recording ID was not returned."
        );
      }

      console.info("[conversation] Recording saved:", recordingId);

      setStatus("Your voice is ready. Your AI teacher is thinking...");

      await waitForAIResponse(recordingId);
    } catch (caught) {
      console.error(
        "[conversation] Upload or AI response error:",
        caught
      );

      if (!cancelledRef.current) {
        setError(
          caught instanceof Error
            ? caught.message
            : "Something went wrong."
        );

        setStatus("Something went wrong. Please try again.");
      }
    } finally {
      uploadStartedRef.current = false;

      if (!cancelledRef.current) {
        setIsProcessing(false);
      }
    }
  }

  async function waitForAIResponse(recordingId: string) {
    if (pollingRef.current) return;

    pollingRef.current = true;

    const startedAt = Date.now();
    const timeoutMs = 120000;

    try {
      while (
        !cancelledRef.current &&
        Date.now() - startedAt < timeoutMs
      ) {
        const controller = new AbortController();
        activeRequestRef.current = controller;

        try {
          console.info("[conversation] Polling AI response:", recordingId);

          const response = await fetch(
            `/api/ai-responses/${encodeURIComponent(recordingId)}`,
            {
              cache: "no-store",
              signal: controller.signal,
            }
          );

          console.info("[conversation] AI response status:", response.status);

          const responseText = await response.text();

          console.info("[conversation] AI response body:", responseText);

          let data: ApiResponse;

          try {
            data = JSON.parse(responseText);
          } catch {
            throw new Error(
              "AI response API returned invalid JSON: " + responseText
            );
          }

          if (!response.ok) {
            throw new Error(
              data.error || "Could not retrieve the AI response."
            );
          }

          if (data.status === "completed" && data.response) {
            const audioUrl = data.response.audio_url;
            if (audioUrl) {
              setReplyAudioUrl(audioUrl);
              void playReply(audioUrl);
            } else {
              setStatus(
                "Your AI teacher replied without audio. Tap the orb to speak again."
              );
            }

            return;
          }

          setStatus("Your AI teacher is preparing a reply...");
        } finally {
          if (activeRequestRef.current === controller) {
            activeRequestRef.current = null;
          }
        }

        await new Promise((resolve) => setTimeout(resolve, 2000));
      }

      if (!cancelledRef.current) {
        throw new Error(
          "AI response timed out after 120 seconds. Check your n8n workflow."
        );
      }
    } finally {
      pollingRef.current = false;
    }
  }

  async function playReply(audioUrl: string) {
    setError("");
    let activeAudio: HTMLAudioElement | null = null;

    try {
      const audio = new Audio(audioUrl);
      activeAudio = audio;
      audio.preload = "auto";
      replyAudioRef.current?.pause();
      replyAudioRef.current = audio;

      audio.onplay = () => {
        setIsPlayingReply(true);
        setStatus("Your AI teacher is speaking...");
      };
      audio.onended = () => {
        if (replyAudioRef.current === audio) {
          replyAudioRef.current = null;
          setIsPlayingReply(false);
          setReplyAudioUrl(null);
          setStatus("Your turn. Tap the orb to speak.");
        }
      };
      audio.onerror = () => {
        console.error("[conversation] Audio playback error:", {
          url: audioUrl,
          error: audio.error,
        });
        if (replyAudioRef.current === audio) {
          replyAudioRef.current = null;
          setIsPlayingReply(false);
          setReplyAudioUrl(null);
          setError("The AI reply audio could not be loaded. Please try again.");
          setStatus("Audio unavailable. Tap the orb to speak again.");
        }
      };

      await audio.play();
    } catch (caught) {
      console.error("[conversation] Playback failed:", caught);
      if (activeAudio && replyAudioRef.current === activeAudio) {
        setIsPlayingReply(false);
        setStatus("Reply ready. Tap the orb to play it.");
      } else if (!activeAudio) {
        setError("The AI reply audio could not be started.");
        setStatus("Audio unavailable. Tap the orb to speak again.");
      }
    }
  }

  function stopReply() {
    replyAudioRef.current?.pause();
    replyAudioRef.current = null;
    setIsPlayingReply(false);
    setReplyAudioUrl(null);
    setStatus("Your turn. Tap the orb to speak.");
  }

  function handleOrbClick() {
    if (isRecording) {
      stopRecording();
    } else if (isPlayingReply) {
      stopReply();
    } else if (isProcessing || isStartingMicrophone) {
      return;
    } else if (replyAudioUrl) {
      void playReply(replyAudioUrl);
    } else {
      void startRecording();
    }
  }

  return (
    <main className="conversation-page">
      <div className="conversation-shell">
        <header className="conversation-header">
          <span className="conversation-brand">
            <AudioLines size={18} aria-hidden="true" />
            Speakspace
          </span>
          <span className="conversation-label">AI ENGLISH CONVERSATION</span>
        </header>

        <section className="conversation-stage" aria-label="Voice conversation">
          <div
            className={`conversation-orb${isRecording ? " is-recording" : ""}${isPlayingReply ? " is-speaking" : ""}${isProcessing || isStartingMicrophone ? " is-processing" : ""}`}
          >
            <div className="conversation-ribbons" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
              <span />
              <span />
            </div>
            <button
              type="button"
              onClick={handleOrbClick}
              disabled={isProcessing || isStartingMicrophone}
              className="conversation-orb-button"
              aria-label={
                isRecording
                  ? "Stop speaking"
                  : isPlayingReply
                    ? "Stop AI reply"
                    : isProcessing || isStartingMicrophone
                      ? "Please wait"
                      : replyAudioUrl
                        ? "Play AI reply"
                        : "Start speaking"
              }
            >
              {isProcessing || isStartingMicrophone ? (
                <LoaderCircle className="conversation-icon-spin" size={30} />
              ) : isRecording ? (
                <Square size={25} fill="currentColor" />
              ) : isPlayingReply ? (
                <AudioLines size={32} />
              ) : replyAudioUrl ? (
                <Volume2 size={30} />
              ) : (
                <Mic size={31} />
              )}
            </button>
          </div>

          <p className="conversation-eyebrow">YOUR VOICE, YOUR SPACE</p>
          <h1 className="conversation-title">Let&apos;s talk.</h1>
          <p className="conversation-status" aria-live="polite">
            {status}
          </p>
          <p className="conversation-hint">
            {isRecording
              ? "Tap the orb when you are finished."
              : isProcessing || isStartingMicrophone
                ? "Just a moment..."
                : isPlayingReply
                  ? "Tap the orb to stop the reply."
                  : replyAudioUrl
                    ? "Tap the orb to hear the reply."
                    : "Tap the orb to begin speaking."}
          </p>

          {error && (
            <p className="conversation-error" role="alert">
              {error}
            </p>
          )}
        </section>

        <footer className="conversation-footer">
          Speak naturally. Your AI teacher will reply out loud.
        </footer>
      </div>
    </main>
  );
}
