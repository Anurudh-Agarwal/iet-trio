"use client";

import {
  AlertCircle,
  AudioLines,
  Check,
  Clock3,
  Headphones,
  LoaderCircle,
  Mic,
  RefreshCw,
  Square,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

type AudioRecording = {
  id: string;
  user_id: string;
  file_url: string;
  file_size: number;
  recorded_at: string;
  created_at: string;
};

type DraftRecording = {
  blob: Blob;
  recordedAt: string;
  previewUrl: string;
};

function formatDuration(totalSeconds: number) {
  const minutes = Math.floor(totalSeconds / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function getErrorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload) {
    const message = (payload as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

function parseResponse<T>(request: XMLHttpRequest, fallback: string): T {
  try {
    const payload: unknown = JSON.parse(request.responseText);
    if (request.status < 200 || request.status >= 300) {
      throw new Error(getErrorMessage(payload, fallback));
    }
    return payload as T;
  } catch (error) {
    if (error instanceof SyntaxError) throw new Error(fallback);
    throw error;
  }
}

export default function Home() {
  const [recordings, setRecordings] = useState<AudioRecording[]>([]);
  const [draft, setDraft] = useState<DraftRecording | null>(null);
  const [recording, setRecording] = useState(false);
  const [starting, setStarting] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [loadingRecordings, setLoadingRecordings] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const previewUrlRef = useRef<string | null>(null);
  const startedAtRef = useRef("");
  const startedAtMsRef = useRef(0);

  const fetchRecordings = useCallback(async (signal?: AbortSignal) => {
    const response = await fetch("/api/recordings", { signal });
    const payload: unknown = await response.json();
    if (!response.ok) {
      throw new Error(getErrorMessage(payload, "Could not load recordings."));
    }
    if (
      typeof payload !== "object" ||
      payload === null ||
      !("recordings" in payload) ||
      !Array.isArray(payload.recordings)
    ) {
      throw new Error("The recordings response was not valid.");
    }
    return payload.recordings as AudioRecording[];
  }, []);

  const loadRecordings = useCallback(async () => {
    setLoadingRecordings(true);
    try {
      setRecordings(await fetchRecordings());
      setError("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not load recordings.");
    } finally {
      setLoadingRecordings(false);
    }
  }, [fetchRecordings]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchRecordings(controller.signal).then(
      (savedRecordings) => {
        setRecordings(savedRecordings);
        setError("");
      },
      (caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Could not load recordings.");
      },
    ).finally(() => {
      if (!controller.signal.aborted) setLoadingRecordings(false);
    });
    return () => controller.abort();
  }, [fetchRecordings]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAtMsRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      if (recorderRef.current) {
        recorderRef.current.onstop = null;
        if (recorderRef.current.state !== "inactive") recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  const startRecording = async () => {
    setError("");
    setNotice("");

    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Audio recording is not supported in this browser. Try a current version of Chrome, Edge, or Firefox.");
      return;
    }

    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];

      const supportedTypes = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4",
        "audio/ogg;codecs=opus",
      ];
      const mimeType = supportedTypes.find((type) => MediaRecorder.isTypeSupported(type));
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );
      recorderRef.current = recorder;
      startedAtRef.current = new Date().toISOString();
      startedAtMsRef.current = Date.now();

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        const recordedAt = startedAtRef.current;
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);

        if (!blob.size) {
          setError("No audio was captured. Check your microphone and try again.");
          return;
        }

        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const previewUrl = URL.createObjectURL(blob);
        previewUrlRef.current = previewUrl;
        setDraft({ blob, recordedAt, previewUrl });
      };

      recorder.start(250);
      setSeconds(0);
      setRecording(true);
    } catch (caught) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (
        caught instanceof DOMException &&
        (caught.name === "NotAllowedError" || caught.name === "SecurityError")
      ) {
        setError("Microphone access was blocked. Allow microphone access in your browser settings, then try again.");
      } else {
        setError(caught instanceof Error ? caught.message : "Could not start microphone recording.");
      }
    } finally {
      setStarting(false);
    }
  };

  const stopRecording = () => {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  };

  const discardDraft = () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setDraft(null);
  };

  const uploadDraft = async () => {
    if (!draft) return;
    setUploading(true);
    setUploadProgress(0);
    setError("");
    setNotice("");

    try {
      const saved = await new Promise<AudioRecording>((resolve, reject) => {
        const body = new FormData();
        body.append("file", draft.blob, "speaking-practice");
        body.append("recordedAt", draft.recordedAt);

        const request = new XMLHttpRequest();
        request.open("POST", "/api/recordings");
        request.timeout = 120_000;
        request.upload.addEventListener("progress", (event) => {
          if (event.lengthComputable) {
            setUploadProgress(Math.round((event.loaded / event.total) * 100));
          }
        });
        request.addEventListener("load", () => {
          try {
            const payload = parseResponse<{ recording: AudioRecording }>(
              request,
              "Could not upload this recording.",
            );
            resolve(payload.recording);
          } catch (caught) {
            reject(caught);
          }
        });
        request.addEventListener("error", () => {
          reject(new Error("Network error while uploading the recording."));
        });
        request.addEventListener("timeout", () => {
          reject(new Error("The upload took too long. Please try again."));
        });
        request.addEventListener("abort", () => {
          reject(new Error("The upload was cancelled."));
        });
        request.send(body);
      });

      discardDraft();
      setNotice(`Recording saved (${formatBytes(saved.file_size)}).`);
      setLoadingRecordings(true);
      await loadRecordings();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not upload recording.");
    } finally {
      setUploading(false);
    }
  };

  const deleteRecording = async (id: string) => {
    if (!window.confirm("Delete this recording for everyone in the shared demo?")) return;
    setDeletingId(id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/recordings/${id}`, { method: "DELETE" });
      const payload: unknown = await response.json();
      if (!response.ok) {
        throw new Error(getErrorMessage(payload, "Could not delete this recording."));
      }
      setRecordings((current) => current.filter((item) => item.id !== id));
      setNotice("Recording deleted.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete recording.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="brand" href="/" aria-label="Speakspace home">
          <span className="brand-mark"><AudioLines size={21} strokeWidth={2.2} /></span>
          <span>Speakspace</span>
        </Link>
        <span className="demo-pill"><span /> Open demo</span>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">YOUR ENGLISH, OUT LOUD</p>
          <h1>Find your voice.<br /><span>One recording at a time.</span></h1>
          <p className="hero-description">
            Practice speaking, listen back, and notice how far you have come.
            No account needed - just press record.
          </p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-glow" />
          <div className="art-card art-card-back"><span /><span /><span /><span /><span /></div>
          <div className="art-card art-card-front">
            <div className="art-card-top"><span className="live-dot" /> LIVE PRACTICE</div>
            <div className="waveform">
              {[18, 30, 45, 25, 55, 37, 64, 42, 72, 35, 57, 27, 47, 68, 32, 54, 22, 43, 62, 30, 48, 20].map((height, index) => (
                <i key={index} style={{ height: `${height}px` }} />
              ))}
            </div>
            <div className="art-card-bottom"><span>00:18</span><span>Speak freely</span></div>
          </div>
          <div className="art-orbit orbit-one" />
          <div className="art-orbit orbit-two" />
        </div>
      </section>

      {error && (
        <div className="message message-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
          <button type="button" aria-label="Dismiss error" onClick={() => setError("")}><X size={17} /></button>
        </div>
      )}
      {notice && (
        <div className="message message-success" role="status">
          <Check size={18} />
          <span>{notice}</span>
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}><X size={17} /></button>
        </div>
      )}

      <section className="practice-grid" aria-label="Audio practice recorder">
        <div className="recorder-card">
          <div className="section-heading">
            <div>
              <p className="eyebrow">PRACTICE SPACE</p>
              <h2>Make a recording</h2>
            </div>
            <span className={`recording-status${recording ? " is-recording" : ""}`}>
              <span /> {recording ? "Recording" : starting ? "Starting" : "Ready"}
            </span>
          </div>

          <div className={`record-button-wrap${recording ? " is-recording" : ""}`}>
            <div className="record-ring" />
            <button
              className={`record-button${recording ? " stop-button" : ""}`}
              type="button"
              onClick={recording ? stopRecording : startRecording}
              disabled={starting || uploading}
              aria-label={recording ? "Stop recording" : "Start recording"}
            >
              {starting ? (
                <LoaderCircle className="spin" size={27} />
              ) : recording ? (
                <Square size={23} fill="currentColor" />
              ) : (
                <Mic size={27} />
              )}
            </button>
          </div>
          <p className="record-timer" aria-live="polite">{formatDuration(seconds)}</p>
          <p className="record-hint">
            {recording ? "Tap the button when you are finished" : "Tap the microphone to begin"}
          </p>

          <div className="recorder-footer">
            <span><Mic size={15} /> Microphone access is only used while recording</span>
            <span><Clock3 size={15} /> Up to 50 MB per recording</span>
          </div>
        </div>

        <aside className="guide-card">
          <div className="guide-icon"><Headphones size={22} /></div>
          <p className="eyebrow">A GENTLE REMINDER</p>
          <h2>There is no perfect way to speak.</h2>
          <p>
            Choose a topic you enjoy, take a breath, and let the words come.
            You can listen before deciding to save.
          </p>
          <div className="topic-prompt">
            <span className="prompt-sparkle">✳</span>
            <span>Try this: <strong>Tell me about a place you love.</strong></span>
          </div>
        </aside>
      </section>

      {draft && (
        <section className="draft-card" aria-label="Recording preview">
          <div className="draft-heading">
            <div className="draft-title">
              <span className="draft-icon"><AudioLines size={19} /></span>
              <div><h2>Your practice take</h2><p>Listen before you save</p></div>
            </div>
            <button className="icon-button" type="button" onClick={discardDraft} disabled={uploading} aria-label="Discard recording">
              <X size={18} />
            </button>
          </div>
          <audio className="audio-player" controls preload="metadata" src={draft.previewUrl}>
            Your browser does not support audio playback.
          </audio>
          {uploading && (
            <div className="upload-progress" aria-live="polite">
              <div className="progress-label"><span>Saving to the demo library</span><span>{uploadProgress}%</span></div>
              <div className="progress-track"><span style={{ width: `${uploadProgress}%` }} /></div>
            </div>
          )}
          <div className="draft-actions">
            <button className="button button-secondary" type="button" onClick={discardDraft} disabled={uploading}>
              Retake
            </button>
            <button className="button button-primary" type="button" onClick={uploadDraft} disabled={uploading}>
              {uploading ? <><LoaderCircle className="spin" size={17} /> Saving...</> : <><UploadCloud size={17} /> Save recording</>}
            </button>
          </div>
        </section>
      )}

      <section className="library-section">
        <div className="library-heading">
          <div>
            <p className="eyebrow">YOUR PRACTICE LIBRARY</p>
            <h2>Saved recordings <span className="recording-count">{recordings.length}</span></h2>
          </div>
          <button className="refresh-button" type="button" onClick={() => {
            setLoadingRecordings(true);
            void loadRecordings();
          }} disabled={loadingRecordings}>
            <RefreshCw size={15} className={loadingRecordings ? "spin" : ""} />
            Refresh
          </button>
        </div>

        {loadingRecordings && recordings.length === 0 ? (
          <div className="empty-state"><LoaderCircle className="spin" size={23} /><p>Loading your practice library...</p></div>
        ) : recordings.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon"><AudioLines size={22} /></div>
            <h3>Your first take starts here</h3>
            <p>Once you save a recording, it will be waiting for you here.</p>
          </div>
        ) : (
          <div className="recording-list">
            {recordings.map((item, index) => (
              <article className="recording-item" key={item.id}>
                <div className="recording-number">{String(index + 1).padStart(2, "0")}</div>
                <div className="recording-info">
                  <h3>Speaking practice {formatDate(item.recorded_at)}</h3>
                  <p>{formatBytes(item.file_size)} <span /> Audio recording</p>
                  <audio className="audio-player" controls preload="none" src={item.file_url}>
                    Your browser does not support audio playback.
                  </audio>
                </div>
                <button
                  className="icon-button delete-button"
                  type="button"
                  onClick={() => void deleteRecording(item.id)}
                  disabled={deletingId === item.id}
                  aria-label={`Delete recording from ${formatDate(item.recorded_at)}`}
                >
                  {deletingId === item.id ? <LoaderCircle className="spin" size={18} /> : <Trash2 size={18} />}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer className="page-footer">
        <div className="footer-note"><AudioLines size={17} /><span>A little practice, a lot of progress.</span></div>
        <p>Shared demo - anyone can listen to or delete saved recordings. Please do not upload private audio.</p>
      </footer>
    </main>
  );
}
