"use client";

import {
  AlertCircle,
  AudioLines,
  Check,
  Clock3,
  Headphones,
  LoaderCircle,
  Mic,
  Play,
  RotateCcw,
  ShieldCheck,
  Square,
  Trash2,
  UploadCloud,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { type Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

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
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function errorMessage(payload: unknown, fallback: string) {
  if (typeof payload === "object" && payload !== null && "error" in payload) {
    const message = (payload as { error?: unknown }).error;
    if (typeof message === "string") return message;
  }
  return fallback;
}

async function ensureAnonymousSession(client: ReturnType<typeof getSupabaseBrowserClient>) {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  if (data.session) return data.session;

  const { data: anonymousData, error: anonymousError } =
    await client.auth.signInAnonymously();
  if (anonymousError) throw anonymousError;
  if (!anonymousData.session) throw new Error("Supabase did not return an anonymous session.");
  return anonymousData.session;
}

async function fetchSavedRecordings(signal: AbortSignal, accessToken: string) {
  const response = await fetch("/api/recordings", {
    signal,
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(errorMessage(payload, "Could not load recordings."));
  return payload.recordings as AudioRecording[];
}

export default function Home() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState("");
  const userId = session?.user.id;
  const [recordings, setRecordings] = useState<AudioRecording[]>([]);
  const [recordingsOwnerId, setRecordingsOwnerId] = useState<string | null>(null);
  const [playbackUrls, setPlaybackUrls] = useState<Record<string, string>>({});
  const [loadingAudioId, setLoadingAudioId] = useState<string | null>(null);
  const [playbackError, setPlaybackError] = useState("");
  const playbackUrlsRef = useRef<Record<string, string>>({});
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

  const loadRecordings = useCallback(async (
    signal: AbortSignal | undefined,
    ownerId: string,
    accessToken: string,
  ) => {
    try {
      const response = await fetch("/api/recordings", {
        signal,
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(errorMessage(payload, "Could not load recordings."));
      setRecordings(payload.recordings as AudioRecording[]);
      setRecordingsOwnerId(ownerId);
      setError("");
    } catch (caught) {
      if (caught instanceof DOMException && caught.name === "AbortError") return;
      setError(caught instanceof Error ? caught.message : "Could not load recordings.");
      setRecordingsOwnerId(ownerId);
    } finally {
      setLoadingRecordings(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void Promise.resolve()
      .then(() => {
        const client = getSupabaseBrowserClient();
        const { data } = client.auth.onAuthStateChange((event, nextSession) => {
          if (!active) return;
          setSession(nextSession);
          if (nextSession) {
            setAuthError("");
            setAuthReady(true);
          } else if (event === "SIGNED_OUT") {
            setAuthError("This browser's anonymous session ended. Refresh to start a new one.");
          }
        });
        unsubscribe = () => data.subscription.unsubscribe();
        return ensureAnonymousSession(client);
      })
      .then((anonymousSession) => {
        if (!active) return;
        setSession(anonymousSession);
        setAuthReady(true);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setAuthError(
          caught instanceof Error
            ? caught.message
            : "Could not start a private anonymous session.",
        );
        setAuthReady(true);
      });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, []);

  useEffect(() => {
    if (!session?.access_token || !userId) return;

    const controller = new AbortController();
    void fetchSavedRecordings(controller.signal, session.access_token).then(
      (savedRecordings) => {
        if (controller.signal.aborted) return;
        setRecordings(savedRecordings);
        setRecordingsOwnerId(userId);
        setError("");
      },
      (caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : "Could not load recordings.");
        setRecordingsOwnerId(userId);
      },
    ).finally(() => {
      if (!controller.signal.aborted) setLoadingRecordings(false);
    });
    return () => controller.abort();
  }, [session?.access_token, userId]);

  useEffect(() => {
    if (!recording) return;
    const timer = window.setInterval(() => {
      setSeconds(Math.floor((Date.now() - startedAtMsRef.current) / 1000));
    }, 250);
    return () => window.clearInterval(timer);
  }, [recording]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);

  useEffect(() => {
    const playbackUrls = playbackUrlsRef.current;
    return () => {
      Object.values(playbackUrls).forEach((url) => URL.revokeObjectURL(url));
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
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      startedAtRef.current = new Date().toISOString();
      startedAtMsRef.current = Date.now();

      recorder.addEventListener("dataavailable", (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      });
      recorder.addEventListener("stop", () => {
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
        const previewUrl = URL.createObjectURL(blob);
        previewUrlRef.current = previewUrl;
        setDraft({ blob, recordedAt: startedAtRef.current, previewUrl });
        stream.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
      }, { once: true });

      recorder.start(250);
      setSeconds(0);
      setRecording(true);
    } catch (caught) {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
      if (caught instanceof DOMException && (caught.name === "NotAllowedError" || caught.name === "SecurityError")) {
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

  const uploadDraft = async () => {
    if (!draft || !session) return;
    setUploading(true);
    setUploadProgress(0);
    setError("");
    setNotice("");

    try {
      const recording = await new Promise<AudioRecording>((resolve, reject) => {
        const formData = new FormData();
        formData.append("file", draft.blob, `practice-${Date.now()}.webm`);
        formData.append("recordedAt", draft.recordedAt);
        const request = new XMLHttpRequest();
        request.open("POST", "/api/recordings");
        request.setRequestHeader("Authorization", `Bearer ${session.access_token}`);
        request.upload.addEventListener("progress", (event) => {
          if (event.lengthComputable) {
            setUploadProgress(Math.round((event.loaded / event.total) * 100));
          }
        });
        request.addEventListener("load", () => {
          let payload: unknown;
          try {
            payload = JSON.parse(request.responseText);
          } catch {
            reject(new Error("The server returned an invalid response."));
            return;
          }
          if (request.status < 200 || request.status >= 300) {
            reject(new Error(errorMessage(payload, "Could not upload the recording.")));
            return;
          }
          resolve((payload as { recording: AudioRecording }).recording);
        });
        request.addEventListener("error", () => reject(new Error("Network error while uploading the recording.")));
        request.addEventListener("abort", () => reject(new Error("Recording upload was cancelled.")));
        request.send(formData);
      });

      setRecordings((current) => [recording, ...current]);
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      setDraft(null);
      setNotice("Your recording is saved and ready to replay.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not upload the recording.");
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const deleteRecording = async (item: AudioRecording) => {
    if (!session || !window.confirm("Delete this recording? This cannot be undone.")) return;
    setDeletingId(item.id);
    setError("");
    setNotice("");

    try {
      const response = await fetch(`/api/recordings/${item.id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(errorMessage(payload, "Could not delete the recording."));
      setRecordings((current) => current.filter((recording) => recording.id !== item.id));
      const playbackUrl = playbackUrlsRef.current[item.id];
      if (playbackUrl) {
        URL.revokeObjectURL(playbackUrl);
        delete playbackUrlsRef.current[item.id];
        setPlaybackUrls((current) => {
          const next = { ...current };
          delete next[item.id];
          return next;
        });
      }
      setNotice("Recording deleted.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not delete the recording.");
    } finally {
      setDeletingId(null);
    }
  };

  const retryLoadingRecordings = () => {
    if (!userId || !session?.access_token) return;
    setError("");
    setLoadingRecordings(true);
    void loadRecordings(undefined, userId, session.access_token);
  };

  const loadPlayback = async (item: AudioRecording) => {
    if (!session?.access_token || loadingAudioId) return;
    setLoadingAudioId(item.id);
    setPlaybackError("");

    try {
      const response = await fetch(item.file_url, {
        headers: { Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(errorMessage(payload, "Could not load the audio file."));
      }

      const url = URL.createObjectURL(await response.blob());
      playbackUrlsRef.current[item.id] = url;
      setPlaybackUrls((current) => ({ ...current, [item.id]: url }));
    } catch (caught) {
      setPlaybackError(
        caught instanceof Error ? caught.message : "Could not load the audio file.",
      );
    } finally {
      setLoadingAudioId(null);
    }
  };

  const visibleRecordings = session && recordingsOwnerId === userId ? recordings : [];
  const libraryLoading =
    !authReady || !session || loadingRecordings || recordingsOwnerId !== userId;

  return (
    <main className="min-h-screen px-4 pb-16 pt-5 sm:px-8 sm:pt-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-12 flex items-center justify-between">
          <Link className="flex items-center gap-3" href="/" aria-label="Speakspace home">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-[#635bff] text-white shadow-lg shadow-indigo-200">
              <AudioLines size={22} />
            </span>
            <span className="text-lg font-bold tracking-tight">speakspace</span>
          </Link>
          <div className="flex min-h-10 items-center gap-3">
            <span className="text-sm text-slate-500">
              {session ? "Private browser session" : "Setting up your session…"}
            </span>
          </div>
        </header>

        <section className="mb-10 grid items-center gap-8 lg:grid-cols-[1fr_auto]">
          <div>
            <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/80 bg-white/70 px-3 py-1.5 text-xs font-semibold text-indigo-700 shadow-sm">
              <span className="size-2 rounded-full bg-emerald-500" />
              A little practice goes a long way
            </div>
            <h1 className="max-w-3xl text-4xl font-semibold leading-tight tracking-[-0.045em] text-[#171a2c] sm:text-5xl lg:text-6xl">
              Find your voice.
              <span className="block text-[#7771e8]">One recording at a time.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600 sm:text-lg">
              Practice speaking English, listen back, and notice how far you&apos;ve come.
            </p>
          </div>
          <div className="hidden items-center justify-center lg:flex">
            <div className="flex size-44 items-center justify-center rounded-full border border-white/80 bg-white/60 shadow-xl shadow-indigo-100/70">
              <div className="flex size-32 items-center justify-center rounded-full bg-gradient-to-br from-indigo-100 to-violet-200 text-[#645bdb]">
                <AudioLines size={54} strokeWidth={1.4} />
              </div>
            </div>
          </div>
        </section>

        {!authReady || (!session && !authError) ? (
          <section className="mb-10 flex min-h-36 items-center justify-center rounded-3xl border border-white bg-white/80 p-8 text-sm text-slate-500 shadow-[0_20px_65px_-36px_rgba(57,61,110,.3)]">
            <span className="inline-flex items-center gap-3">
              <LoaderCircle className="animate-spin text-indigo-600" size={18} />
              Setting up your private browser session…
            </span>
          </section>
        ) : authError ? (
          <section role="alert" className="mb-10 rounded-3xl border border-rose-100 bg-white/90 p-8 text-center shadow-[0_20px_65px_-36px_rgba(57,61,110,.3)] sm:p-12">
            <ShieldCheck className="mx-auto mb-4 text-indigo-600" size={30} />
            <h2 className="text-xl font-semibold">Could not start your private session</h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-500">
              {authError}
            </p>
            <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-slate-500">
              Check your Supabase configuration and make sure anonymous sign-ins are enabled.
            </p>
          </section>
        ) : null}

        {session && !authError && (
          <div className="grid items-start gap-6 lg:grid-cols-[0.88fr_1.12fr]">
            <section className="overflow-hidden rounded-[28px] border border-white bg-white/85 p-6 shadow-[0_20px_65px_-36px_rgba(57,61,110,.3)] sm:p-8">
              <div className="mb-7 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Your studio</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">Start speaking</h2>
                  <p className="mt-2 text-sm leading-6 text-slate-500">Take a breath, pick a topic, and let your words flow.</p>
                </div>
                <span className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <Mic size={20} />
                </span>
              </div>

              <div className="rounded-3xl bg-[#f7f7ff] px-5 py-8 text-center sm:px-8">
                <div className={`mx-auto mb-4 flex size-20 items-center justify-center rounded-full ${recording ? "animate-pulse bg-rose-100 text-rose-600" : "bg-white text-indigo-600 shadow-sm"}`}>
                  <Mic size={30} />
                </div>
                <p className="font-mono text-3xl font-semibold tabular-nums tracking-tight">
                  {formatDuration(seconds)}
                </p>
                <p className="mt-2 text-sm text-slate-500">
                  {recording ? "Recording in progress…" : starting ? "Requesting microphone…" : "Your next practice starts here"}
                </p>
                <div className="mt-7 flex justify-center">
                  {recording ? (
                    <button
                      onClick={stopRecording}
                      className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-200 transition hover:bg-rose-700"
                    >
                      <Square size={15} fill="currentColor" /> Stop recording
                    </button>
                  ) : (
                    <button
                      onClick={startRecording}
                      disabled={starting || uploading}
                      className="inline-flex items-center gap-2 rounded-full bg-[#635bff] px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-200 transition hover:bg-[#5149e4] disabled:cursor-wait disabled:opacity-60"
                    >
                      {starting ? <LoaderCircle className="animate-spin" size={17} /> : <Mic size={17} />}
                      {starting ? "Connecting…" : draft ? "Record again" : "Start recording"}
                    </button>
                  )}
                </div>
              </div>

              {draft && !recording && (
                <div className="mt-5 rounded-2xl border border-indigo-100 bg-white p-4">
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Headphones className="text-indigo-600" size={17} />
                      Preview your take
                    </div>
                    <span className="text-xs text-slate-500">{formatBytes(draft.blob.size)}</span>
                  </div>
                  <audio className="w-full" controls src={draft.previewUrl} />
                  <button
                    onClick={() => void uploadDraft()}
                    disabled={uploading}
                    className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#181a2a] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#33364a] disabled:cursor-wait disabled:opacity-70"
                  >
                    {uploading ? <LoaderCircle className="animate-spin" size={17} /> : <UploadCloud size={17} />}
                    {uploading ? `Uploading ${uploadProgress}%` : "Save recording"}
                  </button>
                  {uploading && (
                    <div
                      className="mt-3 h-1.5 overflow-hidden rounded-full bg-indigo-50"
                      role="progressbar"
                      aria-label="Upload progress"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={uploadProgress}
                    >
                      <div className="h-full rounded-full bg-indigo-500 transition-[width]" style={{ width: `${uploadProgress}%` }} />
                    </div>
                  )}
                </div>
              )}

              <div className="mt-5 flex items-start gap-3 rounded-2xl bg-emerald-50/80 p-4 text-xs leading-5 text-emerald-900">
                <ShieldCheck className="mt-0.5 shrink-0 text-emerald-700" size={16} />
                <p>Your recordings are private to this browser session. Clearing this browser&apos;s site data will remove access to them.</p>
              </div>
            </section>

            <section className="rounded-[28px] border border-white bg-white/85 p-6 shadow-[0_20px_65px_-36px_rgba(57,61,110,.3)] sm:p-8">
              <div className="mb-6 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-[0.14em] text-indigo-600">Your library</p>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">Past recordings</h2>
                </div>
                <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700">
                  {visibleRecordings.length} {visibleRecordings.length === 1 ? "take" : "takes"}
                </span>
              </div>

              {error && (
                <div role="alert" className="mb-5 flex items-start gap-3 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-800">
                  <AlertCircle className="mt-0.5 shrink-0" size={17} />
                  <div className="flex-1">{error}</div>
                  <button onClick={retryLoadingRecordings} className="inline-flex items-center gap-1 font-semibold hover:underline">
                    <RotateCcw size={14} /> Retry
                  </button>
                </div>
              )}
              {notice && (
                <div role="status" className="mb-5 flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-800">
                  <Check size={17} /> {notice}
                </div>
              )}
              {playbackError && (
                <div role="alert" className="mb-5 rounded-2xl border border-rose-100 bg-rose-50 p-4 text-sm text-rose-800">
                  {playbackError}
                </div>
              )}

              {libraryLoading ? (
                <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-slate-500">
                  <LoaderCircle className="animate-spin text-indigo-600" size={19} />
                  Loading your recordings…
                </div>
              ) : visibleRecordings.length === 0 ? (
                <div className="flex min-h-56 flex-col items-center justify-center rounded-3xl border border-dashed border-indigo-100 bg-[#fafaff] px-6 text-center">
                  <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-white text-indigo-500 shadow-sm">
                    <AudioLines size={25} />
                  </span>
                  <h3 className="font-semibold">Your library is ready</h3>
                  <p className="mt-2 max-w-xs text-sm leading-6 text-slate-500">
                    Your saved practice sessions will show up here. Make your first recording whenever you&apos;re ready.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleRecordings.map((item, index) => (
                    <article key={item.id} className="rounded-2xl border border-slate-100 bg-white p-4 transition hover:border-indigo-100 hover:shadow-sm sm:p-5">
                      <div className="mb-3 flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                            <Play size={16} fill="currentColor" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-semibold">Speaking practice {visibleRecordings.length - index}</h3>
                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                              <span className="inline-flex items-center gap-1"><Clock3 size={12} />{formatDate(item.recorded_at)}</span>
                              <span>{formatBytes(item.file_size)}</span>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => void deleteRecording(item)}
                          disabled={deletingId === item.id}
                          aria-label="Delete recording"
                          title="Delete recording"
                          className="flex size-9 shrink-0 items-center justify-center rounded-xl text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {deletingId === item.id ? <LoaderCircle className="animate-spin" size={16} /> : <Trash2 size={16} />}
                        </button>
                      </div>
                      {playbackUrls[item.id] ? (
                        <audio className="h-10 w-full" controls preload="none" src={playbackUrls[item.id]}>
                          Your browser does not support audio playback.
                        </audio>
                      ) : (
                        <button
                          onClick={() => void loadPlayback(item)}
                          disabled={loadingAudioId !== null}
                          className="inline-flex items-center gap-2 rounded-xl bg-indigo-50 px-4 py-2.5 text-sm font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:cursor-wait disabled:opacity-60"
                        >
                          {loadingAudioId === item.id ? (
                            <LoaderCircle className="animate-spin" size={16} />
                          ) : (
                            <Play size={16} fill="currentColor" />
                          )}
                          {loadingAudioId === item.id ? "Preparing playback…" : "Load recording"}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        <footer className="mt-10 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
          <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} />Private by design</span>
          <span className="hidden size-1 rounded-full bg-slate-300 sm:block" />
          <span>Practice at your own pace</span>
        </footer>
      </div>
    </main>
  );
}
